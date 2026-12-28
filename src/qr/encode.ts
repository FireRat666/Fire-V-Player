// Alphanumeric encoding, Galois field arithmetic, and Reed-Solomon error correction
// for public/qr.js (QR versions 1 to 3, levels M and L).

export interface QrLevel {
  name: 'M' | 'L';
  bits: number;
  sizes: Array<[number, number]>;
}

export const CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:';

// [data codewords, error correction codewords] for versions 1-3 (one block each).
export const LEVELS: QrLevel[] = [
  { name: 'M', bits: 0, sizes: [[16, 10], [28, 16], [44, 26]] },
  { name: 'L', bits: 1, sizes: [[19, 7], [34, 10], [55, 15]] }
];

export const gfMul = (x: number, y: number): number => {
  let z = 0;
  for (let i = 7; i >= 0; i--) {
    z = (z << 1) ^ ((z >>> 7) * 0x11d);
    z ^= ((y >>> i) & 1) * x;
  }
  return z;
};

export const errorCodewords = (data: number[], degree: number): number[] => {
  const divisor: number[] = new Array(degree).fill(0);
  divisor[degree - 1] = 1;
  let root = 1;
  for (let i = 0; i < degree; i++) {
    for (let j = 0; j < degree; j++) {
      divisor[j] = gfMul(divisor[j], root);
      if (j + 1 < degree) divisor[j] ^= divisor[j + 1];
    }
    root = gfMul(root, 2);
  }
  const result: number[] = new Array(degree).fill(0);
  for (const b of data) {
    const factor = b ^ (result.shift() as number);
    result.push(0);
    for (let i = 0; i < degree; i++) result[i] ^= gfMul(divisor[i], factor);
  }
  return result;
};

// The text as data codewords, padded to the version's size.
export const dataCodewords = (text: string, count: number): number[] => {
  const bits: number[] = [];
  const put = (val: number, len: number): void => {
    for (let i = len - 1; i >= 0; i--) bits.push((val >>> i) & 1);
  };
  put(2, 4); // alphanumeric mode
  put(text.length, 9);
  for (let i = 0; i + 1 < text.length; i += 2) put(CHARS.indexOf(text[i]) * 45 + CHARS.indexOf(text[i + 1]), 11);
  if (text.length % 2) put(CHARS.indexOf(text[text.length - 1]), 6);
  const capacity = count * 8;
  put(0, Math.min(4, capacity - bits.length));
  while (bits.length % 8) bits.push(0);
  const bytes: number[] = [];
  for (let i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(''), 2));
  for (let pad = 0xec; bytes.length < count; pad ^= 0xec ^ 0x11) bytes.push(pad);
  return bytes;
};
