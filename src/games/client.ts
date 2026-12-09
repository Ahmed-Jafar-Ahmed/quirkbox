import { generate, type Generated } from './generate';
import { specToCode, type PuzzleSpec } from './types';

let worker: Worker | null = null;
let nextId = 1;
const pending = new Map<number, (g: Generated) => void>();
const cache = new Map<string, Promise<Generated>>();

function getWorker(): Worker | null {
  if (worker) return worker;
  try {
    worker = new Worker(new URL('./gen.worker.ts', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const { id, result } = e.data;
      const resolve = pending.get(id);
      pending.delete(id);
      if (resolve && result) resolve(result);
    };
    worker.onerror = () => {
      worker = null;
    };
  } catch {
    worker = null;
  }
  return worker;
}

/** Generate off the main thread (falls back to inline if workers are unavailable). Results are cached. */
export function request(spec: PuzzleSpec): Promise<Generated> {
  const key = specToCode(spec);
  const hit = cache.get(key);
  if (hit) return hit;
  const w = getWorker();
  const p = w
    ? new Promise<Generated>((resolve) => {
        const id = nextId++;
        const timer = setTimeout(() => {
          if (pending.has(id)) {
            pending.delete(id);
            resolve(generate(spec));
          }
        }, 8000);
        pending.set(id, (g) => {
          clearTimeout(timer);
          resolve(g);
        });
        w.postMessage({ id, spec });
      })
    : Promise.resolve().then(() => generate(spec));
  cache.set(key, p);
  if (cache.size > 12) cache.delete(cache.keys().next().value!);
  return p;
}

/** Warm the cache for the puzzle the player will probably get next. */
export function prefetch(spec: PuzzleSpec) {
  void request(spec);
}
