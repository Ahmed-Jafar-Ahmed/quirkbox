import { isWin, stateKey, step, type Level, type State } from './engine';

export interface SolveOutput {
  path: number[] | null; // input directions, or null if unsolved within budget
  explored: number;
  exhausted: boolean; // true if the whole reachable space was searched (so null = truly unsolvable)
}

/** Breadth-first search for the shortest input sequence that wins. */
export function solve(L: Level, from: State, maxNodes: number): SolveOutput {
  if (isWin(L, from)) return { path: [], explored: 1, exhausted: false };
  const states: State[] = [from];
  const parent: number[] = [-1];
  const via: number[] = [-1];
  const seen = new Set<string>([stateKey(L, from)]);
  let head = 0;
  while (head < states.length) {
    if (states.length > maxNodes) return { path: null, explored: states.length, exhausted: false };
    const cur = states[head];
    for (let d = 0; d < 4; d++) {
      const r = step(L, cur, d);
      if (!r.moved) continue;
      const k = stateKey(L, r.state);
      if (seen.has(k)) continue;
      seen.add(k);
      states.push(r.state);
      parent.push(head);
      via.push(d);
      if (isWin(L, r.state)) {
        const path: number[] = [];
        let i = states.length - 1;
        while (parent[i] !== -1) {
          path.push(via[i]);
          i = parent[i];
        }
        return { path: path.reverse(), explored: states.length, exhausted: false };
      }
    }
    head++;
  }
  return { path: null, explored: states.length, exhausted: true };
}
