import { describe, expect, it } from 'vitest';
import { equal } from '../src/games/pattern/grid';
import { generatePattern } from '../src/games/pattern/generator';
import { generateFlash } from '../src/games/flash/generator';

describe('pattern generator', () => {
  it('produces valid, varied, deterministic puzzles', () => {
    const ids: Record<string, number> = {};
    for (let d = 1; d <= 12; d++)
      for (let i = 0; i < 40; i++) {
        const p = generatePattern(`S${i}`, d);
        expect(p.examples.length).toBeGreaterThanOrEqual(1);
        for (const ex of [...p.examples, p.test]) {
          expect(equal(ex.input, ex.output)).toBe(false);
          expect(ex.output.length).toBeGreaterThan(0);
          expect(ex.output.every((r) => r.length === ex.output[0].length)).toBe(true);
        }
        const key = p.steps.map((s) => s.id).join('+');
        ids[key] = (ids[key] ?? 0) + 1;
        expect(generatePattern(`S${i}`, d).test).toEqual(p.test);
      }
    console.log('pattern variety:', Object.keys(ids).length, 'distinct rule chains', ids);
    expect(Object.keys(ids).length).toBeGreaterThan(25);
  });
});

describe('flash generator', () => {
  it('produces puzzles at every difficulty', () => {
    for (let d = 1; d <= 12; d++)
      for (let i = 0; i < 30; i++) {
        const f = generateFlash(`F${i}`, d);
        expect(f.target.length).toBeGreaterThan(0);
        expect(f.showMs).toBeGreaterThan(1000);
      }
  });
});
