import { Rng, hashString } from '../../core/rng';
import { T, step, type Control, type Level, type MoveMode, type Rules, type State } from './engine';
import { solve } from './solver';

export const PALETTE_COUNT = 6;

/**
 * Build a level for (seed, difficulty). Deterministic: the same inputs always give
 * the same level, so seeds can be shared and the daily puzzle is the same for everyone.
 */
export function generateDiscover(seed: string, difficulty: number): Level {
  const d = Math.max(1, Math.min(12, difficulty));
  const rng = new Rng(hashString(`discover:${d}:${seed}`));
  for (let attempt = 0; attempt < 300; attempt++) {
    const relax = attempt > 200 ? 2 : attempt > 100 ? 1 : 0;
    const rules = pickRules(rng, d, relax);
    const lv = build(rng, rules, d);
    if (!lv) continue;
    const res = solve(lv, lv.start, 20000 + d * 3000);
    if (!res.path) continue;
    const [minL, maxL] = lengthBounds(rules, d, relax);
    if (res.path.length < minL || res.path.length > maxL) continue;
    if (!usesEveryRule(lv, res.path)) continue;
    lv.solution = res.path;
    return lv;
  }
  return fallback(rng);
}

function pickRules(rng: Rng, d: number, relax: number): Rules {
  const goal = rng.weighted<Rules['goal']>([
    ['exit', 3],
    ['gems', 2.2],
    ['boxes', d >= 2 ? 2.2 : 0.4],
    ['paint', d >= 2 ? 2 : 0.6],
    ['bots', d >= 4 ? 1.4 : 0],
  ]);
  let move: MoveMode = 'step';
  let boxes: Rules['boxes'] = 'none';
  let trail = false;
  let bots: Rules['bots'] = 'none';
  switch (goal) {
    case 'exit':
      move = rng.weighted<MoveMode>([['step', 3], ['slide', 3], ['hop', d >= 3 ? 1.5 : 0], ['tilt', d >= 3 ? 1.5 : 0.4]]);
      break;
    case 'gems':
      move = rng.weighted<MoveMode>([['step', 2], ['slide', 3], ['hop', d >= 3 ? 1.5 : 0], ['tilt', 1]]);
      break;
    case 'boxes': {
      const kind = rng.weighted([['push', 4], ['pull', d >= 4 ? 1.3 : 0], ['tilt', 1.8]] as const);
      move = kind === 'tilt' ? 'tilt' : 'step';
      boxes = kind === 'pull' ? 'pull' : 'push';
      break;
    }
    case 'paint':
      if (rng.chance(0.5)) move = 'slide';
      else trail = true;
      break;
    case 'bots':
      bots = rng.chance(0.5) ? 'echo' : 'mirror';
      break;
  }

  let control: Control = 'normal';
  if (rng.chance(d <= 1 ? 0.45 : d <= 3 ? 0.6 : 0.72)) {
    control = rng.weighted<Control>([
      ['mirrorH', 2],
      ['mirrorV', 1.5],
      ['reverse', 1.5],
      ['rotate', 1.5],
      ['spin', d >= 6 ? 1 : 0],
    ]);
  }

  const rules: Rules = {
    control, move, boxes, goal, trail, bots,
    wrap: false, twins: false, gates: false, plates: false, pits: false, portals: false,
  };

  let count = d <= 2 ? rng.int(0, 1) : d <= 5 ? 1 : d <= 8 ? rng.int(1, 2) : rng.int(2, 3);
  count = Math.max(0, count - relax);

  type Extra = 'wrap' | 'portals' | 'gates' | 'plates' | 'pits' | 'twins';
  const ok: Record<Extra, boolean> = {
    wrap: move !== 'tilt',
    portals: true,
    gates: move !== 'tilt' && goal !== 'paint',
    plates: move !== 'slide' && goal !== 'paint' && goal !== 'bots',
    pits: move !== 'slide' && goal !== 'paint' && goal !== 'bots' && boxes !== 'pull',
    twins: (goal === 'exit' || goal === 'gems') && move !== 'hop',
  };
  const pool = rng.shuffle((Object.keys(ok) as Extra[]).filter((e) => ok[e]));
  const barriers: Extra[] = ['gates', 'plates', 'pits'];
  let hasBarrier = false;
  for (const e of pool) {
    if (count <= 0) break;
    if (barriers.includes(e)) {
      if (hasBarrier || rules.wrap) continue;
      hasBarrier = true;
    }
    if (e === 'wrap' && hasBarrier) continue;
    rules[e] = true;
    count--;
  }
  if ((rules.plates || rules.pits) && rules.boxes === 'none') rules.boxes = 'push';
  return rules;
}

function lengthBounds(R: Rules, d: number, relax: number): [number, number] {
  const lo = Math.max(2, (R.goal === 'paint' ? 5 : R.goal === 'boxes' ? 3 + (d >> 1) : 3 + Math.floor(d * 0.7)) - relax * 2);
  const hi = R.goal === 'paint' ? 200 : R.goal === 'boxes' ? 30 + d * 3 : 16 + d * 3;
  return [lo, hi];
}

function usesEveryRule(L: Level, path: number[]): boolean {
  const ev = new Set<string>();
  let s = L.start;
  for (const d of path) {
    const r = step(L, s, d);
    r.events.forEach((e) => ev.add(e));
    s = r.state;
  }
  const R = L.rules;
  if (R.boxes === 'push' && R.move !== 'tilt' && !ev.has('push')) return false;
  if (R.boxes === 'pull' && !ev.has('pull')) return false;
  if (R.portals && !ev.has('portal')) return false;
  if (R.gates && !ev.has('gate')) return false;
  if (R.plates && !ev.has('door')) return false;
  if (R.pits && !ev.has('pit')) return false;
  if (R.wrap && !ev.has('wrap')) return false;
  if (R.move === 'hop' && !ev.has('hop')) return false;
  if (R.move === 'slide' && !ev.has('slide')) return false;
  return true;
}

function build(rng: Rng, R: Rules, d: number): Level | null {
  const divider: 'gate' | 'door' | 'pit' | 'portal' | null = R.gates
    ? 'gate'
    : R.plates
      ? 'door'
      : R.pits && rng.chance(0.6)
        ? 'pit'
        : R.portals && !R.wrap && rng.chance(0.5)
          ? 'portal'
          : null;

  let w: number, h: number;
  if (R.goal === 'paint') {
    w = rng.int(4, R.move === 'slide' ? 7 : d >= 6 ? 6 : 5);
    h = rng.int(4, R.move === 'slide' ? 8 : d >= 6 ? 6 : 5);
  } else if (R.goal === 'boxes') {
    w = rng.int(5, 7);
    h = rng.int(5, 8);
  } else {
    const base = 5 + Math.floor(d / 3);
    w = rng.int(5, Math.min(7, base + 1));
    h = rng.int(5, Math.min(9, base + 2));
  }
  if (divider) h = Math.max(h, 6);
  const n = w * h;
  const terrain = new Uint8Array(n);
  const aux = new Uint8Array(n);
  const portalPair = new Int16Array(n).fill(-1);

  const density =
    R.goal === 'paint' && R.move === 'slide'
      ? 0.1 + rng.next() * 0.15
      : R.move === 'tilt' || R.move === 'slide'
        ? 0.14 + rng.next() * 0.14
        : R.goal === 'boxes'
          ? 0.06 + rng.next() * 0.1
          : 0.08 + rng.next() * 0.16;
  for (let i = 0; i < n; i++) if (rng.chance(density)) terrain[i] = T.Wall;

  // side[i]: 0 = player's side, 1 = far side
  const side = new Uint8Array(n);
  if (divider) {
    const r = rng.int(2, h - 3);
    const playerTop = rng.chance(0.5);
    for (let i = 0; i < n; i++) {
      const y = (i / w) | 0;
      side[i] = y < r === playerTop ? 0 : 1;
    }
    for (let x = 0; x < w; x++) {
      terrain[r * w + x] = divider === 'pit' && rng.chance(0.7) ? T.Pit : T.Wall;
      side[r * w + x] = 2;
    }
    const c = r * w + rng.int(0, w - 1);
    if (divider === 'gate') {
      terrain[c] = T.Gate;
      aux[c] = rng.int(1, 3);
    } else if (divider === 'door') terrain[c] = T.Door;
    else if (divider === 'pit') terrain[c] = T.Pit;
  }

  const used = new Uint8Array(n);
  const free = (want: number | null, inner = false): number => {
    const start = rng.int(0, n - 1);
    for (let k = 0; k < n; k++) {
      const i = (start + k * 7919) % n; // stride through cells pseudo-randomly
      if (used[i] || terrain[i] !== T.Floor) continue;
      if (want !== null && side[i] !== want) continue;
      if (inner && !R.wrap) {
        const x = i % w, y = (i / w) | 0;
        if (x === 0 || y === 0 || x === w - 1 || y === h - 1) continue;
      }
      used[i] = 1;
      return i;
    }
    for (let i = 0; i < n; i++) {
      if (!used[i] && terrain[i] === T.Floor && (want === null || side[i] === want)) {
        used[i] = 1;
        return i;
      }
    }
    throw new Error('full');
  };
  const near = divider ? 0 : null;
  const far = divider ? 1 : null;

  try {
    const s: State = { players: [], pcolor: 0, boxes: [], gems: [], bots: [], filled: [], painted: null, tick: 0 };
    const nPlayers = R.twins ? 2 : 1;
    for (let i = 0; i < nPlayers; i++) s.players.push(free(near));

    switch (R.goal) {
      case 'exit':
        for (let i = 0; i < nPlayers; i++) terrain[free(far)] = T.Exit;
        break;
      case 'gems': {
        const k = Math.min(6, rng.int(2, 3 + Math.floor(d / 3)));
        for (let i = 0; i < k; i++) s.gems.push(free(i === 0 ? far : null));
        s.gems.sort((a, b) => a - b);
        break;
      }
      case 'boxes': {
        const k = R.move === 'tilt' ? rng.int(1, 2) : 1 + (d >= 4 ? 1 : 0) + (d >= 9 ? 1 : 0);
        for (let i = 0; i < k; i++) {
          s.boxes.push(free(near, true));
          terrain[free(far)] = T.Target;
        }
        break;
      }
      case 'paint':
        s.painted = new Uint8Array(n);
        s.painted[s.players[0]] = 1;
        break;
      case 'bots': {
        const k = d >= 7 ? rng.int(1, 2) : 1;
        for (let i = 0; i < k; i++) {
          s.bots.push(free(null));
          terrain[free(null)] = T.Target;
        }
        break;
      }
    }

    if (divider === 'gate') {
      const gate = terrain.findIndex((t) => t === T.Gate);
      const pad = free(near);
      terrain[pad] = T.Pad;
      aux[pad] = aux[gate];
      if (d >= 5) {
        const decoy = free(near);
        terrain[decoy] = T.Pad;
        aux[decoy] = (aux[gate] % 3) + 1;
      }
    }
    if (divider === 'door') {
      terrain[free(near)] = T.Plate;
      s.boxes.push(free(near, true));
    }
    if (R.pits) {
      if (divider !== 'pit') {
        const k = rng.int(1, 2);
        for (let i = 0; i < k; i++) terrain[free(null)] = T.Pit;
      }
      // one spare block to sacrifice into a pit
      s.boxes.push(free(R.goal === 'boxes' || divider === 'pit' ? near : null, true));
    }
    if (R.portals) {
      const a = free(divider === 'portal' ? 0 : null);
      const b = free(divider === 'portal' ? 1 : null);
      terrain[a] = T.Portal;
      terrain[b] = T.Portal;
      portalPair[a] = b;
      portalPair[b] = a;
    }
    if (divider === 'portal') {
      // seal the divider fully so the portal is the only way across
      for (let i = 0; i < n; i++) if (side[i] === 2) terrain[i] = T.Wall;
    }

    return { w, h, terrain, aux, portalPair, rules: R, start: s, palette: rng.int(0, PALETTE_COUNT - 1), solution: [] };
  } catch {
    return null;
  }
}

function fallback(rng: Rng): Level {
  const w = 5, h = 6, n = w * h;
  const terrain = new Uint8Array(n);
  [7, 12, 17, 13, 21].forEach((i) => (terrain[i] = T.Wall));
  terrain[n - 1] = T.Exit;
  const rules: Rules = {
    control: rng.pick<Control>(['mirrorH', 'reverse', 'rotate']), move: 'step', boxes: 'none', goal: 'exit', trail: false,
    bots: 'none', wrap: false, twins: false, gates: false, plates: false, pits: false, portals: false,
  };
  const L: Level = {
    w, h, terrain, aux: new Uint8Array(n), portalPair: new Int16Array(n).fill(-1), rules,
    start: { players: [0], pcolor: 0, boxes: [], gems: [], bots: [], filled: [], painted: null, tick: 0 },
    palette: rng.int(0, PALETTE_COUNT - 1), solution: [],
  };
  L.solution = solve(L, L.start, 10000).path ?? [];
  return L;
}

// ---------- human-readable rule names (shown on the win screen and in hints) ----------

export function goalText(R: Rules): string {
  switch (R.goal) {
    case 'exit':
      return R.twins ? 'Get both of you onto the exits at the same time.' : 'Reach the exit.';
    case 'gems':
      return 'Collect every gem.';
    case 'boxes':
      return 'Cover every target with a block.';
    case 'paint':
      return R.trail ? 'Color every tile. You cannot cross your own trail.' : 'Color every tile.';
    case 'bots':
      return 'Get the bot onto the target.';
  }
}

/** Every discoverable Discover rule, for the rule collection. */
export const DISCOVER_RULES: Record<string, string> = {
  'ctl:mirrorH': 'Left and right are swapped',
  'ctl:mirrorV': 'Up and down are swapped',
  'ctl:reverse': 'All controls are reversed',
  'ctl:rotate': 'Controls are rotated a quarter turn',
  'ctl:spin': 'Controls rotate after every move',
  'mv:slide': 'You slide until you hit something',
  'mv:hop': 'Every second move is a jump over one tile',
  'mv:tilt': 'Moving tilts the world: everything slides',
  'box:push': 'You can push blocks',
  'box:pull': "You can't push blocks — you pull them",
  trail: 'Your trail becomes a wall',
  'bot:echo': 'The bot copies your moves',
  'bot:mirror': 'The bot mirrors your moves left ↔ right',
  twins: 'Both of you move at once',
  wrap: 'Edges wrap around',
  portals: 'Portals are linked',
  gates: 'Stand on a color pad to pass gates of that color',
  plates: 'Something must hold the plate down to open the door',
  pits: 'Blocks fill pits',
  'goal:exit': 'Goal: reach the exit',
  'goal:gems': 'Goal: collect every gem',
  'goal:boxes': 'Goal: cover the targets with blocks',
  'goal:paint': 'Goal: color every tile',
  'goal:bots': 'Goal: steer the bot onto the target',
};

export function ruleIds(R: Rules): string[] {
  const ids: string[] = [];
  if (R.control !== 'normal') ids.push('ctl:' + R.control);
  if (R.move !== 'step') ids.push('mv:' + R.move);
  if (R.boxes === 'push' && R.move !== 'tilt') ids.push('box:push');
  if (R.boxes === 'pull') ids.push('box:pull');
  if (R.trail) ids.push('trail');
  if (R.bots !== 'none') ids.push('bot:' + R.bots);
  for (const e of ['twins', 'wrap', 'portals', 'gates', 'plates', 'pits'] as const) if (R[e]) ids.push(e);
  ids.push('goal:' + R.goal);
  return ids;
}

export function describeRules(R: Rules): string[] {
  return ruleIds(R).map((id) => (id.startsWith('goal:') ? 'Goal: ' + goalText(R).replace(/\.$/, '') : DISCOVER_RULES[id]));
}

/** The single most surprising rule: used as the second hint. */
export function keyTwist(R: Rules): string {
  return describeRules(R)[0];
}
