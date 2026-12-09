/** Synthesized sound effects: no audio files, so nothing extra to download or cache. */
let ctx: AudioContext | null = null;
let enabled = true;

export function setSound(on: boolean) {
  enabled = on;
}

function ac(): AudioContext | null {
  if (!enabled) return null;
  try {
    if (!ctx) ctx = new (window.AudioContext || (window as any).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, dur: number, type: OscillatorType = 'sine', vol = 0.12, delay = 0, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t0 = a.currentTime + delay;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t0);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(vol, t0 + 0.01);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(a.destination);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

export const sfx = {
  move: () => tone(320, 0.06, 'triangle', 0.06),
  slide: () => tone(500, 0.18, 'sine', 0.05, 0, 260),
  bump: () => tone(110, 0.08, 'square', 0.04),
  push: () => tone(160, 0.1, 'sawtooth', 0.05),
  gem: () => {
    tone(880, 0.1, 'sine', 0.08);
    tone(1320, 0.12, 'sine', 0.06, 0.06);
  },
  portal: () => tone(300, 0.25, 'sine', 0.07, 0, 1200),
  paint: () => tone(620, 0.05, 'triangle', 0.04),
  click: () => tone(700, 0.03, 'square', 0.03),
  wrong: () => {
    tone(200, 0.15, 'square', 0.05);
    tone(150, 0.2, 'square', 0.05, 0.12);
  },
  win: () => {
    [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.22, 'triangle', 0.08, i * 0.09));
  },
  undo: () => tone(400, 0.06, 'sine', 0.04, 0, 250),
};
