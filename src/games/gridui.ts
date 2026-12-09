import { sfx } from '../core/audio';
import { blank, clone, H, W, type Grid } from './pattern/grid';

/** Static, read-only rendering of a grid. */
export function miniGrid(g: Grid, maxPx = 120, maxCell = 22): HTMLElement {
  const el = document.createElement('div');
  el.className = 'mini';
  const w = W(g), h = H(g);
  const size = Math.max(6, Math.min(maxCell, Math.floor(maxPx / Math.max(w, h))));
  el.style.gridTemplateColumns = `repeat(${w}, ${size}px)`;
  for (const row of g)
    for (const c of row) {
      const d = document.createElement('i');
      d.className = `c${c}`;
      d.style.width = d.style.height = `${size}px`;
      el.appendChild(d);
    }
  return el;
}

export interface Editor {
  el: HTMLElement;
  get(): Grid;
  set(g: Grid): void;
  mark(wrong: boolean[][] | null): void;
  setEnabled(on: boolean): void;
}

/** Paintable grid with a palette, a brush/fill toggle, and drag-to-paint. */
export function editor(w: number, h: number, palette: number[], maxPx: number): Editor {
  let g = blank(w, h);
  let color = palette[0] ?? 1;
  let tool: 'brush' | 'fill' = 'brush';
  let enabled = true;
  const el = document.createElement('div');
  el.className = 'editor';
  const size = Math.max(14, Math.min(48, Math.floor(maxPx / Math.max(w, h))));
  const board = document.createElement('div');
  board.className = 'edit-grid';
  board.style.gridTemplateColumns = `repeat(${w}, ${size}px)`;
  const cells: HTMLElement[][] = [];
  for (let y = 0; y < h; y++) {
    cells.push([]);
    for (let x = 0; x < w; x++) {
      const c = document.createElement('i');
      c.className = 'c0';
      c.style.width = c.style.height = `${size}px`;
      c.dataset.x = String(x);
      c.dataset.y = String(y);
      board.appendChild(c);
      cells[y].push(c);
    }
  }
  const paint = () => {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) cells[y][x].className = `c${g[y][x]}`;
  };

  let dragging = false;
  let dragColor = 0;
  const at = (e: PointerEvent): [number, number] | null => {
    const t = document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null;
    if (!t || !t.dataset.x || !board.contains(t)) return null;
    return [Number(t.dataset.x), Number(t.dataset.y)];
  };
  const apply = (x: number, y: number) => {
    if (g[y][x] === dragColor) return;
    g[y][x] = dragColor;
    cells[y][x].className = `c${dragColor}`;
    cells[y][x].classList.remove('wrong');
  };
  board.addEventListener('pointerdown', (e) => {
    if (!enabled) return;
    const p = at(e);
    if (!p) return;
    e.preventDefault();
    const [x, y] = p;
    if (tool === 'fill') {
      flood(g, x, y, color);
      paint();
      sfx.paint();
      return;
    }
    // tapping a cell that already has this color clears it
    dragColor = g[y][x] === color ? 0 : color;
    dragging = true;
    board.setPointerCapture(e.pointerId);
    apply(x, y);
    sfx.click();
  });
  board.addEventListener('pointermove', (e) => {
    if (!dragging) return;
    const p = at(e);
    if (p) apply(p[0], p[1]);
  });
  const stop = () => (dragging = false);
  board.addEventListener('pointerup', stop);
  board.addEventListener('pointercancel', stop);

  const pal = document.createElement('div');
  pal.className = 'palette';
  const swatches: HTMLButtonElement[] = [];
  for (const c of [0, ...palette]) {
    const b = document.createElement('button');
    b.className = `swatch c${c}`;
    b.setAttribute('aria-label', c === 0 ? 'Eraser' : `Color ${c}`);
    if (c === 0) b.textContent = '⌫';
    b.addEventListener('click', () => {
      color = c;
      swatches.forEach((s) => s.classList.toggle('on', s === b));
      sfx.click();
    });
    if (c === color) b.classList.add('on');
    swatches.push(b);
    pal.appendChild(b);
  }
  const fillBtn = document.createElement('button');
  fillBtn.className = 'tool';
  fillBtn.textContent = '🪣';
  fillBtn.title = 'Fill tool';
  fillBtn.setAttribute('aria-label', 'Fill tool');
  fillBtn.addEventListener('click', () => {
    tool = tool === 'fill' ? 'brush' : 'fill';
    fillBtn.classList.toggle('on', tool === 'fill');
  });
  pal.appendChild(fillBtn);

  el.append(board, pal);
  return {
    el,
    get: () => clone(g),
    set(ng) {
      g = clone(ng);
      paint();
    },
    mark(wrong) {
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) cells[y][x].classList.toggle('wrong', !!wrong && wrong[y][x]);
    },
    setEnabled(on) {
      enabled = on;
      el.classList.toggle('disabled', !on);
    },
  };
}

function flood(g: Grid, x: number, y: number, c: number) {
  const from = g[y][x];
  if (from === c) return;
  const st: [number, number][] = [[x, y]];
  while (st.length) {
    const [cx, cy] = st.pop()!;
    if (cy < 0 || cx < 0 || cy >= g.length || cx >= g[0].length || g[cy][cx] !== from) continue;
    g[cy][cx] = c;
    st.push([cx + 1, cy], [cx - 1, cy], [cx, cy + 1], [cx, cy - 1]);
  }
}

export function diff(a: Grid, b: Grid): { wrong: boolean[][]; count: number } {
  let count = 0;
  const wrong = a.map((r, y) => r.map((v, x) => {
    const bad = v !== b[y][x];
    if (bad) count++;
    return bad;
  }));
  return { wrong, count };
}
