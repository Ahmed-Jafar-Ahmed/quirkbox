/// <reference lib="webworker" />
import { generate } from './generate';
import type { PuzzleSpec } from './types';

self.onmessage = (e: MessageEvent<{ id: number; spec: PuzzleSpec }>) => {
  const { id, spec } = e.data;
  try {
    (self as unknown as Worker).postMessage({ id, result: generate(spec) });
  } catch (err) {
    (self as unknown as Worker).postMessage({ id, error: String(err) });
  }
};
