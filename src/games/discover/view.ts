import { sfx } from '../../core/audio';
import type { GameHost, GameView } from '../types';
import { DX, DY, T, isWin, step, type Level, type State } from './engine';
import { describeRules, goalText, keyTwist, ruleIds } from './generator';
import { solve } from './solver';

interface Pal { player: string; accent: string; gem: string; paint: string; bot: string; box: string }
const PALETTES: Pal[] = [
  { player: '#ffd23f', accent: '#3ee6c1', gem: '#ff5fa2', paint: '#7b61ff', bot: '#ff8a3d', box: '#c9935f' },
  { player: '#7cf29c', accent: '#ffcf56', gem: '#5cc8ff', paint: '#ff6b6b', bot: '#c58bff', box: '#b68a6a' },
  { player: '#ff8fab', accent: '#7ae7ff', gem: '#ffe066', paint: '#38d39f', bot: '#ffa94d', box: '#a8876b' },
  { player: '#9db4ff', accent: '#ff9f6e', gem: '#7dffb3', paint: '#f06bd6', bot: '#ffd166', box: '#c7a27c' },
  { player: '#ffffff', accent: '#ff5e5b', gem: '#00cecb', paint: '#ffad05', bot: '#d1b3ff', box: '#b5895a' },
  { player: '#f4a261', accent: '#2ec4b6', gem: '#e9c46a', paint: '#4d96ff', bot: '#ff6392', box: '#a98467' },
];
const GATE_COLORS = ['', '#ff5d5d', '#4da3ff', '#4fdc74'];
const ARROWS = ['↑', '→', '↓', '←'];

interface Pt { x: number; y: number; hop?: boolean; snap?: boolean }

export function mountDiscover(root: HTMLElement, L: Level, host: GameHost): GameView {
  root.innerHTML = `
    <div class="board-wrap"><canvas class="board" aria-label="Puzzle board"></canvas></div>
    <div class="dpad-row">
      <button class="ctl ghost" data-act="undo" aria-label="Undo">↶<small>Undo</small></button>
      <div class="dpad">
        <button data-dir="0" aria-label="Up">▲</button>
        <button data-dir="3" aria-label="Left">◀</button>
        <button data-dir="1" aria-label="Right">▶</button>
        <button data-dir="2" aria-label="Down">▼</button>
      </div>
      <button class="ctl ghost" data-act="restart" aria-label="Restart">⟲<small>Reset</small></button>
    </div>`;
  const wrap = root.querySelector('.board-wrap') as HTMLDivElement;
  const canvas = root.querySelector('canvas') as HTMLCanvasElement;
  const ctx = canvas.getContext('2d')!;
  const pal = PALETTES[L.palette % PALETTES.length];
  const { w, h, terrain, aux } = L;

  let cur: State = L.start;
  let history: State[] = [];
  let moves = 0;
  let hints = 0;
  let won = false;
  let face = 2; // direction the player is looking
  let anim: { from: State; to: State; paths: Pt[][]; t0: number; dur: number } | null = null;
  const queue: number[] = [];
  let cell = 40;
  let dpr = 1;
  let raf = 0;
  let hintDir = -1;
  let particles: { x: number; y: number; vx: number; vy: number; life: number; c: string }[] = [];
  let theme = readTheme();

  function readTheme() {
    const cs = getComputedStyle(document.documentElement);
    return {
      bg: cs.getPropertyValue('--board').trim() || '#12161d',
      floor: cs.getPropertyValue('--floor').trim() || '#1c222c',
      wall: cs.getPropertyValue('--wall').trim() || '#3a4352',
      wallTop: cs.getPropertyValue('--wall-top').trim() || '#4b5568',
      ink: cs.getPropertyValue('--ink').trim() || '#e8ecf2',
    };
  }

  const xy = (i: number): Pt => ({ x: i % w, y: (i / w) | 0 });

  function resize() {
    const r = wrap.getBoundingClientRect();
    cell = Math.max(16, Math.min(72, Math.floor(Math.min(r.width / w, r.height / h))));
    dpr = Math.min(3, window.devicePixelRatio || 1);
    canvas.style.width = `${cell * w}px`;
    canvas.style.height = `${cell * h}px`;
    canvas.width = Math.round(cell * w * dpr);
    canvas.height = Math.round(cell * h * dpr);
    theme = readTheme();
    draw();
  }

  // ------------------------------------------------------------------ drawing
  function rr(x: number, y: number, ww: number, hh: number, r: number) {
    ctx.beginPath();
    ctx.roundRect(x, y, ww, hh, r);
  }

  function draw() {
    const now = performance.now();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = theme.bg;
    ctx.fillRect(0, 0, w * cell, h * cell);
    const s = anim ? anim.to : cur;
    const k = cell;
    const pad = Math.max(1, k * 0.04);

    // doors are open if any plate is occupied
    const occupied = new Set([...s.players, ...s.boxes, ...s.bots]);
    let doorsOpen = false;
    for (let i = 0; i < terrain.length; i++) if (terrain[i] === T.Plate && occupied.has(i)) doorsOpen = true;

    for (let i = 0; i < terrain.length; i++) {
      const { x, y } = xy(i);
      const px = x * k, py = y * k;
      const t = terrain[i];
      if (t === T.Wall) {
        ctx.fillStyle = theme.wall;
        rr(px + pad, py + pad, k - pad * 2, k - pad * 2, k * 0.18);
        ctx.fill();
        ctx.fillStyle = theme.wallTop;
        rr(px + pad, py + pad, k - pad * 2, k - pad * 2 - k * 0.12, k * 0.18);
        ctx.fill();
        continue;
      }
      ctx.fillStyle = theme.floor;
      rr(px + pad, py + pad, k - pad * 2, k - pad * 2, k * 0.16);
      ctx.fill();
      if (s.painted && s.painted[i]) {
        ctx.fillStyle = pal.paint;
        ctx.globalAlpha = L.rules.trail ? 0.85 : 0.7;
        rr(px + pad * 2, py + pad * 2, k - pad * 4, k - pad * 4, k * 0.14);
        ctx.fill();
        ctx.globalAlpha = 1;
        if (L.rules.trail && !s.players.includes(i)) {
          ctx.strokeStyle = 'rgba(0,0,0,0.25)';
          ctx.lineWidth = k * 0.05;
          ctx.beginPath();
          ctx.moveTo(px + k * 0.3, py + k * 0.3);
          ctx.lineTo(px + k * 0.7, py + k * 0.7);
          ctx.moveTo(px + k * 0.7, py + k * 0.3);
          ctx.lineTo(px + k * 0.3, py + k * 0.7);
          ctx.stroke();
        }
      }
      const cx = px + k / 2, cy = py + k / 2;
      switch (t) {
        case T.Exit: {
          const pulse = 0.5 + 0.5 * Math.sin(now / 400);
          ctx.strokeStyle = pal.accent;
          ctx.lineWidth = k * 0.07;
          rr(px + k * 0.18, py + k * 0.18, k * 0.64, k * 0.64, k * 0.14);
          ctx.stroke();
          ctx.globalAlpha = 0.35 + pulse * 0.4;
          ctx.fillStyle = pal.accent;
          rr(px + k * 0.34, py + k * 0.34, k * 0.32, k * 0.32, k * 0.08);
          ctx.fill();
          ctx.globalAlpha = 1;
          break;
        }
        case T.Target:
          ctx.strokeStyle = pal.accent;
          ctx.lineWidth = k * 0.06;
          ctx.setLineDash([k * 0.1, k * 0.08]);
          rr(px + k * 0.16, py + k * 0.16, k * 0.68, k * 0.68, k * 0.12);
          ctx.stroke();
          ctx.setLineDash([]);
          break;
        case T.Pit:
          if (!s.filled.includes(i)) {
            ctx.fillStyle = '#05070a';
            ctx.beginPath();
            ctx.ellipse(cx, cy, k * 0.36, k * 0.34, 0, 0, Math.PI * 2);
            ctx.fill();
            ctx.strokeStyle = 'rgba(255,255,255,0.08)';
            ctx.lineWidth = k * 0.04;
            ctx.stroke();
          } else {
            ctx.fillStyle = pal.box;
            ctx.globalAlpha = 0.35;
            rr(px + k * 0.14, py + k * 0.14, k * 0.72, k * 0.72, k * 0.1);
            ctx.fill();
            ctx.globalAlpha = 1;
          }
          break;
        case T.Portal: {
          const a = now / 600;
          ctx.strokeStyle = pal.accent;
          ctx.lineWidth = k * 0.08;
          ctx.beginPath();
          ctx.arc(cx, cy, k * 0.3, a, a + Math.PI * 1.4);
          ctx.stroke();
          ctx.globalAlpha = 0.5;
          ctx.beginPath();
          ctx.arc(cx, cy, k * 0.17, -a * 1.5, -a * 1.5 + Math.PI * 1.2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          break;
        }
        case T.Plate: {
          const pressed = occupied.has(i);
          ctx.fillStyle = pressed ? pal.accent : theme.wallTop;
          rr(px + k * 0.22, py + k * 0.22, k * 0.56, k * 0.56, k * 0.1);
          ctx.fill();
          ctx.fillStyle = theme.floor;
          rr(px + k * 0.32, py + k * 0.32, k * 0.36, k * 0.36, k * 0.06);
          ctx.fill();
          break;
        }
        case T.Door:
          if (doorsOpen || occupied.has(i)) {
            ctx.strokeStyle = pal.accent;
            ctx.globalAlpha = 0.4;
            ctx.lineWidth = k * 0.05;
            rr(px + k * 0.12, py + k * 0.12, k * 0.76, k * 0.76, k * 0.1);
            ctx.stroke();
            ctx.globalAlpha = 1;
          } else {
            ctx.fillStyle = theme.wall;
            rr(px + pad, py + pad, k - pad * 2, k - pad * 2, k * 0.12);
            ctx.fill();
            ctx.strokeStyle = pal.accent;
            ctx.lineWidth = k * 0.07;
            ctx.beginPath();
            for (const f of [0.3, 0.5, 0.7]) {
              ctx.moveTo(px + k * f, py + k * 0.15);
              ctx.lineTo(px + k * f, py + k * 0.85);
            }
            ctx.stroke();
          }
          break;
        case T.Gate: {
          const open = s.pcolor === aux[i];
          ctx.fillStyle = GATE_COLORS[aux[i]];
          ctx.globalAlpha = open ? 0.25 : 0.85;
          rr(px + pad, py + pad, k - pad * 2, k - pad * 2, k * 0.12);
          ctx.fill();
          ctx.globalAlpha = 1;
          if (!open) {
            ctx.strokeStyle = 'rgba(0,0,0,0.3)';
            ctx.lineWidth = k * 0.06;
            ctx.beginPath();
            for (let f = -0.5; f < 1; f += 0.3) {
              ctx.moveTo(px + k * f, py + k);
              ctx.lineTo(px + k * (f + 0.6), py);
            }
            ctx.save();
            rr(px + pad, py + pad, k - pad * 2, k - pad * 2, k * 0.12);
            ctx.clip();
            ctx.stroke();
            ctx.restore();
          }
          break;
        }
        case T.Pad:
          ctx.fillStyle = GATE_COLORS[aux[i]];
          ctx.beginPath();
          ctx.arc(cx, cy, k * 0.2, 0, Math.PI * 2);
          ctx.fill();
          ctx.strokeStyle = GATE_COLORS[aux[i]];
          ctx.globalAlpha = 0.4;
          ctx.lineWidth = k * 0.04;
          ctx.beginPath();
          ctx.arc(cx, cy, k * 0.32, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
          break;
      }
    }

    // gems
    for (const g of s.gems) {
      const { x, y } = xy(g);
      const bob = Math.sin(now / 300 + g) * k * 0.04;
      const cx = x * k + k / 2, cy = y * k + k / 2 + bob;
      ctx.fillStyle = pal.gem;
      ctx.beginPath();
      ctx.moveTo(cx, cy - k * 0.26);
      ctx.lineTo(cx + k * 0.2, cy);
      ctx.lineTo(cx, cy + k * 0.26);
      ctx.lineTo(cx - k * 0.2, cy);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,0.45)';
      ctx.beginPath();
      ctx.moveTo(cx, cy - k * 0.26);
      ctx.lineTo(cx + k * 0.08, cy - k * 0.04);
      ctx.lineTo(cx - k * 0.08, cy - k * 0.04);
      ctx.closePath();
      ctx.fill();
    }

    const p = anim ? Math.min(1, (now - anim.t0) / anim.dur) : 1;
    const ease = (t: number) => 1 - Math.pow(1 - t, 3);

    // boxes
    const fromBoxes = anim ? anim.from.boxes : s.boxes;
    s.boxes.forEach((b, i) => {
      let pos = xy(b);
      if (anim && fromBoxes.length === s.boxes.length) pos = lerpPt(xy(fromBoxes[i]), pos, ease(p));
      const onTarget = terrain[b] === T.Target && p >= 1;
      const px = pos.x * k, py = pos.y * k;
      ctx.fillStyle = pal.box;
      rr(px + k * 0.12, py + k * 0.12, k * 0.76, k * 0.76, k * 0.12);
      ctx.fill();
      ctx.strokeStyle = onTarget ? pal.accent : 'rgba(0,0,0,0.28)';
      ctx.lineWidth = k * 0.07;
      rr(px + k * 0.26, py + k * 0.26, k * 0.48, k * 0.48, k * 0.06);
      ctx.stroke();
    });

    // bots
    const fromBots = anim ? anim.from.bots : s.bots;
    s.bots.forEach((b, i) => {
      let pos = xy(b);
      if (anim && fromBots.length === s.bots.length) pos = lerpPt(xy(fromBots[i]), pos, ease(p));
      const cx = pos.x * k + k / 2, cy = pos.y * k + k / 2;
      ctx.fillStyle = pal.bot;
      ctx.beginPath();
      for (let a = 0; a < 6; a++) {
        const ang = (Math.PI / 3) * a + Math.PI / 6;
        const r = k * 0.36;
        if (a === 0) ctx.moveTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
        else ctx.lineTo(cx + Math.cos(ang) * r, cy + Math.sin(ang) * r);
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#10131a';
      rr(cx - k * 0.17, cy - k * 0.07, k * 0.34, k * 0.14, k * 0.07);
      ctx.fill();
      ctx.fillStyle = pal.bot;
      ctx.beginPath();
      ctx.arc(cx + Math.sin(now / 500) * k * 0.09, cy, k * 0.045, 0, Math.PI * 2);
      ctx.fill();
    });

    // players
    s.players.forEach((pl, i) => {
      let pos = xy(pl);
      let lift = 0;
      if (anim && anim.paths[i]) {
        const r = alongPath(anim.paths[i], ease(p));
        pos = r;
        lift = r.lift;
      }
      const cx = pos.x * k + k / 2, cy = pos.y * k + k / 2 - lift * k * 0.35;
      if (lift > 0) {
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath();
        ctx.ellipse(pos.x * k + k / 2, pos.y * k + k * 0.78, k * 0.22, k * 0.07, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      if (s.pcolor) {
        ctx.strokeStyle = GATE_COLORS[s.pcolor];
        ctx.lineWidth = k * 0.08;
        ctx.beginPath();
        ctx.arc(cx, cy, k * 0.38, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = pal.player;
      ctx.beginPath();
      ctx.arc(cx, cy, k * 0.3, 0, Math.PI * 2);
      ctx.fill();
      // eyes look toward the last direction moved
      const ex = DX[face] * k * 0.08, ey = DY[face] * k * 0.08;
      ctx.fillStyle = '#141820';
      const blink = Math.sin(now / 1700 + i) > 0.985 ? 0.25 : 1;
      for (const sx of [-1, 1]) {
        ctx.beginPath();
        ctx.ellipse(cx + sx * k * 0.1 + ex, cy - k * 0.03 + ey, k * 0.045, k * 0.065 * blink, 0, 0, Math.PI * 2);
        ctx.fill();
      }
    });

    // hint arrow
    if (hintDir >= 0 && !anim) {
      const pl = xy(s.players[0]);
      const cx = pl.x * k + k / 2, cy = pl.y * k + k / 2;
      ctx.fillStyle = theme.ink;
      ctx.globalAlpha = 0.6 + 0.4 * Math.sin(now / 200);
      ctx.font = `bold ${Math.round(k * 0.5)}px system-ui`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(ARROWS[hintDir], cx, cy - k * 0.62 < k * 0.3 ? cy + k * 0.66 : cy - k * 0.62);
      ctx.globalAlpha = 1;
    }

    // particles
    particles = particles.filter((q) => q.life > 0);
    for (const q of particles) {
      q.x += q.vx;
      q.y += q.vy;
      q.vy += 0.15;
      q.life -= 1;
      ctx.globalAlpha = Math.max(0, q.life / 60);
      ctx.fillStyle = q.c;
      ctx.fillRect(q.x, q.y, k * 0.09, k * 0.09);
    }
    ctx.globalAlpha = 1;

    if (anim && p >= 1) finishAnim();
  }

  function lerpPt(a: Pt, b: Pt, t: number): Pt {
    if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > Math.max(w, h) / 2) return t < 0.5 ? a : b; // wrapped
    return { x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t };
  }

  function alongPath(path: Pt[], t: number): Pt & { lift: number } {
    if (path.length < 2) return { ...path[0], lift: 0 };
    const segs = path.length - 1;
    const f = t * segs;
    const i = Math.min(segs - 1, Math.floor(f));
    const local = f - i;
    const a = path[i], b = path[i + 1];
    if (b.snap) return { ...(local < 0.5 ? a : b), lift: 0 };
    const pt = lerpPt(a, b, local);
    return { ...pt, lift: b.hop ? Math.sin(local * Math.PI) : 0 };
  }

  function toPts(raw: number[]): Pt[] {
    const pts: Pt[] = [];
    let hop = false, snap = false;
    for (const c of raw) {
      if (c === -1) { hop = true; continue; }
      if (c === -2) { snap = true; continue; }
      const p = xy(c);
      if (pts.length && pts[pts.length - 1].x === p.x && pts[pts.length - 1].y === p.y) continue;
      pts.push({ ...p, hop, snap });
      hop = snap = false;
    }
    return pts;
  }

  function loop() {
    draw();
    raf = requestAnimationFrame(loop);
  }

  // ------------------------------------------------------------------ input
  function press(dir: number) {
    if (won) return;
    // Finish an animation that has run its course even if no frame was drawn (e.g. a backgrounded tab).
    if (anim && performance.now() - anim.t0 >= anim.dur) {
      anim = null;
      if (isWin(L, cur)) return celebrate();
    }
    if (anim) {
      if (queue.length < 2) queue.push(dir);
      return;
    }
    const r = step(L, cur, dir);
    if (!r.moved) {
      sfx.bump();
      wrap.classList.remove('bump');
      void wrap.offsetWidth;
      wrap.classList.add('bump');
      return;
    }
    hintDir = -1;
    history.push(cur);
    moves++;
    const paths = r.paths.map(toPts);
    // the player faces the direction they actually moved
    const p0 = paths[0];
    if (p0 && p0.length >= 2) {
      const a = p0[p0.length - 2], b = p0[p0.length - 1];
      const dx = Math.sign(b.x - a.x), dy = Math.sign(b.y - a.y);
      face = dy < 0 ? 0 : dx > 0 ? 1 : dy > 0 ? 2 : dx < 0 ? 3 : face;
    }
    const longest = Math.max(1, ...paths.map((p) => p.length - 1), ...boxTravel(cur, r.state));
    anim = { from: cur, to: r.state, paths, t0: performance.now(), dur: Math.min(480, Math.max(120, longest * 60)) };
    cur = r.state;
    const ev = r.events;
    if (ev.has('gem')) sfx.gem();
    else if (ev.has('portal')) sfx.portal();
    else if (ev.has('push') || ev.has('pull') || ev.has('pit')) sfx.push();
    else if (ev.has('slide') || L.rules.move === 'tilt') sfx.slide();
    else if (ev.has('paint')) sfx.paint();
    else sfx.move();
    host.status(`Moves ${moves}`);
  }

  function boxTravel(a: State, b: State): number[] {
    if (a.boxes.length !== b.boxes.length) return [1];
    return a.boxes.map((c, i) => {
      const p = xy(c), q = xy(b.boxes[i]);
      return Math.abs(p.x - q.x) + Math.abs(p.y - q.y);
    });
  }

  function finishAnim() {
    anim = null;
    if (isWin(L, cur)) return celebrate();
    const next = queue.shift();
    if (next !== undefined) press(next);
  }

  function celebrate() {
    won = true;
    queue.length = 0;
    sfx.win();
    const cols = [pal.player, pal.accent, pal.gem, pal.paint];
    for (const pl of cur.players) {
      const { x, y } = xy(pl);
      for (let i = 0; i < 40; i++)
        particles.push({
          x: x * cell + cell / 2, y: y * cell + cell / 2,
          vx: (Math.random() - 0.5) * 7, vy: -Math.random() * 6 - 1, life: 50 + Math.random() * 20, c: cols[i % 4],
        });
    }
    const opt = L.solution.length;
    let stars = moves <= Math.ceil(opt * 1.1) + 1 ? 3 : moves <= Math.ceil(opt * 1.6) + 2 ? 2 : 1;
    if (hints >= 3) stars = Math.min(stars, 1);
    else if (hints >= 2) stars = Math.min(stars, 2);
    setTimeout(() => {
      host.solved({
        stars,
        detail: `${moves} moves · best known ${opt}`,
        revealed: describeRules(L.rules),
        ruleIds: ruleIds(L.rules).map((id) => 'd:' + id),
      });
    }, 900);
  }

  const onKey = (e: KeyboardEvent) => {
    if (e.target instanceof HTMLInputElement) return;
    const map: Record<string, number> = { ArrowUp: 0, ArrowRight: 1, ArrowDown: 2, ArrowLeft: 3, w: 0, d: 1, s: 2, a: 3, W: 0, D: 1, S: 2, A: 3 };
    if (e.key in map) {
      e.preventDefault();
      press(map[e.key]);
    } else if (e.key === 'z' || e.key === 'u' || e.key === 'Backspace') view.undo!();
    else if (e.key === 'r') view.restart();
  };
  window.addEventListener('keydown', onKey);

  let sx = 0, sy = 0, tracking = false;
  canvas.addEventListener('pointerdown', (e) => {
    sx = e.clientX;
    sy = e.clientY;
    tracking = true;
  });
  canvas.addEventListener('pointerup', (e) => {
    if (!tracking) return;
    tracking = false;
    const dx = e.clientX - sx, dy = e.clientY - sy;
    if (Math.max(Math.abs(dx), Math.abs(dy)) < 18) return;
    press(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0);
  });

  root.querySelectorAll<HTMLButtonElement>('.dpad button').forEach((b) => {
    b.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      press(Number(b.dataset.dir));
    });
  });
  root.querySelector('[data-act="undo"]')!.addEventListener('click', () => view.undo!());
  root.querySelector('[data-act="restart"]')!.addEventListener('click', () => view.restart());

  const ro = new ResizeObserver(resize);
  ro.observe(wrap);

  const view: GameView = {
    destroy() {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', onKey);
    },
    undo() {
      if (won || !history.length) return;
      anim = null;
      queue.length = 0;
      cur = history.pop()!;
      moves++; // undo still counts, to keep scoring honest
      hintDir = -1;
      sfx.undo();
      host.status(`Moves ${moves}`);
    },
    restart() {
      if (won) return;
      anim = null;
      queue.length = 0;
      // a reset starts a fresh run: moves and undo history do not carry over
      history = [];
      moves = 0;
      cur = L.start;
      hintDir = -1;
      sfx.undo();
      host.status('Moves 0');
    },
    hint() {
      if (won) return null;
      hints++;
      if (hints === 1) return goalText(L.rules);
      if (hints === 2) {
        const tw = keyTwist(L.rules);
        return tw.startsWith('Goal:') ? 'Nothing strange about the controls. Think about the order of moves.' : tw + '.';
      }
      const res = solve(L, cur, 60000);
      if (!res.path || !res.path.length) {
        return res.exhausted ? "You're stuck from here. Undo or reset." : 'Too tangled to hint from here. Try resetting.';
      }
      hintDir = res.path[0];
      const btn = root.querySelector(`.dpad [data-dir="${hintDir}"]`);
      btn?.classList.add('pulse');
      setTimeout(() => btn?.classList.remove('pulse'), 2500);
      return `Press ${ARROWS[hintDir]} next.`;
    },
    hintsUsed: () => hints,
  };

  host.status('Moves 0');
  requestAnimationFrame(() => {
    resize();
    loop();
  });
  return view;
}
