// Entry point for public/qr.js: small alphanumeric QR code maker (versions 1-3, M/L)
// based on the QR spec and Nayuki's QR Code generator (MIT).

import type { FireQRApi } from '../shared';
import { CHARS, LEVELS, dataCodewords, errorCodewords } from './encode';
import { build, penalty } from './matrix';

const make = (text: string): string[] | null => {
  const s = String(text || '');
  if (!s || [...s].some(c => CHARS.indexOf(c) === -1)) return null;
  const needBits = 13 + Math.floor(s.length / 2) * 11 + (s.length % 2) * 6;
  for (let v = 1; v <= 3; v++) {
    for (const level of LEVELS) {
      const [dataCount, ecCount] = level.sizes[v - 1];
      if (needBits > dataCount * 8) continue;
      const data = dataCodewords(s, dataCount);
      const codewords = data.concat(errorCodewords(data, ecCount));
      let best: boolean[][] | null = null;
      let bestScore = Infinity;
      for (let mask = 0; mask < 8; mask++) {
        const dark = build(v, level, codewords, mask);
        const score = penalty(dark);
        if (score < bestScore) { best = dark; bestScore = score; }
      }
      return best!.map(r => r.map(on => (on ? '1' : '0')).join(''));
    }
  }
  return null;
};

export const FireQR: FireQRApi = { make };
