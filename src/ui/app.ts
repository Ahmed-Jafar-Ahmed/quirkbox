import { setSound, sfx } from '../core/audio';
import { hashString, randomSeedCode, Rng } from '../core/rng';
import { load, resetAll, update } from '../core/storage';
import { request, prefetch } from '../games/client';
import { DISCOVER_RULES } from '../games/discover/generator';
import { mountDiscover } from '../games/discover/view';
import { FLASH_TWISTS } from '../games/flash/generator';
import { mountFlash } from '../games/flash/view';
import { PRIMARY } from '../games/pattern/transforms';
import { mountPattern } from '../games/pattern/view';
import {
  codeToSpec, FAMILY_BLURB, FAMILY_NAME, specToCode,
  type Family, type GameView, type PuzzleSpec, type SolveResult,
} from '../games/types';

type Mode =
  | { kind: 'mixed' }
  | { kind: 'family'; family: Family }
  | { kind: 'daily'; date: string; index: number }
  | { kind: 'code' };

const FAMILIES: Family[] = ['discover', 'pattern', 'flash'];
const ICON: Record<Family, string> = { discover: '◈', pattern: '▦', flash: '✦' };
const LOADING = [
  'Inventing new physics…', 'Hiding the rules…', 'Shuffling reality…', 'Bending the grid…',
  'Teaching the bots mischief…', 'Mislabeling the controls…', 'Planting a clever trick…',
];

export const ALL_RULES: { id: string; title: string; family: Family }[] = [
  ...Object.entries(DISCOVER_RULES).map(([id, title]) => ({ id: 'd:' + id, title, family: 'discover' as const })),
  ...[...new Map(PRIMARY.map((t) => [t.id, t])).values()].map((t) => ({ id: 'p:' + t.id, title: t.title, family: 'pattern' as const })),
  ...FLASH_TWISTS.map((t) => ({ id: t.id, title: t.title, family: 'flash' as const })),
];

const DAILY_PLAN: [Family, number][] = [
  ['discover', 3], ['pattern', 4], ['discover', 6], ['flash', 5], ['discover', 8],
];

function today(): string {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

function dailySpec(date: string, i: number): PuzzleSpec {
  const [family, difficulty] = DAILY_PLAN[i];
  const rng = new Rng(hashString(`daily:${date}:${i}`));
  const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let seed = '';
  for (let k = 0; k < 6; k++) seed += A[rng.int(0, A.length - 1)];
  return { family, difficulty, seed };
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, html?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
}

function stars(n: number, max = 3): string {
  return Array.from({ length: max }, (_, i) => `<span class="star ${i < n ? 'on' : ''}">★</span>`).join('');
}

export class App {
  private root: HTMLElement;
  private view: GameView | null = null;
  private mode: Mode = { kind: 'mixed' };
  private spec: PuzzleSpec | null = null;
  private nextSeed = randomSeedCode();
  private nextFamily: Family = 'discover';
  private toastTimer = 0;
  private playToken = 0;

  constructor(root: HTMLElement) {
    this.root = root;
    const s = load();
    setSound(s.settings.sound);
    this.applyTheme();
    window.addEventListener('popstate', () => this.home());
    this.home();
    this.openHashCode();
    window.addEventListener('hashchange', () => this.openHashCode());
  }

  /** Links like …/#D4-K3F9QX open that exact puzzle. */
  private openHashCode() {
    const spec = codeToSpec(decodeURIComponent(location.hash.slice(1)));
    history.replaceState(null, '', location.pathname + location.search);
    if (!spec) return;
    this.mode = { kind: 'code' };
    this.spec = spec;
    history.pushState({ play: true }, '');
    void this.play(spec);
  }

  // ------------------------------------------------------------- helpers
  private applyTheme() {
    const t = load().settings.theme;
    if (t === 'auto') document.documentElement.removeAttribute('data-theme');
    else document.documentElement.setAttribute('data-theme', t);
  }

  toast(text: string, ms = 2600) {
    let t = document.querySelector('.toast') as HTMLElement | null;
    if (!t) {
      t = el('div', 'toast');
      document.body.appendChild(t);
    }
    t.textContent = text;
    t.classList.add('show');
    clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t!.classList.remove('show'), ms);
  }

  private teardown() {
    this.view?.destroy();
    this.view = null;
    document.querySelector('.modal-bg')?.remove();
  }

  private pickFamily(rng: () => number): Family {
    const r = rng();
    return r < 0.55 ? 'discover' : r < 0.85 ? 'pattern' : 'flash';
  }

  // ------------------------------------------------------------- home
  home() {
    this.teardown();
    this.playToken++;
    const s = load();
    const date = today();
    const daily = s.daily[date] ?? { done: 0, stars: 0 };
    const found = ALL_RULES.filter((r) => s.discovered[r.id]).length;
    this.root.innerHTML = '';
    const page = el('div', 'home');
    page.innerHTML = `
      <header class="brand">
        <div class="logo" aria-hidden="true">${Array.from({ length: 9 }, (_, i) => `<i style="--i:${i}"></i>`).join('')}</div>
        <h1>Quirkbox</h1>
        <p class="tag">Puzzles with hidden rules. No instructions.</p>
      </header>
      <button class="play-btn" data-go="mixed">
        <span class="pb-main">▶ Play</span>
        <span class="pb-sub">Endless mix that adapts to you</span>
      </button>
      <button class="card daily ${daily.done >= 5 ? 'complete' : ''}" data-go="daily">
        <div><b>☀ Daily puzzle</b><span>${daily.done >= 5 ? `Complete ${stars(Math.round(daily.stars / 5))}` : '5 puzzles · the same for everyone today'}</span></div>
        <div class="dots">${DAILY_PLAN.map((_, i) => `<i class="${i < daily.done ? 'on' : ''}"></i>`).join('')}</div>
      </button>
      <div class="families">
        ${FAMILIES.map((f) => `
          <button class="card fam" data-fam="${f}">
            <span class="fam-icon">${ICON[f]}</span>
            <b>${FAMILY_NAME[f]}</b>
            <span class="lvl">Level ${s.level[f]}</span>
            <span class="blurb">${FAMILY_BLURB[f]}</span>
          </button>`).join('')}
      </div>
      <div class="row3">
        <button class="ghost" data-go="collection">◎ Rules <b>${found}/${ALL_RULES.length}</b></button>
        <button class="ghost" data-go="code"># Code</button>
        <button class="ghost" data-go="settings">⚙ Settings</button>
      </div>
      <footer class="stats">
        <span><b>${s.solved}</b> solved</span><span><b>${s.stars}</b> ★</span><span><b>${s.streak}</b> streak</span><span><b>${s.bestStreak}</b> best</span>
      </footer>
      <div class="offline-note">${offlineStatus()}</div>`;
    this.root.appendChild(page);
    page.querySelector('[data-go="mixed"]')!.addEventListener('click', () => this.startMode({ kind: 'mixed' }));
    page.querySelector('[data-go="daily"]')!.addEventListener('click', () => {
      const d = load().daily[date] ?? { done: 0, stars: 0 };
      if (d.done >= 5) return this.toast('Today’s daily is done. Come back tomorrow!');
      this.startMode({ kind: 'daily', date, index: d.done });
    });
    page.querySelectorAll<HTMLButtonElement>('[data-fam]').forEach((b) =>
      b.addEventListener('click', () => this.startMode({ kind: 'family', family: b.dataset.fam as Family })),
    );
    page.querySelector('[data-go="collection"]')!.addEventListener('click', () => this.collection());
    page.querySelector('[data-go="code"]')!.addEventListener('click', () => this.enterCode());
    page.querySelector('[data-go="settings"]')!.addEventListener('click', () => this.settings());
    // warm up the first puzzle while the player reads the menu
    prefetch({ family: 'discover', difficulty: s.level.discover, seed: this.nextSeed });
    this.nextFamily = 'discover';
  }

  // ------------------------------------------------------------- play
  private startMode(mode: Mode) {
    this.mode = mode;
    sfx.click();
    history.pushState({ play: true }, '');
    this.next();
  }

  private next() {
    const s = load();
    let spec: PuzzleSpec;
    const m = this.mode;
    if (m.kind === 'daily') spec = dailySpec(m.date, m.index);
    else if (m.kind === 'code' && this.spec) spec = this.spec;
    else {
      const family = m.kind === 'family' ? m.family : this.nextFamily;
      spec = { family, difficulty: s.level[family], seed: this.nextSeed };
      // choose and pre-generate the following puzzle in the background
      this.nextSeed = randomSeedCode();
      const r = new Rng(hashString(this.nextSeed));
      this.nextFamily = m.kind === 'family' ? m.family : this.pickFamily(() => r.next());
      const lv = s.level[this.nextFamily];
      prefetch({ family: this.nextFamily, difficulty: Math.min(12, lv + 1), seed: this.nextSeed });
      prefetch({ family: this.nextFamily, difficulty: lv, seed: this.nextSeed });
    }
    void this.play(spec);
  }

  private async play(spec: PuzzleSpec) {
    this.teardown();
    this.spec = spec;
    const token = ++this.playToken;
    const code = specToCode(spec);
    const m = this.mode;
    const label = m.kind === 'daily' ? `Daily ${m.index + 1}/5` : `${FAMILY_NAME[spec.family]} · Lv ${spec.difficulty}`;
    this.root.innerHTML = '';
    const page = el('div', `play fam-${spec.family}`);
    page.innerHTML = `
      <div class="topbar">
        <button class="icon" data-act="back" aria-label="Back to menu">←</button>
        <div class="title"><b>${label}</b><button class="code" title="Copy puzzle code">${code}</button></div>
        <button class="icon" data-act="menu" aria-label="More">⋯</button>
        <button class="icon hint-btn" data-act="hint" aria-label="Hint">💡</button>
      </div>
      <div class="hint-bar" hidden></div>
      <div class="game"><div class="loading"><div class="spinner"></div><p>${LOADING[Math.floor(Math.random() * LOADING.length)]}</p></div></div>
      <div class="status"></div>`;
    this.root.appendChild(page);
    const game = page.querySelector('.game') as HTMLElement;
    const status = page.querySelector('.status') as HTMLElement;
    const hintBar = page.querySelector('.hint-bar') as HTMLElement;
    page.querySelector('[data-act="back"]')!.addEventListener('click', () => history.back());
    page.querySelector('.code')!.addEventListener('click', () => this.copyCode(code));
    page.querySelector('[data-act="menu"]')!.addEventListener('click', () => this.playMenu());
    page.querySelector('[data-act="hint"]')!.addEventListener('click', () => {
      const text = this.view?.hint();
      if (!text) return;
      sfx.click();
      hintBar.hidden = false;
      hintBar.textContent = '💡 ' + text;
      hintBar.classList.remove('pop');
      void hintBar.offsetWidth;
      hintBar.classList.add('pop');
    });

    const gen = await request(spec);
    if (token !== this.playToken) return; // navigated away while generating
    game.innerHTML = '';
    const host = {
      status: (t: string) => (status.textContent = t),
      solved: (r: SolveResult) => this.solved(spec, r),
    };
    if (gen.family === 'discover') this.view = mountDiscover(game, gen.level, host);
    else if (gen.family === 'pattern') this.view = mountPattern(game, gen.puzzle, host);
    else this.view = mountFlash(game, gen.puzzle, host);
  }

  private copyCode(code: string) {
    const done = () => this.toast(`Copied ${code}. Share it, and a friend gets this exact puzzle.`);
    try {
      navigator.clipboard.writeText(code).then(done, () => this.toast(`Puzzle code: ${code}`, 5000));
    } catch {
      this.toast(`Puzzle code: ${code}`, 5000);
    }
  }

  private playMenu() {
    const bg = this.modal(`
      <h2>Puzzle</h2>
      <div class="menu-list">
        <button data-m="restart">⟲ Restart puzzle</button>
        <button data-m="skip">⤼ Skip (counts as a miss)</button>
        <button data-m="home">⌂ Main menu</button>
      </div>`);
    bg.querySelector('[data-m="restart"]')!.addEventListener('click', () => {
      bg.remove();
      this.view?.restart();
    });
    bg.querySelector('[data-m="skip"]')!.addEventListener('click', () => {
      bg.remove();
      this.skip();
    });
    bg.querySelector('[data-m="home"]')!.addEventListener('click', () => history.back());
  }

  private skip() {
    const spec = this.spec!;
    update((d) => {
      d.level[spec.family] = Math.max(1, d.level[spec.family] - 1);
      d.streak = 0;
    });
    if (this.mode.kind === 'daily') this.advanceDaily(0);
    else if (this.mode.kind === 'code') history.back();
    else this.next();
  }

  private advanceDaily(starCount: number) {
    const m = this.mode as Extract<Mode, { kind: 'daily' }>;
    update((d) => {
      const cur = d.daily[m.date] ?? { done: 0, stars: 0 };
      d.daily[m.date] = { done: Math.max(cur.done, m.index + 1), stars: cur.stars + starCount };
    });
    if (m.index + 1 >= 5) {
      this.toast('Daily complete! ☀');
      history.back();
    } else {
      this.mode = { ...m, index: m.index + 1 };
      this.next();
    }
  }

  private solved(spec: PuzzleSpec, r: SolveResult) {
    const before = load();
    const newRules = r.ruleIds.filter((id) => !before.discovered[id]);
    const success = r.stars > 0;
    let levelMsg = '';
    update((d) => {
      if (success) {
        d.solved++;
        d.stars += r.stars;
        d.streak++;
        d.bestStreak = Math.max(d.bestStreak, d.streak);
        for (const id of r.ruleIds) d.discovered[id] = (d.discovered[id] ?? 0) + 1;
      } else d.streak = 0;
      if (this.mode.kind !== 'daily' && this.mode.kind !== 'code' && spec.difficulty === d.level[spec.family]) {
        const old = d.level[spec.family];
        if (r.stars >= 2) d.level[spec.family] = Math.min(12, old + 1);
        else if (!success) d.level[spec.family] = Math.max(1, old - 1);
        if (d.level[spec.family] > old) levelMsg = `Level up! ${FAMILY_NAME[spec.family]} ${d.level[spec.family]}`;
      }
    });
    const s = load();
    const ruleNames = new Map(ALL_RULES.map((x) => [x.id, x]));
    const bg = this.modal(`
      <div class="result">
        <div class="big-stars">${stars(r.stars)}</div>
        <h2>${success ? ['Nice!', 'Got it!', 'Brilliant!', 'Solved!', 'Clever!'][Math.floor(Math.random() * 5)] : 'Not this time'}</h2>
        <p class="detail">${r.detail}</p>
        ${levelMsg ? `<p class="levelup">${levelMsg}</p>` : ''}
        <div class="revealed">
          <div class="lbl">${spec.family === 'discover' ? 'The hidden rules were' : 'The rule was'}</div>
          <ul>${r.revealed.map((t) => `<li>${t}</li>`).join('')}</ul>
          ${newRules.length ? `<div class="new-rules">New in your collection: ${newRules.map((id) => `<span class="chip">${ruleNames.get(id)?.title ?? id}</span>`).join(' ')}</div>` : ''}
        </div>
        <div class="streak">Streak ${s.streak} · ${s.stars} ★ total</div>
        <div class="result-actions">
          <button class="ghost" data-r="share">Share code</button>
          <button class="primary" data-r="next">${this.mode.kind === 'code' ? 'Done' : 'Next →'}</button>
        </div>
      </div>`, false);
    bg.querySelector('[data-r="share"]')!.addEventListener('click', () => this.copyCode(specToCode(spec)));
    bg.querySelector('[data-r="next"]')!.addEventListener('click', () => {
      bg.remove();
      if (this.mode.kind === 'daily') this.advanceDaily(r.stars);
      else if (this.mode.kind === 'code') history.back();
      else this.next();
    });
  }

  private modal(html: string, dismissable = true): HTMLElement {
    document.querySelector('.modal-bg')?.remove();
    const bg = el('div', 'modal-bg');
    const box = el('div', 'modal', html);
    bg.appendChild(box);
    if (dismissable) bg.addEventListener('click', (e) => e.target === bg && bg.remove());
    document.body.appendChild(bg);
    return bg;
  }

  // ------------------------------------------------------------- other screens
  private enterCode() {
    const bg = this.modal(`
      <h2>Play a code</h2>
      <p class="muted">Every puzzle has a code like <b>D4-K3F9QX</b>. Enter one to play that exact puzzle, even offline.</p>
      <input class="code-input" placeholder="D4-K3F9QX" autocapitalize="characters" autocomplete="off" spellcheck="false" />
      <div class="result-actions"><button class="ghost" data-c="cancel">Cancel</button><button class="primary" data-c="go">Play</button></div>`);
    const input = bg.querySelector('input')!;
    setTimeout(() => input.focus(), 50);
    const go = () => {
      const spec = codeToSpec(input.value);
      if (!spec) {
        input.classList.add('bad');
        this.toast('That code doesn’t look right');
        return;
      }
      bg.remove();
      this.mode = { kind: 'code' };
      this.spec = spec;
      history.pushState({ play: true }, '');
      void this.play(spec);
    };
    bg.querySelector('[data-c="go"]')!.addEventListener('click', go);
    bg.querySelector('[data-c="cancel"]')!.addEventListener('click', () => bg.remove());
    input.addEventListener('keydown', (e) => e.key === 'Enter' && go());
  }

  private collection() {
    this.teardown();
    history.pushState({ sub: true }, '');
    const s = load();
    this.root.innerHTML = '';
    const page = el('div', 'subpage');
    const found = ALL_RULES.filter((r) => s.discovered[r.id]).length;
    page.innerHTML = `
      <div class="topbar"><button class="icon" data-act="back">←</button><div class="title"><b>Rule collection</b></div><span class="count">${found}/${ALL_RULES.length}</span></div>
      <p class="muted pad">Every puzzle mixes hidden rules. Solve puzzles to uncover them all.</p>
      ${FAMILIES.map((f) => `
        <h3>${ICON[f]} ${FAMILY_NAME[f]}</h3>
        <div class="rule-grid">
          ${ALL_RULES.filter((r) => r.family === f).map((r) => {
            const n = s.discovered[r.id];
            return n ? `<div class="rule found"><span>${r.title}</span><small>×${n}</small></div>` : `<div class="rule"><span>???</span></div>`;
          }).join('')}
        </div>`).join('')}`;
    this.root.appendChild(page);
    page.querySelector('[data-act="back"]')!.addEventListener('click', () => history.back());
  }

  private settings() {
    this.teardown();
    history.pushState({ sub: true }, '');
    const s = load();
    this.root.innerHTML = '';
    const page = el('div', 'subpage');
    page.innerHTML = `
      <div class="topbar"><button class="icon" data-act="back">←</button><div class="title"><b>Settings</b></div><span></span></div>
      <div class="settings">
        <label class="setting"><span>Sound effects</span><input type="checkbox" data-s="sound" ${s.settings.sound ? 'checked' : ''}/></label>
        <div class="setting"><span>Theme</span>
          <div class="seg">${(['auto', 'dark', 'light'] as const).map((t) => `<button data-theme-opt="${t}" class="${s.settings.theme === t ? 'on' : ''}">${t}</button>`).join('')}</div>
        </div>
        <h3>Play offline</h3>
        <p class="muted">Quirkbox runs entirely on your device. After it has loaded once, it works with no internet, on a plane or on the road.</p>
        <ul class="muted install">
          <li><b>iPhone / iPad:</b> open in Safari → Share → <i>Add to Home Screen</i>.</li>
          <li><b>Android:</b> Chrome menu ⋮ → <i>Install app</i>.</li>
          <li><b>Computer:</b> click the install icon in the address bar.</li>
        </ul>
        <p class="muted">${offlineStatus()}</p>
        <h3>Danger zone</h3>
        <button class="ghost danger" data-s="reset">Reset all progress</button>
      </div>`;
    this.root.appendChild(page);
    page.querySelector('[data-act="back"]')!.addEventListener('click', () => history.back());
    page.querySelector<HTMLInputElement>('[data-s="sound"]')!.addEventListener('change', (e) => {
      const on = (e.target as HTMLInputElement).checked;
      update((d) => (d.settings.sound = on));
      setSound(on);
      sfx.click();
    });
    page.querySelectorAll<HTMLButtonElement>('[data-theme-opt]').forEach((b) =>
      b.addEventListener('click', () => {
        update((d) => (d.settings.theme = b.dataset.themeOpt as 'auto' | 'dark' | 'light'));
        page.querySelectorAll('[data-theme-opt]').forEach((x) => x.classList.toggle('on', x === b));
        this.applyTheme();
      }),
    );
    page.querySelector('[data-s="reset"]')!.addEventListener('click', () => {
      const bg = this.modal(`
        <h2>Reset progress?</h2>
        <p class="muted">Levels, stars, streaks and your rule collection will be erased. This can’t be undone.</p>
        <div class="result-actions"><button class="ghost" data-c="no">Keep it</button><button class="primary danger" data-c="yes">Reset</button></div>`);
      bg.querySelector('[data-c="no"]')!.addEventListener('click', () => bg.remove());
      bg.querySelector('[data-c="yes"]')!.addEventListener('click', () => {
        resetAll();
        bg.remove();
        this.toast('Progress reset');
      });
    });
  }
}

function offlineStatus(): string {
  if (!('serviceWorker' in navigator)) return 'Offline mode isn’t supported in this browser.';
  return navigator.serviceWorker.controller ? '✓ Ready to play offline' : 'Preparing offline mode… (open once while online)';
}
