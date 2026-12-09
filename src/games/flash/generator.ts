import { Rng, hashString } from '../../core/rng';
import { blank, colorsIn, equal, type Grid } from '../pattern/grid';

export interface FlashPuzzle {
  shown: Grid; // what flashes on screen
  target: Grid; // what you must rebuild
  twist: { id: string; text: string } | null;
  showMs: number;
  palette: number[];
}

const TWISTS = [
  { id: 'flash:mirror', text: 'Rebuild it mirrored left ↔ right', minD: 4, f: (g: Grid) => g.map((r) => r.slice().reverse()) },
  { id: 'flash:flip', text: 'Rebuild it upside down', minD: 4, f: (g: Grid) => g.map((r) => r.slice()).reverse() },
  {
    id: 'flash:rotate', text: 'Rebuild it rotated a quarter turn clockwise', minD: 7,
    f: (g: Grid) => Array.from({ length: g[0].length }, (_, x) => g.map((r) => r[x]).reverse()),
  },
  {
    id: 'flash:swap', text: 'Rebuild it with the two colors swapped', minD: 6,
    f: (g: Grid) => {
      const [a, b] = colorsIn(g);
      return g.map((r) => r.map((c) => (c === a ? b : c === b ? a : c)));
    },
    needs2: true,
  },
  { id: 'flash:invert', text: 'Rebuild the empty cells instead', minD: 5, f: (g: Grid) => g.map((r) => r.map((c) => (c ? 0 : 1))), needs1: true },
];

export const FLASH_TWISTS = TWISTS.map((t) => ({ id: t.id, title: t.text }));

export function generateFlash(seed: string, difficulty: number): FlashPuzzle {
  const d = Math.max(1, Math.min(12, difficulty));
  const rng = new Rng(hashString(`flash:${d}:${seed}`));
  const w = d <= 2 ? 3 : d <= 4 ? 4 : d <= 8 ? 5 : 6;
  const h = d <= 2 ? 3 : d <= 5 ? 4 : d <= 9 ? 5 : 6;
  for (;;) {
    let twist: (typeof TWISTS)[number] | null = null;
    if (d >= 4 && rng.chance(0.55)) twist = rng.pick(TWISTS.filter((t) => t.minD <= d));
    const nColors = twist?.needs1 ? 1 : twist?.needs2 ? 2 : d <= 3 ? 1 : d <= 7 ? 2 : 3;
    const colors = rng.shuffle([1, 2, 3, 4, 6, 7, 8]).slice(0, nColors);
    if (twist?.needs1) colors[0] = 1;
    const g = blank(w, h);
    const k = Math.round(w * h * (0.3 + rng.next() * 0.15));
    let placed = 0;
    while (placed < k) {
      const x = rng.int(0, w - 1), y = rng.int(0, h - 1);
      if (!g[y][x]) {
        g[y][x] = colors[placed % nColors];
        placed++;
      }
    }
    const target = twist ? twist.f(g) : g;
    if (twist && equal(target, g)) continue;
    const palette = [...new Set([...colorsIn(g), ...colorsIn(target)])].sort((a, b) => a - b);
    return {
      shown: g,
      target,
      twist: twist ? { id: twist.id, text: twist.text } : null,
      showMs: Math.max(1200, 900 + k * (d <= 4 ? 380 : d <= 8 ? 300 : 240)),
      palette,
    };
  }
}
