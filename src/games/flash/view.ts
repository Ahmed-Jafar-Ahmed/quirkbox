import { sfx } from '../../core/audio';
import { diff, editor, miniGrid } from '../gridui';
import { H, W } from '../pattern/grid';
import type { GameHost, GameView } from '../types';
import type { FlashPuzzle } from './generator';

export function mountFlash(root: HTMLElement, F: FlashPuzzle, host: GameHost): GameView {
  root.innerHTML = `
    <div class="flash">
      <div class="twist">${F.twist ? `<b>Twist:</b> ${F.twist.text}` : 'Memorize the pattern.'}</div>
      <div class="stage">
        <button class="primary big" data-act="go">I'm ready</button>
      </div>
      <div class="timer"><i></i></div>
      <div class="flash-actions" hidden>
        <button class="ghost" data-act="clear">Clear</button>
        <button class="primary" data-act="check">Check</button>
      </div>
    </div>`;
  const stage = root.querySelector('.stage') as HTMLElement;
  const timer = root.querySelector('.timer i') as HTMLElement;
  const actions = root.querySelector('.flash-actions') as HTMLElement;
  const avail = Math.min(root.clientWidth || 360, 420) - 40;
  const tw = W(F.target), th = H(F.target);
  const ed = editor(tw, th, F.palette, avail);
  let peeks = 0;
  let wrongs = 0;
  let hints = 0;
  let done = false;
  let showing = false;
  let tmr = 0;

  let flashed = false;
  function flash() {
    showing = true;
    flashed = true;
    stage.innerHTML = '';
    const g = miniGrid(F.shown, avail, 48);
    g.classList.add('flashing');
    stage.appendChild(g);
    actions.hidden = true;
    timer.style.transition = 'none';
    timer.style.width = '100%';
    void timer.offsetWidth;
    timer.style.transition = `width ${F.showMs}ms linear`;
    timer.style.width = '0%';
    sfx.portal();
    tmr = window.setTimeout(() => {
      showing = false;
      stage.innerHTML = '';
      stage.appendChild(ed.el);
      actions.hidden = false;
      host.status(F.twist ? F.twist.text : 'Rebuild it');
    }, F.showMs);
  }

  root.querySelector('[data-act="go"]')!.addEventListener('click', flash);
  root.querySelector('[data-act="clear"]')!.addEventListener('click', () => ed.set(F.target.map((r) => r.map(() => 0))));
  root.querySelector('[data-act="check"]')!.addEventListener('click', () => {
    if (done || showing) return;
    const { count } = diff(ed.get(), F.target);
    if (count === 0) {
      done = true;
      ed.setEnabled(false);
      sfx.win();
      stage.classList.add('correct');
      const penalty = peeks + wrongs + hints;
      const stars = penalty === 0 ? 3 : penalty === 1 ? 2 : 1;
      setTimeout(() => host.solved({
        stars,
        detail: penalty === 0 ? 'Perfect recall!' : `${peeks} peek${peeks === 1 ? '' : 's'}, ${wrongs} miss${wrongs === 1 ? '' : 'es'}`,
        revealed: [F.twist ? F.twist.text : 'Pure memory: rebuild exactly what you saw'],
        ruleIds: F.twist ? [F.twist.id] : [],
      }), 700);
      return;
    }
    wrongs++;
    sfx.wrong();
    host.status(`${count} cell${count === 1 ? '' : 's'} off. Fix them, or use a hint to peek again.`);
  });

  host.status('Tap “I’m ready” to see the pattern');

  return {
    destroy() {
      clearTimeout(tmr);
    },
    restart() {
      if (!done && !showing) ed.set(F.target.map((r) => r.map(() => 0)));
    },
    hint() {
      if (done || showing) return null;
      if (!flashed) return 'Tap “I’m ready” first. The pattern only shows briefly!';
      hints++;
      peeks++;
      flash();
      return 'Peeking again…';
    },
    hintsUsed: () => hints,
  };
}
