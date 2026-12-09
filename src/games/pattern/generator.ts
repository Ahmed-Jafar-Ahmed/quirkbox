import { Rng, hashString } from '../../core/rng';
import { colorsIn, countNonZero, equal, makeInput, type Grid } from './grid';
import { GEO, PRIMARY, SECONDARY, type Transform } from './transforms';

export interface PatternPuzzle {
  examples: { input: Grid; output: Grid }[];
  test: { input: Grid; output: Grid };
  steps: { id: string; title: string; text: string }[];
  palette: number[]; // colors offered in the editor (besides 0)
}

export function generatePattern(seed: string, difficulty: number): PatternPuzzle {
  const d = Math.max(1, Math.min(12, difficulty));
  const rng = new Rng(hashString(`pattern:${d}:${seed}`));
  for (let attempt = 0; attempt < 200; attempt++) {
    const p = tryBuild(rng, d);
    if (p) return p;
  }
  // Extremely unlikely; a guaranteed-valid simple puzzle.
  const g: Grid = [[1, 0, 0], [1, 1, 0], [0, 0, 0]];
  const out = g.map((r) => r.slice().reverse());
  return {
    examples: [{ input: g, output: out }],
    test: { input: [[2, 2, 0], [0, 0, 0], [0, 2, 0]], output: [[0, 2, 2], [0, 0, 0], [0, 2, 0]] },
    steps: [{ id: 'flipH', title: 'Mirror', text: 'Mirror it left ↔ right' }],
    palette: [1, 2],
  };
}

function tryBuild(rng: Rng, d: number): PatternPuzzle | null {
  const pool = PRIMARY.filter((t) => t.minD <= d);
  const t1 = rng.weighted(pool.map((t) => [t, t.weight] as const));
  let t2: Transform | null = null;
  if (d >= 5 && rng.chance(Math.min(0.75, 0.15 + d * 0.05))) {
    // Two geometric moves collapse into one (flip + half turn = other flip), so pair geometry with color only.
    const t1Geo = GEO.includes(t1) || t1.id === 'mirrorExtend' || t1.id === 'symmetrize' || t1.id === 'countBar';
    const sec = SECONDARY.filter((t) => t.id !== t1.id && (!t1Geo || !GEO.includes(t)));
    t2 = rng.pick(sec);
  }

  const nColors = t1.id === 'invert' ? 1 : rng.int(1, Math.min(4, 1 + Math.floor(d / 3)));
  const colors = rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, Math.max(nColors, t1.id === 'recolor' ? 2 : 1));
  const kind = rng.pick(t1.inputs);
  const maxS = t1.small ? 5 : d <= 3 ? 5 : d <= 7 ? 7 : 9;
  const minS = kind === 'rects' || kind === 'hollow' ? 5 : 3;
  const baseW = rng.int(minS, Math.max(minS, maxS));
  const baseH = rng.int(minS, Math.max(minS, maxS));
  const p1 = t1.setup ? t1.setup(rng, colors) : {};
  let p2: Record<string, any> = {};

  const pairs: { input: Grid; output: Grid }[] = [];
  for (let i = 0; i < 4; i++) {
    let ok = false;
    for (let tries = 0; tries < 15 && !ok; tries++) {
      const w = Math.max(minS, Math.min(maxS, baseW + rng.int(-1, 1)));
      const h = Math.max(minS, Math.min(maxS, baseH + rng.int(-1, 1)));
      const input = makeInput(rng, kind, w, h, colors);
      if (countNonZero(input) === 0) continue;
      if (t1.valid && !t1.valid(input, p1)) continue;
      let out = t1.apply(input, p1);
      if (t2) {
        if (i === 0 && tries === 0 && t2.setup) p2 = t2.setup(rng, colorsIn(out).length ? colorsIn(out) : colors);
        if (t2.valid && !t2.valid(out, p2)) continue;
        out = t2.apply(out, p2);
      }
      if (equal(out, input) || out.length === 0 || out[0].length === 0) continue;
      if (pairs.some((pr) => equal(pr.input, input))) continue;
      pairs.push({ input, output: out });
      ok = true;
    }
    if (!ok) return null;
  }

  const steps = [{ id: t1.id, title: t1.title, text: t1.describe(p1) }];
  if (t2) steps.push({ id: t2.id, title: t2.title, text: t2.describe(p2) });
  const palette = new Set<number>();
  for (const pr of pairs) {
    colorsIn(pr.input).forEach((c) => palette.add(c));
    colorsIn(pr.output).forEach((c) => palette.add(c));
  }
  return {
    examples: pairs.slice(0, 3),
    test: pairs[3],
    steps,
    palette: [...palette].sort((a, b) => a - b),
  };
}
