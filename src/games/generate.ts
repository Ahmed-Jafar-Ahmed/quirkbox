import type { Level } from './discover/engine';
import { generateDiscover } from './discover/generator';
import { generateFlash, type FlashPuzzle } from './flash/generator';
import { generatePattern, type PatternPuzzle } from './pattern/generator';
import type { PuzzleSpec } from './types';

export type Generated =
  | { family: 'discover'; level: Level }
  | { family: 'pattern'; puzzle: PatternPuzzle }
  | { family: 'flash'; puzzle: FlashPuzzle };

export function generate(spec: PuzzleSpec): Generated {
  switch (spec.family) {
    case 'discover':
      return { family: 'discover', level: generateDiscover(spec.seed, spec.difficulty) };
    case 'pattern':
      return { family: 'pattern', puzzle: generatePattern(spec.seed, spec.difficulty) };
    case 'flash':
      return { family: 'flash', puzzle: generateFlash(spec.seed, spec.difficulty) };
  }
}
