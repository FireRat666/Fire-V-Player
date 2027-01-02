// QR matrix construction (finders, timing, alignment, format bits, zigzag placement),
// mask patterns, and penalty scoring for public/qr.js.

import type { QrLevel } from './encode';

type MaskFn = (x: number, y: number) => boolean;

export const MASKS: MaskFn[] = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => (x * y) % 2 + (x * y) % 3 === 0,
  (x, y) => ((x * y) % 2 + (x * y) % 3) % 2 === 0,
  (x, y) => ((x + y) % 2 + (x * y) % 3) % 2 === 0
];

// Builds the squares for one version, level and mask.
export const build = (version: number, level: QrLevel, codewords: number[], mask: number): boolean[][] => {
  const size = version * 4 + 17;
  const dark: boolean[][] = [];
  const fixed: boolean[][] = [];
  for (let y = 0; y < size; y++) {
    dark.push(new Array<boolean>(size).fill(false));
    fixed.push(new Array<boolean>(size).fill(false));
  }
  const set = (x: number, y: number, on: boolean): void => { dark[y][x] = on; fixed[y][x] = true; };

  for (let i = 0; i < size; i++) { set(6, i, i % 2 === 0); set(i, 6, i % 2 === 0); } // timing
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) { // finders and their borders
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const x = cx + dx;
        const y = cy + dy;
        if (x < 0 || y < 0 || x >= size || y >= size) continue;
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(x, y, d !== 2 && d !== 4);
      }
    }
  }
  if (version > 1) { // one alignment pattern
    const c = size - 7;
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }

  // Format information: level and mask, with its own error correction, in two copies.
  const info = (level.bits << 3) | mask;
  let rem = info;
  for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
  const format = ((info << 10) | rem) ^ 0x5412;
  const bit = (i: number): boolean => ((format >>> i) & 1) === 1;
  for (let i = 0; i <= 5; i++) set(8, i, bit(i));
  set(8, 7, bit(6));
  set(8, 8, bit(7));
  set(7, 8, bit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
  for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
  for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
  set(8, size - 8, true);

  // The data, in the zigzag order, masked.
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = upward ? size - 1 - vert : vert;
        if (fixed[y][x]) continue;
        let on = false;
        if (i < codewords.length * 8) { on = ((codewords[i >>> 3] >>> (7 - (i & 7))) & 1) === 1; i++; }
        dark[y][x] = on !== MASKS[mask](x, y);
      }
    }
  }
  return dark;
};

// How hard a pattern is to scan (the spec's penalty rules); the lowest wins.
export const penalty = (dark: boolean[][]): number => {
  const size = dark.length;
  let score = 0;
  let count = 0;
  const lines: boolean[][] = [];
  for (let k = 0; k < size; k++) { lines.push(dark[k]); lines.push(dark.map(r => r[k])); }
  for (const line of lines) {
    let run = 1;
    for (let k = 1; k <= size; k++) {
      if (k < size && line[k] === line[k - 1]) { run++; continue; }
      if (run >= 5) score += run - 2;
      run = 1;
    }
    const s = line.map(v => (v ? '1' : '0')).join('');
    for (let k = s.indexOf('1011101'); k !== -1; k = s.indexOf('1011101', k + 1)) {
      if (s.slice(Math.max(0, k - 4), k) === '0000' || s.slice(k + 7, k + 11) === '0000') score += 40;
    }
  }
  for (let y = 0; y + 1 < size; y++) {
    for (let x = 0; x + 1 < size; x++) {
      const v = dark[y][x];
      if (v === dark[y][x + 1] && v === dark[y + 1][x] && v === dark[y + 1][x + 1]) score += 3;
    }
  }
  for (const r of dark) for (const v of r) if (v) count++;
  score += Math.floor(Math.abs(count * 20 - size * size * 10) / (size * size)) * 10;
  return score;
};
