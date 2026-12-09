/**
 * The "Discover" rule engine.
 *
 * A level is a grid plus a RuleSet. Every rule is an independent switch, and the
 * generator mixes them at random, so each new seed can be a different *kind* of game.
 * The step function is pure (state in → new state out), which lets the same code
 * drive play, undo, the BFS solver, and hints.
 */

export const T = {
  Floor: 0,
  Wall: 1,
  Exit: 2,
  Target: 3,
  Pit: 4,
  Portal: 5,
  Plate: 6,
  Door: 7,
  Gate: 8, // aux = color (1..3)
  Pad: 9, // aux = color (1..3)
} as const;

export type Control = 'normal' | 'mirrorH' | 'mirrorV' | 'reverse' | 'rotate' | 'spin';
export type MoveMode = 'step' | 'slide' | 'hop' | 'tilt';
export type Goal = 'exit' | 'boxes' | 'gems' | 'paint' | 'bots';

export interface Rules {
  control: Control;
  move: MoveMode;
  boxes: 'push' | 'pull' | 'none';
  goal: Goal;
  wrap: boolean;
  trail: boolean;
  bots: 'none' | 'echo' | 'mirror';
  twins: boolean;
  gates: boolean;
  plates: boolean;
  pits: boolean;
  portals: boolean;
}

export interface State {
  players: number[];
  pcolor: number;
  boxes: number[];
  gems: number[];
  bots: number[];
  filled: number[]; // pits that boxes have filled
  painted: Uint8Array | null;
  tick: number; // successful moves mod 4 (drives spin + hop)
}

export interface Level {
  w: number;
  h: number;
  terrain: Uint8Array;
  aux: Uint8Array;
  portalPair: Int16Array; // cell → paired cell, or -1
  rules: Rules;
  start: State;
  palette: number;
  solution: number[]; // optimal input sequence found by the generator
}

// 0 up, 1 right, 2 down, 3 left
export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

export function mapControl(rules: Rules, d: number, tick: number): number {
  switch (rules.control) {
    case 'mirrorH':
      return d === 1 ? 3 : d === 3 ? 1 : d;
    case 'mirrorV':
      return d === 0 ? 2 : d === 2 ? 0 : d;
    case 'reverse':
      return (d + 2) % 4;
    case 'rotate':
      return (d + 1) % 4;
    case 'spin':
      return (d + tick) % 4;
    default:
      return d;
  }
}

export function cloneState(s: State): State {
  return {
    players: s.players.slice(),
    pcolor: s.pcolor,
    boxes: s.boxes.slice(),
    gems: s.gems.slice(),
    bots: s.bots.slice(),
    filled: s.filled.slice(),
    painted: s.painted ? s.painted.slice() : null,
    tick: s.tick,
  };
}

const EMPTY = 0,
  PLAYER = 1,
  BOX = 2,
  BOT = 3;

export interface StepResult {
  state: State;
  moved: boolean;
  events: Set<string>;
  /** Per-player list of cells visited this move, for animation. */
  paths: number[][];
}

/** Advance the world by one input direction. Pure: never mutates `s`. */
export function step(L: Level, s0: State, input: number): StepResult {
  const R = L.rules;
  const { w, h, terrain, aux } = L;
  const n = w * h;
  const s = cloneState(s0);
  const events = new Set<string>();
  const d = mapControl(R, input, s.tick);

  const occ = new Uint8Array(n);
  for (const p of s.players) occ[p] = PLAYER;
  for (const b of s.boxes) occ[b] = BOX;
  for (const b of s.bots) occ[b] = BOT;

  let doorsOpen = false;
  if (R.plates) {
    for (let i = 0; i < n; i++) if (terrain[i] === T.Plate && occ[i] !== EMPTY) doorsOpen = true;
  }

  const nb = (i: number, dir: number): number => {
    let x = (i % w) + DX[dir];
    let y = ((i / w) | 0) + DY[dir];
    if (x < 0 || y < 0 || x >= w || y >= h) {
      if (!R.wrap) return -1;
      x = (x + w) % w;
      y = (y + h) % h;
    }
    return y * w + x;
  };
  const isPit = (c: number) => terrain[c] === T.Pit && !s.filled.includes(c);
  const blocked = (c: number, who: 'p' | 'b' | 'r'): boolean => {
    if (c < 0) return true;
    const t = terrain[c];
    if (t === T.Wall) return true;
    if (t === T.Door && !doorsOpen && occ[c] === EMPTY) return true;
    if (t === T.Gate) return who === 'p' ? s.pcolor !== aux[c] : true;
    if (t === T.Pit && isPit(c)) return who !== 'b';
    if (who === 'p' && R.trail && s.painted && s.painted[c]) return true;
    return false;
  };

  const paths: number[][] = s.players.map((p) => [p]);

  /** Apply effects of a player arriving at cell c. Returns true if the move should stop (teleport). */
  const enter = (pi: number, c: number): boolean => {
    paths[pi].push(c);
    const gi = s.gems.indexOf(c);
    if (gi >= 0) {
      s.gems.splice(gi, 1);
      events.add('gem');
    }
    const t = terrain[c];
    if (t === T.Pad) {
      if (s.pcolor !== aux[c]) events.add('pad');
      s.pcolor = aux[c];
    } else if (t === T.Gate) events.add('gate');
    else if (t === T.Door) events.add('door');
    if (s.painted) {
      if (!s.painted[c]) events.add('paint');
      s.painted[c] = 1;
    }
    if (t === T.Portal) {
      const o = L.portalPair[c];
      if (o >= 0 && occ[o] === EMPTY) {
        occ[c] = EMPTY;
        occ[o] = PLAYER;
        s.players[pi] = o;
        events.add('portal');
        paths[pi].push(-2, o); // -2 marks a teleport for the animator
        if (s.painted) s.painted[o] = 1;
        return true;
      }
    }
    return false;
  };

  const moveBox = (from: number, to: number) => {
    const bi = s.boxes.indexOf(from);
    occ[from] = EMPTY;
    if (isPit(to)) {
      s.boxes.splice(bi, 1);
      s.filled.push(to);
      events.add('pit');
    } else {
      s.boxes[bi] = to;
      occ[to] = BOX;
    }
  };

  /** One-cell move of player pi in direction dir, with box interaction. */
  const tryStep = (pi: number, dir: number, allowPush: boolean): boolean => {
    const p = s.players[pi];
    const t = nb(p, dir);
    if (blocked(t, 'p')) return false;
    if (occ[t] === BOX) {
      if (!allowPush || R.boxes !== 'push') return false;
      const b2 = nb(t, dir);
      if (blocked(b2, 'b') || occ[b2] !== EMPTY) return false;
      moveBox(t, b2);
      events.add('push');
    } else if (occ[t] !== EMPTY) return false;
    occ[p] = EMPTY;
    occ[t] = PLAYER;
    s.players[pi] = t;
    if (R.boxes === 'pull') {
      const behind = nb(p, (dir + 2) % 4);
      if (behind >= 0 && occ[behind] === BOX) {
        moveBox(behind, p);
        events.add('pull');
      }
    }
    return true;
  };

  // Order movers so the one furthest along the direction moves first (lets twins move in a line).
  const order = (cells: number[], dir: number): number[] => {
    const idx = cells.map((_, i) => i);
    const proj = (c: number) => (c % w) * DX[dir] + ((c / w) | 0) * DY[dir];
    return idx.sort((a, b) => proj(cells[b]) - proj(cells[a]));
  };

  let moved = false;

  if (R.move === 'tilt') {
    // Everything movable slides until blocked.
    type M = { kind: 'p' | 'b'; i: number; c: number };
    const movers: M[] = [
      ...s.players.map((c, i) => ({ kind: 'p' as const, i, c })),
      ...s.boxes.map((c, i) => ({ kind: 'b' as const, i, c })),
    ];
    const proj = (c: number) => (c % w) * DX[d] + ((c / w) | 0) * DY[d];
    movers.sort((a, b) => proj(b.c) - proj(a.c));
    const boxPos = s.boxes.slice();
    const boxAlive = s.boxes.map(() => true);
    for (const m of movers) {
      if (m.kind === 'p') {
        let guard = n;
        while (guard-- > 0) {
          const p = s.players[m.i];
          const t = nb(p, d);
          if (blocked(t, 'p') || occ[t] !== EMPTY) break;
          occ[p] = EMPTY;
          occ[t] = PLAYER;
          s.players[m.i] = t;
          moved = true;
          if (enter(m.i, t)) break;
        }
      } else {
        let c = boxPos[m.i];
        let guard = n;
        while (guard-- > 0) {
          const t = nb(c, d);
          if (blocked(t, 'b') || occ[t] !== EMPTY) break;
          occ[c] = EMPTY;
          moved = true;
          if (isPit(t)) {
            s.filled.push(t);
            boxAlive[m.i] = false;
            events.add('pit');
            break;
          }
          occ[t] = BOX;
          c = t;
        }
        boxPos[m.i] = c;
      }
    }
    s.boxes = boxPos.filter((_, i) => boxAlive[i]);
  } else {
    const hop = R.move === 'hop' && s.tick % 2 === 1;
    for (const pi of order(s.players, d)) {
      if (hop) {
        const p = s.players[pi];
        const mid = nb(p, d);
        const t = mid < 0 ? -1 : nb(mid, d);
        if (!blocked(t, 'p') && occ[t] === EMPTY) {
          occ[p] = EMPTY;
          occ[t] = PLAYER;
          s.players[pi] = t;
          moved = true;
          events.add('hop');
          paths[pi].push(-1);
          enter(pi, t);
        }
      } else if (R.move === 'slide') {
        let steps = 0;
        while (steps < n && tryStep(pi, d, false)) {
          steps++;
          if (enter(pi, s.players[pi])) break;
        }
        if (steps > 0) moved = true;
        if (steps > 1) events.add('slide');
      } else {
        if (tryStep(pi, d, true)) {
          moved = true;
          enter(pi, s.players[pi]);
        }
      }
    }
  }

  if (moved && R.bots !== 'none' && s.bots.length) {
    const bd = R.bots === 'echo' ? d : d === 1 ? 3 : d === 3 ? 1 : d;
    for (const bi of order(s.bots, bd)) {
      const b = s.bots[bi];
      const t = nb(b, bd);
      if (!blocked(t, 'r') && occ[t] === EMPTY) {
        occ[b] = EMPTY;
        occ[t] = BOT;
        s.bots[bi] = t;
        events.add('bot');
      }
    }
  }

  if (moved) s.tick = (s.tick + 1) % 4;
  if (moved && R.wrap) {
    for (const path of paths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        if (a < 0 || b < 0) continue;
        const dist = Math.abs((a % w) - (b % w)) + Math.abs(((a / w) | 0) - ((b / w) | 0));
        if (dist > 1) events.add('wrap');
      }
      // hops: [p, -1, t] — distance over 2 means the hop wrapped
      for (let i = 2; i < path.length; i++) {
        if (path[i - 1] !== -1 || path[i - 2] < 0 || path[i] < 0) continue;
        const a = path[i - 2], b = path[i];
        const dist = Math.abs((a % w) - (b % w)) + Math.abs(((a / w) | 0) - ((b / w) | 0));
        if (dist > 2) events.add('wrap');
      }
    }
  }
  return { state: moved ? s : s0, moved, events, paths };
}

export function isWin(L: Level, s: State): boolean {
  const { terrain } = L;
  switch (L.rules.goal) {
    case 'exit':
      return s.players.every((p) => terrain[p] === T.Exit);
    case 'gems':
      return s.gems.length === 0;
    case 'boxes':
    case 'bots': {
      const set = new Set(L.rules.goal === 'boxes' ? s.boxes : s.bots);
      for (let i = 0; i < terrain.length; i++) if (terrain[i] === T.Target && !set.has(i)) return false;
      return true;
    }
    case 'paint': {
      if (!s.painted) return false;
      for (let i = 0; i < terrain.length; i++) if (paintable(terrain[i]) && !s.painted[i]) return false;
      return true;
    }
  }
}

export function paintable(t: number): boolean {
  return t === T.Floor || t === T.Exit || t === T.Target || t === T.Portal || t === T.Pad || t === T.Plate;
}

const sortedJoin = (a: number[]) => (a.length > 1 ? a.slice().sort((x, y) => x - y).join(',') : a.join(','));

/** Canonical key for the solver's visited set. */
export function stateKey(L: Level, s: State): string {
  const R = L.rules;
  let k = sortedJoin(s.players) + '|' + s.pcolor + '|' + sortedJoin(s.boxes) + '|' + s.gems.join(',') + '|' + sortedJoin(s.bots) + '|' + sortedJoin(s.filled);
  if (R.control === 'spin') k += '|' + s.tick;
  else if (R.move === 'hop') k += '|' + (s.tick % 2);
  if (s.painted) k += '|' + String.fromCharCode.apply(null, s.painted as unknown as number[]);
  return k;
}
