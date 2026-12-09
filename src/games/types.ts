import { normalizeCode } from '../core/rng';

export type Family = 'discover' | 'pattern' | 'flash';

export const FAMILY_LETTER: Record<Family, string> = { discover: 'D', pattern: 'P', flash: 'F' };
export const FAMILY_NAME: Record<Family, string> = {
  discover: 'Discover',
  pattern: 'Pattern',
  flash: 'Flash',
};
export const FAMILY_BLURB: Record<Family, string> = {
  discover: 'No instructions. Poke the world, learn its rules, win.',
  pattern: 'Study the examples. Find the transformation. Apply it.',
  flash: 'A pattern flashes, then vanishes. Rebuild it from memory.',
};

/** A puzzle is fully described by family + difficulty + seed: a shareable code like "D4-K3F9QX". */
export interface PuzzleSpec {
  family: Family;
  difficulty: number; // 1..12
  seed: string;
}

export function specToCode(s: PuzzleSpec): string {
  return `${FAMILY_LETTER[s.family]}${s.difficulty.toString(36).toUpperCase()}-${s.seed}`;
}

export function codeToSpec(code: string): PuzzleSpec | null {
  const c = normalizeCode(code);
  const m = /^([DPF])([0-9A-C])([A-Z0-9]{3,12})$/.exec(c);
  if (!m) return null;
  const family = (Object.keys(FAMILY_LETTER) as Family[]).find((f) => FAMILY_LETTER[f] === m[1])!;
  const difficulty = parseInt(m[2], 36);
  if (difficulty < 1 || difficulty > 12) return null;
  return { family, difficulty, seed: m[3] };
}

export interface SolveResult {
  stars: number; // 1..3
  detail: string; // e.g. "12 moves (best 10)"
  revealed: string[]; // human names of the hidden rules
  ruleIds: string[]; // stable ids for the rule collection
}

export interface GameHost {
  solved(r: SolveResult): void;
  /** Short status line under the board, e.g. move counter. */
  status(text: string): void;
}

export interface GameView {
  destroy(): void;
  /** Returns the hint text to show, or null if no more hints. */
  hint(): string | null;
  restart(): void;
  undo?(): void;
  hintsUsed(): number;
}
