import { describe, expect, it } from 'vitest';
import { isWin, step } from '../src/games/discover/engine';
import { generateDiscover } from '../src/games/discover/generator';

describe('discover generator', () => {
  it('produces solvable, deterministic levels at every difficulty', () => {
    const stats: Record<string, number> = {};
    let worst = 0;
    for (let d = 1; d <= 12; d++) {
      for (let i = 0; i < 25; i++) {
        const seed = `T${d}X${i}`;
        const t0 = performance.now();
        const L = generateDiscover(seed, d);
        worst = Math.max(worst, performance.now() - t0);
        expect(L.solution.length).toBeGreaterThan(0);
        let s = L.start;
        for (const dir of L.solution) s = step(L, s, dir).state;
        expect(isWin(L, s)).toBe(true);
        const key = `${L.rules.goal}/${L.rules.move}`;
        stats[key] = (stats[key] ?? 0) + 1;
        for (const e of ['wrap', 'portals', 'gates', 'plates', 'pits', 'twins'] as const)
          if (L.rules[e]) stats['+' + e] = (stats['+' + e] ?? 0) + 1;
        if (L.rules.control !== 'normal') stats['~' + L.rules.control] = (stats['~' + L.rules.control] ?? 0) + 1;
        if (L.w === 5 && L.h === 6 && L.terrain[29] === 2 && L.terrain[7] === 1) stats.fallback = (stats.fallback ?? 0) + 1;
        if (i === 0) {
          const again = generateDiscover(seed, d);
          expect(again.solution).toEqual(L.solution);
        }
      }
    }
    console.log('variety:', stats, 'worst gen ms:', Math.round(worst));
  });
});
