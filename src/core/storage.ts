import type { Family } from '../games/types';

export interface SaveData {
  version: 1;
  level: Record<Family, number>;
  solved: number;
  stars: number;
  streak: number;
  bestStreak: number;
  discovered: Record<string, number>; // rule name → times seen solved
  daily: Record<string, { done: number; stars: number }>; // date → progress
  settings: { sound: boolean; theme: 'auto' | 'dark' | 'light' };
}

const KEY = 'quirkbox.save.v1';

function fresh(): SaveData {
  return {
    version: 1,
    level: { discover: 1, pattern: 1, flash: 1 },
    solved: 0,
    stars: 0,
    streak: 0,
    bestStreak: 0,
    discovered: {},
    daily: {},
    settings: { sound: true, theme: 'auto' },
  };
}

let cache: SaveData | null = null;

export function load(): SaveData {
  if (cache) return cache;
  let data = fresh();
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      data = { ...data, ...parsed, level: { ...data.level, ...parsed.level }, settings: { ...data.settings, ...parsed.settings } };
    }
  } catch {
    /* private mode or corrupt data: start fresh */
  }
  cache = data;
  return data;
}

export function save(): void {
  if (!cache) return;
  try {
    localStorage.setItem(KEY, JSON.stringify(cache));
  } catch {
    /* storage unavailable: progress lives for this session only */
  }
}

export function update(fn: (d: SaveData) => void): void {
  fn(load());
  save();
}

export function resetAll(): void {
  cache = fresh();
  save();
}
