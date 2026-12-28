// Generated from src/qr/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['qr'] = '__FVP_BUILD__';

var FireQR = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/qr/index.ts
  var index_exports = {};
  __export(index_exports, {
    FireQR: () => FireQR
  });

  // src/qr/encode.ts
  var CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ $%*+-./:";
  var LEVELS = [
    { name: "M", bits: 0, sizes: [[16, 10], [28, 16], [44, 26]] },
    { name: "L", bits: 1, sizes: [[19, 7], [34, 10], [55, 15]] }
  ];
  var gfMul = (x, y) => {
    let z = 0;
    for (let i = 7; i >= 0; i--) {
      z = z << 1 ^ (z >>> 7) * 285;
      z ^= (y >>> i & 1) * x;
    }
    return z;
  };
  var errorCodewords = (data, degree) => {
    const divisor = new Array(degree).fill(0);
    divisor[degree - 1] = 1;
    let root = 1;
    for (let i = 0; i < degree; i++) {
      for (let j = 0; j < degree; j++) {
        divisor[j] = gfMul(divisor[j], root);
        if (j + 1 < degree) divisor[j] ^= divisor[j + 1];
      }
      root = gfMul(root, 2);
    }
    const result = new Array(degree).fill(0);
    for (const b of data) {
      const factor = b ^ result.shift();
      result.push(0);
      for (let i = 0; i < degree; i++) result[i] ^= gfMul(divisor[i], factor);
    }
    return result;
  };
  var dataCodewords = (text, count) => {
    const bits = [];
    const put = (val, len) => {
      for (let i = len - 1; i >= 0; i--) bits.push(val >>> i & 1);
    };
    put(2, 4);
    put(text.length, 9);
    for (let i = 0; i + 1 < text.length; i += 2) put(CHARS.indexOf(text[i]) * 45 + CHARS.indexOf(text[i + 1]), 11);
    if (text.length % 2) put(CHARS.indexOf(text[text.length - 1]), 6);
    const capacity = count * 8;
    put(0, Math.min(4, capacity - bits.length));
    while (bits.length % 8) bits.push(0);
    const bytes = [];
    for (let i = 0; i < bits.length; i += 8) bytes.push(parseInt(bits.slice(i, i + 8).join(""), 2));
    for (let pad = 236; bytes.length < count; pad ^= 236 ^ 17) bytes.push(pad);
    return bytes;
  };

  // src/qr/matrix.ts
  var MASKS = [
    (x, y) => (x + y) % 2 === 0,
    (x, y) => y % 2 === 0,
    (x, y) => x % 3 === 0,
    (x, y) => (x + y) % 3 === 0,
    (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
    (x, y) => x * y % 2 + x * y % 3 === 0,
    (x, y) => (x * y % 2 + x * y % 3) % 2 === 0,
    (x, y) => ((x + y) % 2 + x * y % 3) % 2 === 0
  ];
  var build = (version, level, codewords, mask) => {
    const size = version * 4 + 17;
    const dark = [];
    const fixed = [];
    for (let y = 0; y < size; y++) {
      dark.push(new Array(size).fill(false));
      fixed.push(new Array(size).fill(false));
    }
    const set = (x, y, on) => {
      dark[y][x] = on;
      fixed[y][x] = true;
    };
    for (let i2 = 0; i2 < size; i2++) {
      set(6, i2, i2 % 2 === 0);
      set(i2, 6, i2 % 2 === 0);
    }
    for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) {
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
    if (version > 1) {
      const c = size - 7;
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
      }
    }
    const info = level.bits << 3 | mask;
    let rem = info;
    for (let i2 = 0; i2 < 10; i2++) rem = rem << 1 ^ (rem >>> 9) * 1335;
    const format = (info << 10 | rem) ^ 21522;
    const bit = (i2) => (format >>> i2 & 1) === 1;
    for (let i2 = 0; i2 <= 5; i2++) set(8, i2, bit(i2));
    set(8, 7, bit(6));
    set(8, 8, bit(7));
    set(7, 8, bit(8));
    for (let i2 = 9; i2 < 15; i2++) set(14 - i2, 8, bit(i2));
    for (let i2 = 0; i2 < 8; i2++) set(size - 1 - i2, 8, bit(i2));
    for (let i2 = 8; i2 < 15; i2++) set(8, size - 15 + i2, bit(i2));
    set(8, size - 8, true);
    let i = 0;
    for (let right = size - 1; right >= 1; right -= 2) {
      if (right === 6) right = 5;
      const upward = (right + 1 & 2) === 0;
      for (let vert = 0; vert < size; vert++) {
        for (let j = 0; j < 2; j++) {
          const x = right - j;
          const y = upward ? size - 1 - vert : vert;
          if (fixed[y][x]) continue;
          let on = false;
          if (i < codewords.length * 8) {
            on = (codewords[i >>> 3] >>> 7 - (i & 7) & 1) === 1;
            i++;
          }
          dark[y][x] = on !== MASKS[mask](x, y);
        }
      }
    }
    return dark;
  };
  var penalty = (dark) => {
    const size = dark.length;
    let score = 0;
    let count = 0;
    const lines = [];
    for (let k = 0; k < size; k++) {
      lines.push(dark[k]);
      lines.push(dark.map((r) => r[k]));
    }
    for (const line of lines) {
      let run = 1;
      for (let k = 1; k <= size; k++) {
        if (k < size && line[k] === line[k - 1]) {
          run++;
          continue;
        }
        if (run >= 5) score += run - 2;
        run = 1;
      }
      const s = line.map((v) => v ? "1" : "0").join("");
      for (let k = s.indexOf("1011101"); k !== -1; k = s.indexOf("1011101", k + 1)) {
        if (s.slice(Math.max(0, k - 4), k) === "0000" || s.slice(k + 7, k + 11) === "0000") score += 40;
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

  // src/qr/index.ts
  var make = (text) => {
    const s = String(text || "");
    if (!s || [...s].some((c) => CHARS.indexOf(c) === -1)) return null;
    const needBits = 13 + Math.floor(s.length / 2) * 11 + s.length % 2 * 6;
    for (let v = 1; v <= 3; v++) {
      for (const level of LEVELS) {
        const [dataCount, ecCount] = level.sizes[v - 1];
        if (needBits > dataCount * 8) continue;
        const data = dataCodewords(s, dataCount);
        const codewords = data.concat(errorCodewords(data, ecCount));
        let best = null;
        let bestScore = Infinity;
        for (let mask = 0; mask < 8; mask++) {
          const dark = build(v, level, codewords, mask);
          const score = penalty(dark);
          if (score < bestScore) {
            best = dark;
            bestScore = score;
          }
        }
        return best.map((r) => r.map((on) => on ? "1" : "0").join(""));
      }
    }
    return null;
  };
  var FireQR = { make };
  return __toCommonJS(index_exports);
})().FireQR;
if (typeof module !== 'undefined' && module.exports) module.exports = FireQR;
