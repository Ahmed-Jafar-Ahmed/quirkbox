// Generates the app icons (PNG + SVG) with no dependencies: a 3×3 tile logo.
import { mkdirSync, writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

const BG = [14, 17, 22];
const TILE = [31, 37, 48];
const ACCENT = [62, 230, 193];
const GOLD = [255, 210, 63];
const colorAt = (i) => (i === 0 || i === 4 || i === 8 ? ACCENT : i === 2 ? GOLD : TILE);

function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}

function png(size) {
  const raw = Buffer.alloc((size * 3 + 1) * size);
  const margin = size * 0.2, gap = size * 0.04;
  const tile = (size - margin * 2 - gap * 2) / 3;
  const r = tile * 0.24;
  for (let y = 0; y < size; y++) {
    raw[y * (size * 3 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let col = BG;
      const gx = x - margin, gy = y - margin;
      const tx = Math.floor(gx / (tile + gap)), ty = Math.floor(gy / (tile + gap));
      if (tx >= 0 && ty >= 0 && tx < 3 && ty < 3) {
        const lx = gx - tx * (tile + gap), ly = gy - ty * (tile + gap);
        if (lx < tile && ly < tile) {
          const dx = Math.max(r - lx, 0, lx - (tile - r)), dy = Math.max(r - ly, 0, ly - (tile - r));
          if (dx * dx + dy * dy <= r * r) col = colorAt(ty * 3 + tx);
        }
      }
      const o = y * (size * 3 + 1) + 1 + x * 3;
      raw[o] = col[0];
      raw[o + 1] = col[1];
      raw[o + 2] = col[2];
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // RGB
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
let rects = '';
for (let i = 0; i < 9; i++) {
  const x = 20 + (i % 3) * 21.33, y = 20 + Math.floor(i / 3) * 21.33;
  rects += `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="17.3" height="17.3" rx="4.2" fill="${hex(colorAt(i))}"/>`;
}
const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><rect width="100" height="100" rx="22" fill="${hex(BG)}"/>${rects}</svg>`;

mkdirSync('public/icons', { recursive: true });
writeFileSync('public/icons/icon-192.png', png(192));
writeFileSync('public/icons/icon-512.png', png(512));
writeFileSync('public/icons/apple-touch-icon.png', png(180));
writeFileSync('public/icons/icon.svg', svg);
console.log('icons written');
