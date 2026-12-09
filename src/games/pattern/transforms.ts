import type { Rng } from '../../core/rng';
import { blank, clone, colorsIn, H, objects, W, type Grid, type InputKind } from './grid';

type P = Record<string, any>;

export interface Transform {
  id: string;
  title: string; // short name for the rule collection
  minD: number;
  weight: number;
  inputs: InputKind[];
  small?: boolean; // output grows: keep inputs small
  setup?(rng: Rng, colors: number[]): P;
  /** Optional input validity check (e.g. needs a unique largest object). */
  valid?(g: Grid, p: P): boolean;
  apply(g: Grid, p: P): Grid;
  describe(p: P): string;
}

const DIRS = ['up', 'right', 'down', 'left'] as const;
const DXY = [[0, -1], [1, 0], [0, 1], [-1, 0]];
const COLOR_NAMES = ['black', 'blue', 'red', 'green', 'yellow', 'gray', 'pink', 'orange', 'sky blue', 'maroon'];
export const colorName = (c: number) => COLOR_NAMES[c];

const unused = (rng: Rng, colors: number[]) => rng.pick([1, 2, 3, 4, 5, 6, 7, 8, 9].filter((c) => !colors.includes(c)));

const flipH = (g: Grid) => g.map((r) => r.slice().reverse());
const flipV = (g: Grid) => clone(g).reverse();
const transpose = (g: Grid) => Array.from({ length: W(g) }, (_, x) => g.map((r) => r[x]));
const rot90 = (g: Grid) => flipH(transpose(g));

export const GEO: Transform[] = [
  { id: 'flipH', title: 'Mirror', minD: 1, weight: 3, inputs: ['blobs', 'scatter', 'single'], apply: flipH, describe: () => 'Mirror it left ↔ right' },
  { id: 'flipV', title: 'Flip', minD: 1, weight: 3, inputs: ['blobs', 'scatter', 'single'], apply: flipV, describe: () => 'Flip it upside down' },
  { id: 'rot90', title: 'Quarter turn', minD: 3, weight: 2, inputs: ['blobs', 'scatter', 'single'], apply: rot90, describe: () => 'Rotate a quarter turn clockwise' },
  { id: 'rot180', title: 'Half turn', minD: 2, weight: 2, inputs: ['blobs', 'scatter'], apply: (g) => flipH(flipV(g)), describe: () => 'Rotate a half turn' },
  { id: 'transpose', title: 'Diagonal flip', minD: 5, weight: 1.5, inputs: ['blobs', 'scatter'], apply: transpose, describe: () => 'Flip across the diagonal' },
];

const recolor: Transform = {
  id: 'recolor', title: 'Recolor', minD: 1, weight: 3, inputs: ['blobs', 'scatter', 'rects', 'dots'],
  setup(rng, colors) {
    const from = rng.pick(colors);
    return { from, to: unused(rng, colors) };
  },
  valid: (g, p) => g.some((r) => r.includes(p.from)),
  apply: (g, p) => g.map((r) => r.map((c) => (c === p.from ? p.to : c))),
  describe: (p) => `Every ${colorName(p.from)} becomes ${colorName(p.to)}`,
};

const gravity: Transform = {
  id: 'gravity', title: 'Gravity', minD: 2, weight: 3, inputs: ['scatter', 'dots'],
  setup: (rng) => ({ dir: rng.int(0, 3) }),
  apply(g, p) {
    const w = W(g), h = H(g), out = blank(w, h);
    const vertical = p.dir === 0 || p.dir === 2;
    const lines = vertical ? w : h;
    const len = vertical ? h : w;
    for (let l = 0; l < lines; l++) {
      const vals: number[] = [];
      for (let i = 0; i < len; i++) {
        const v = vertical ? g[i][l] : g[l][i];
        if (v) vals.push(v);
      }
      const toEnd = p.dir === 2 || p.dir === 1;
      for (let k = 0; k < vals.length; k++) {
        const i = toEnd ? len - vals.length + k : k;
        if (vertical) out[i][l] = vals[k];
        else out[l][i] = vals[k];
      }
    }
    return out;
  },
  describe: (p) => `Everything falls ${DIRS[p.dir]}`,
};

const scale2: Transform = {
  id: 'scale2', title: 'Zoom', minD: 3, weight: 2, inputs: ['blobs', 'scatter', 'single'], small: true,
  apply: (g) => g.flatMap((r) => [r.flatMap((c) => [c, c]), r.flatMap((c) => [c, c])]),
  describe: () => 'Scale it up 2×',
};

const mirrorExtend: Transform = {
  id: 'mirrorExtend', title: 'Reflection', minD: 4, weight: 2, inputs: ['blobs', 'scatter'], small: true,
  setup: (rng) => ({ vertical: rng.chance(0.5) }),
  apply: (g, p) => (p.vertical ? [...clone(g), ...flipV(g)] : g.map((r) => [...r, ...r.slice().reverse()])),
  describe: (p) => (p.vertical ? 'Add its reflection below' : 'Add its reflection to the right'),
};

const outline: Transform = {
  id: 'outline', title: 'Hollow out', minD: 2, weight: 2, inputs: ['rects'],
  apply(g) {
    const out = clone(g), w = W(g), h = H(g);
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const c = g[y][x];
        if (c && [g[y - 1][x], g[y + 1][x], g[y][x - 1], g[y][x + 1], g[y - 1][x - 1], g[y + 1][x + 1], g[y - 1][x + 1], g[y + 1][x - 1]].every((v) => v === c)) out[y][x] = 0;
      }
    return out;
  },
  describe: () => 'Hollow out every solid shape',
};

const fillHoles: Transform = {
  id: 'fillHoles', title: 'Fill inside', minD: 3, weight: 2.5, inputs: ['hollow'],
  setup: (rng, colors) => ({ c: unused(rng, colors) }),
  apply(g, p) {
    const w = W(g), h = H(g);
    const outside = blank(w, h);
    const st: [number, number][] = [];
    for (let x = 0; x < w; x++) st.push([x, 0], [x, h - 1]);
    for (let y = 0; y < h; y++) st.push([0, y], [w - 1, y]);
    while (st.length) {
      const [x, y] = st.pop()!;
      if (x < 0 || y < 0 || x >= w || y >= h || outside[y][x] || g[y][x]) continue;
      outside[y][x] = 1;
      st.push([x + 1, y], [x - 1, y], [x, y + 1], [x, y - 1]);
    }
    return g.map((r, y) => r.map((c, x) => (c || outside[y][x] ? c : p.c)));
  },
  describe: (p) => `Fill enclosed spaces with ${colorName(p.c)}`,
};

const rays: Transform = {
  id: 'rays', title: 'Rays', minD: 2, weight: 3, inputs: ['dots'],
  setup: (rng) => ({ dirs: rng.pick([[0], [1], [2], [3], [0, 2], [1, 3], [0, 1, 2, 3]]) }),
  apply(g, p) {
    const out = clone(g), w = W(g), h = H(g);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = g[y][x];
        if (!c) continue;
        for (const d of p.dirs as number[]) {
          let nx = x + DXY[d][0], ny = y + DXY[d][1];
          while (nx >= 0 && ny >= 0 && nx < w && ny < h && !g[ny][nx]) {
            out[ny][nx] = c;
            nx += DXY[d][0];
            ny += DXY[d][1];
          }
        }
      }
    return out;
  },
  describe: (p) =>
    p.dirs.length === 4 ? 'Each dot shoots lines in all four directions' : p.dirs.length === 2 ? `Each dot shoots lines ${p.dirs[0] === 0 ? 'up and down' : 'left and right'}` : `Each dot shoots a line ${DIRS[p.dirs[0]]}`,
};

const crop: Transform = {
  id: 'crop', title: 'Crop', minD: 4, weight: 2, inputs: ['single'],
  valid: (g) => {
    const o = objects(g);
    return o.length === 1;
  },
  apply(g) {
    let x0 = 99, y0 = 99, x1 = -1, y1 = -1;
    g.forEach((r, y) => r.forEach((c, x) => {
      if (c) {
        x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
      }
    }));
    return g.slice(y0, y1 + 1).map((r) => r.slice(x0, x1 + 1));
  },
  describe: () => 'Crop to just the shape',
};

const connect: Transform = {
  id: 'connect', title: 'Connect', minD: 3, weight: 2.5, inputs: ['pairs'],
  valid: (g) => colorsIn(g).length > 0,
  apply(g) {
    const out = clone(g), w = W(g), h = H(g);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const c = g[y][x];
        if (!c) continue;
        for (let x2 = x + 1; x2 < w; x2++) if (g[y][x2] === c) { for (let k = x; k <= x2; k++) out[y][k] = c; break; } else if (g[y][x2]) break;
        for (let y2 = y + 1; y2 < h; y2++) if (g[y2][x] === c) { for (let k = y; k <= y2; k++) out[k][x] = c; break; } else if (g[y2][x]) break;
      }
    return out;
  },
  describe: () => 'Connect matching dots with a line',
};

const largestOnly: Transform = {
  id: 'largest', title: 'Biggest wins', minD: 4, weight: 2, inputs: ['blobs'],
  valid(g) {
    const s = objects(g).map((o) => o.cells.length).sort((a, b) => b - a);
    return s.length >= 2 && s[0] > s[1];
  },
  apply(g) {
    const objs = objects(g).sort((a, b) => b.cells.length - a.cells.length);
    const out = blank(W(g), H(g));
    for (const [x, y] of objs[0].cells) out[y][x] = objs[0].color;
    return out;
  },
  describe: () => 'Keep only the biggest shape',
};

const largestRecolor: Transform = {
  id: 'largestRecolor', title: 'Crown the biggest', minD: 5, weight: 2, inputs: ['blobs'],
  setup: (rng, colors) => ({ c: unused(rng, colors) }),
  valid: largestOnly.valid,
  apply(g, p) {
    const objs = objects(g).sort((a, b) => b.cells.length - a.cells.length);
    const out = clone(g);
    for (const [x, y] of objs[0].cells) out[y][x] = p.c;
    return out;
  },
  describe: (p) => `The biggest shape turns ${colorName(p.c)}`,
};

const smallestRecolor: Transform = {
  id: 'smallestRecolor', title: 'Underdog', minD: 6, weight: 1.5, inputs: ['blobs'],
  setup: (rng, colors) => ({ c: unused(rng, colors) }),
  valid(g) {
    const s = objects(g).map((o) => o.cells.length).sort((a, b) => a - b);
    return s.length >= 2 && s[0] < s[1];
  },
  apply(g, p) {
    const objs = objects(g).sort((a, b) => a.cells.length - b.cells.length);
    const out = clone(g);
    for (const [x, y] of objs[0].cells) out[y][x] = p.c;
    return out;
  },
  describe: (p) => `The smallest shape turns ${colorName(p.c)}`,
};

const border: Transform = {
  id: 'border', title: 'Frame', minD: 1, weight: 1.5, inputs: ['blobs', 'scatter', 'dots'],
  setup: (rng, colors) => ({ c: unused(rng, colors) }),
  apply: (g, p) => g.map((r, y) => r.map((c, x) => (y === 0 || x === 0 || y === H(g) - 1 || x === W(g) - 1 ? p.c : c))),
  describe: (p) => `Draw a ${colorName(p.c)} frame around the edge`,
};

const invert: Transform = {
  id: 'invert', title: 'Negative', minD: 3, weight: 2, inputs: ['blobs', 'scatter'],
  valid: (g) => colorsIn(g).length === 1,
  apply(g) {
    const c = colorsIn(g)[0];
    return g.map((r) => r.map((v) => (v ? 0 : c)));
  },
  describe: () => 'Swap the shape and the background',
};

const symmetrize: Transform = {
  id: 'symmetrize', title: 'Symmetry', minD: 4, weight: 2, inputs: ['scatter', 'blobs'],
  setup: (rng) => ({ vertical: rng.chance(0.5) }),
  apply(g, p) {
    const out = clone(g), w = W(g), h = H(g);
    if (p.vertical) for (let y = 0; y < h; y++) for (let x = 0; x < Math.floor(w / 2); x++) out[y][w - 1 - x] = g[y][x];
    else for (let y = 0; y < Math.floor(h / 2); y++) out[h - 1 - y] = g[y].slice();
    return out;
  },
  describe: (p) => (p.vertical ? 'Copy the left half onto the right, mirrored' : 'Copy the top half onto the bottom, mirrored'),
};

const shift: Transform = {
  id: 'shift', title: 'Conveyor', minD: 2, weight: 2, inputs: ['blobs', 'scatter'],
  setup: (rng) => ({ dir: rng.int(0, 3) }),
  apply(g, p) {
    const w = W(g), h = H(g), out = blank(w, h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) out[(y + DXY[p.dir][1] + h) % h][(x + DXY[p.dir][0] + w) % w] = g[y][x];
    return out;
  },
  describe: (p) => `Everything shifts one step ${DIRS[p.dir]}, wrapping around`,
};

const denoise: Transform = {
  id: 'denoise', title: 'Clean up', minD: 3, weight: 2, inputs: ['noisy'],
  valid: (g) => objects(g).some((o) => o.cells.length === 1) && objects(g).some((o) => o.cells.length > 1),
  apply(g) {
    const out = clone(g);
    for (const o of objects(g)) if (o.cells.length === 1) for (const [x, y] of o.cells) out[y][x] = 0;
    return out;
  },
  describe: () => 'Remove the lone specks',
};

const countBar: Transform = {
  id: 'countBar', title: 'Tally', minD: 6, weight: 1.5, inputs: ['blobs'],
  apply(g) {
    const objs = objects(g);
    return [objs.map((o) => o.color)];
  },
  describe: () => 'One cell per shape, in reading order',
};

export const PRIMARY: Transform[] = [
  ...GEO, recolor, gravity, scale2, mirrorExtend, outline, fillHoles, rays, crop, connect,
  largestOnly, largestRecolor, smallestRecolor, border, invert, symmetrize, shift, denoise, countBar,
];

/** Transforms that can be chained after a primary one without needing a special input. */
export const SECONDARY: Transform[] = [...GEO, recolor];
