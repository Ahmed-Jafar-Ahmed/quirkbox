import type { Rng } from '../../core/rng';

/** A colored grid: rows of color indices 0..9, where 0 is the empty background. */
export type Grid = number[][];

export const blank = (w: number, h: number, c = 0): Grid => Array.from({ length: h }, () => Array(w).fill(c));
export const clone = (g: Grid): Grid => g.map((r) => r.slice());
export const W = (g: Grid) => (g[0] ? g[0].length : 0);
export const H = (g: Grid) => g.length;
export const equal = (a: Grid, b: Grid) =>
  H(a) === H(b) && W(a) === W(b) && a.every((r, y) => r.every((v, x) => v === b[y][x]));
export const colorsIn = (g: Grid): number[] => [...new Set(g.flat())].filter((c) => c !== 0).sort((a, b) => a - b);
export const countNonZero = (g: Grid) => g.flat().filter((c) => c !== 0).length;

export interface Obj {
  cells: [number, number][]; // [x, y]
  color: number;
}

/** 4-connected same-color objects. */
export function objects(g: Grid): Obj[] {
  const h = H(g), w = W(g);
  const seen = blank(w, h);
  const out: Obj[] = [];
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if (!g[y][x] || seen[y][x]) continue;
      const color = g[y][x];
      const cells: [number, number][] = [];
      const st: [number, number][] = [[x, y]];
      seen[y][x] = 1;
      while (st.length) {
        const [cx, cy] = st.pop()!;
        cells.push([cx, cy]);
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = cx + dx, ny = cy + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && !seen[ny][nx] && g[ny][nx] === color) {
            seen[ny][nx] = 1;
            st.push([nx, ny]);
          }
        }
      }
      out.push({ cells, color });
    }
  return out;
}

// ---------------- input makers ----------------

export type InputKind = 'scatter' | 'blobs' | 'rects' | 'hollow' | 'dots' | 'single' | 'noisy' | 'pairs';

const POLY = [
  [[0, 0], [1, 0], [0, 1], [1, 1]],
  [[0, 0], [1, 0], [2, 0]],
  [[0, 0], [0, 1], [0, 2], [1, 2]],
  [[1, 0], [0, 1], [1, 1], [2, 1]],
  [[0, 0], [1, 0], [1, 1], [2, 1]],
  [[0, 0], [1, 0]],
  [[0, 0], [1, 1], [0, 1]],
  [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
  [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
] as const;

function canPlace(g: Grid, cells: [number, number][], pad: boolean): boolean {
  const h = H(g), w = W(g);
  for (const [x, y] of cells) {
    if (x < 0 || y < 0 || x >= w || y >= h || g[y][x]) return false;
    if (pad)
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx, ny = y + dy;
          if (nx >= 0 && ny >= 0 && nx < w && ny < h && g[ny][nx]) return false;
        }
  }
  return true;
}

export function makeInput(rng: Rng, kind: InputKind, w: number, h: number, colors: number[]): Grid {
  const g = blank(w, h);
  const col = () => rng.pick(colors);
  switch (kind) {
    case 'scatter': {
      const k = Math.max(3, Math.floor(w * h * (0.2 + rng.next() * 0.2)));
      for (let i = 0; i < k; i++) g[rng.int(0, h - 1)][rng.int(0, w - 1)] = col();
      break;
    }
    case 'dots': {
      const k = rng.int(2, Math.max(2, Math.floor((w + h) / 3)));
      for (let i = 0; i < k * 4 && countNonZero(g) < k; i++) {
        const x = rng.int(0, w - 1), y = rng.int(0, h - 1);
        if (canPlace(g, [[x, y]], true)) g[y][x] = col();
      }
      break;
    }
    case 'blobs':
    case 'noisy':
    case 'single': {
      const k = kind === 'single' ? 1 : rng.int(2, 4);
      for (let i = 0, placed = 0; i < 40 && placed < k; i++) {
        const shape = rng.pick(POLY);
        const ox = rng.int(0, w - 1), oy = rng.int(0, h - 1);
        const cells = shape.map(([x, y]) => [x + ox, y + oy] as [number, number]);
        if (!canPlace(g, cells, true)) continue;
        const c = col();
        for (const [x, y] of cells) g[y][x] = c;
        placed++;
      }
      if (kind === 'noisy') {
        const k2 = rng.int(2, 4);
        for (let i = 0, placed = 0; i < 40 && placed < k2; i++) {
          const x = rng.int(0, w - 1), y = rng.int(0, h - 1);
          if (canPlace(g, [[x, y]], true)) {
            g[y][x] = col();
            placed++;
          }
        }
      }
      break;
    }
    case 'rects':
    case 'hollow': {
      const k = rng.int(1, 3);
      for (let i = 0, placed = 0; i < 40 && placed < k; i++) {
        const rw = rng.int(3, Math.min(5, w)), rh = rng.int(3, Math.min(5, h));
        const ox = rng.int(0, w - rw), oy = rng.int(0, h - rh);
        const cells: [number, number][] = [];
        for (let y = 0; y < rh; y++)
          for (let x = 0; x < rw; x++) {
            if (kind === 'hollow' && x > 0 && y > 0 && x < rw - 1 && y < rh - 1) continue;
            cells.push([ox + x, oy + y]);
          }
        if (!canPlace(g, cells, true)) continue;
        const c = col();
        for (const [x, y] of cells) g[y][x] = c;
        placed++;
      }
      break;
    }
    case 'pairs': {
      const k = rng.int(1, 3);
      for (let i = 0, placed = 0; i < 60 && placed < k; i++) {
        const c = col();
        if (rng.chance(0.5)) {
          const y = rng.int(0, h - 1), x1 = rng.int(0, w - 3), x2 = rng.int(x1 + 2, w - 1);
          let ok = true;
          for (let x = x1; x <= x2; x++) if (g[y][x]) ok = false;
          if (!ok || (y > 0 && g[y - 1].some((v) => v)) || (y < h - 1 && g[y + 1].some((v) => v))) continue;
          g[y][x1] = c;
          g[y][x2] = c;
        } else {
          const x = rng.int(0, w - 1), y1 = rng.int(0, h - 3), y2 = rng.int(y1 + 2, h - 1);
          let ok = true;
          for (let y = 0; y < h; y++) if (g[y][x] || (x > 0 && g[y][x - 1]) || (x < w - 1 && g[y][x + 1])) ok = false;
          if (!ok) continue;
          g[y1][x] = c;
          g[y2][x] = c;
        }
        placed++;
      }
      break;
    }
  }
  return g;
}
