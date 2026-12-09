import { sfx } from '../../core/audio';
import { diff, editor, miniGrid } from '../gridui';
import type { GameHost, GameView } from '../types';
import type { PatternPuzzle } from './generator';
import { H, W } from './grid';

const MAX_TRIES = 3;

export function mountPattern(root: HTMLElement, P: PatternPuzzle, host: GameHost): GameView {
  root.innerHTML = `
    <div class="pattern">
      <div class="examples"></div>
      <div class="test-area">
        <div class="test-in"><div class="lbl">Test</div></div>
        <div class="arrow">→</div>
        <div class="test-out"><div class="lbl">Your answer <span class="dims"></span></div></div>
      </div>
      <div class="pattern-actions">
        <button class="ghost" data-act="copy">Copy input</button>
        <button class="ghost" data-act="clear">Clear</button>
        <button class="primary" data-act="check">Check</button>
      </div>
    </div>`;
  const exEl = root.querySelector('.examples')!;
  const avail = Math.min(root.clientWidth || 360, 520);
  const exPx = Math.min(130, Math.floor((avail - 70) / 2));
  P.examples.forEach((ex, i) => {
    const row = document.createElement('div');
    row.className = 'ex';
    const lbl = document.createElement('div');
    lbl.className = 'lbl';
    lbl.textContent = `Example ${i + 1}`;
    const pair = document.createElement('div');
    pair.className = 'pair';
    const arrow = document.createElement('div');
    arrow.className = 'arrow';
    arrow.textContent = '→';
    pair.append(miniGrid(ex.input, exPx), arrow, miniGrid(ex.output, exPx));
    row.append(lbl, pair);
    exEl.appendChild(row);
  });
  const ow = W(P.test.output), oh = H(P.test.output);
  root.querySelector('.test-in')!.appendChild(miniGrid(P.test.input, Math.min(140, exPx + 10)));
  root.querySelector('.dims')!.textContent = `${ow}×${oh}`;
  const ed = editor(ow, oh, P.palette, Math.min(avail - 40, 340));
  root.querySelector('.test-out')!.appendChild(ed.el);

  let tries = 0;
  let hints = 0;
  let done = false;
  const sameSize = W(P.test.input) === ow && H(P.test.input) === oh;
  const copyBtn = root.querySelector('[data-act="copy"]') as HTMLButtonElement;
  if (!sameSize) copyBtn.disabled = true;
  copyBtn.addEventListener('click', () => sameSize && ed.set(P.test.input));
  root.querySelector('[data-act="clear"]')!.addEventListener('click', () => ed.set(P.test.output.map((r) => r.map(() => 0))));
  root.querySelector('[data-act="check"]')!.addEventListener('click', check);

  const status = () => host.status(done ? '' : `${MAX_TRIES - tries} ${MAX_TRIES - tries === 1 ? 'try' : 'tries'} left`);
  status();

  function check() {
    if (done) return;
    const { count } = diff(ed.get(), P.test.output);
    if (count === 0) {
      done = true;
      ed.setEnabled(false);
      sfx.win();
      root.querySelector('.test-out')!.classList.add('correct');
      let stars = tries === 0 ? 3 : tries === 1 ? 2 : 1;
      if (hints >= 1) stars = Math.min(stars, 2);
      if (hints >= 2) stars = 1;
      setTimeout(() => host.solved({
        stars,
        detail: tries === 0 ? 'First try!' : `Solved on try ${tries + 1}`,
        revealed: P.steps.map((s) => s.text),
        ruleIds: P.steps.map((s) => 'p:' + s.id),
      }), 700);
      return;
    }
    tries++;
    sfx.wrong();
    const out = root.querySelector('.test-out')!;
    out.classList.remove('shake');
    void (out as HTMLElement).offsetWidth;
    out.classList.add('shake');
    if (tries >= MAX_TRIES) {
      done = true;
      ed.set(P.test.output);
      ed.setEnabled(false);
      host.status('Out of tries. Here is the answer.');
      setTimeout(() => host.solved({ stars: 0, detail: 'Out of tries', revealed: P.steps.map((s) => s.text), ruleIds: [] }), 1600);
      return;
    }
    host.status(`${count} cell${count === 1 ? '' : 's'} off · ${MAX_TRIES - tries} ${MAX_TRIES - tries === 1 ? 'try' : 'tries'} left`);
  }

  return {
    destroy() {},
    restart() {
      if (!done) ed.set(P.test.output.map((r) => r.map(() => 0)));
    },
    hint() {
      if (done) return null;
      hints++;
      if (hints === 1) return `Rule: ${P.steps[0].text}.` + (P.steps.length > 1 ? ' (and one more thing…)' : '');
      if (hints === 2 && P.steps.length > 1) return `Then: ${P.steps[1].text}.`;
      // reveal a few correct cells
      const cur = ed.get();
      const { wrong } = diff(cur, P.test.output);
      const bad: [number, number][] = [];
      wrong.forEach((r, y) => r.forEach((b, x) => b && bad.push([x, y])));
      if (!bad.length) return 'Your answer is already right. Press Check!';
      for (let i = 0; i < 3 && bad.length; i++) {
        const [x, y] = bad.splice(Math.floor(Math.random() * bad.length), 1)[0];
        cur[y][x] = P.test.output[y][x];
      }
      ed.set(cur);
      return 'Filled in a few correct cells.';
    },
    hintsUsed: () => hints,
  };
}
