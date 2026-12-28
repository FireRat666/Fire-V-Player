// Coordinate parsing, Unity-to-A-Frame conversion, attribute classification,
// and Unity Euler/quaternion math for public/snippet.js.
// Follows the same rules as unity/Editor/FireVPlayerSnippetPreview.cs.

import type { QuatTuple, Vec3Tuple } from '../shared';

export type TransformKind = 'pos' | 'rot' | 'scale';

/** Parses whitespace/comma delimited numbers into an array. */
export const parse = (str: string | null | undefined): number[] =>
  String(str || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);

/** Formats an array of numbers into a space-separated string. */
export const fmt = (arr: number[]): string =>
  arr.map(n => (Object.is(n, -0) ? 0 : n)).join(' ');

/**
 * Converts Unity coordinates to script-tag / A-Frame convention (mirrors Z axis).
 */
export const convert = (value: string, kind: TransformKind): string => {
  const p = parse(value);
  if (kind === 'scale') {
    if (p.length === 1 && !isNaN(p[0])) return fmt([p[0], p[0], p[0]]);
    return value;
  }
  // One number is all three, as core.js and the Unity preview read it.
  if (p.length === 1 && !isNaN(p[0])) p.push(p[0], p[0]);
  if (p.length < 3 || p.slice(0, 3).some(isNaN)) return value;
  const [x, y, z] = p;
  return kind === 'pos' ? fmt([x, y, -z]) : fmt([-x, -y, z]);
};

export const KIND: Record<string, TransformKind | undefined> = {
  'position': 'pos',
  'button-position': 'pos',
  'box-trigger-position': 'pos',
  'singer-button-position': 'pos',
  'playlist-panel-position': 'pos',
  'playlist-panel-offset': 'pos',
  'audio-position': 'pos',
  'audio-position-left': 'pos',
  'audio-position-right': 'pos',
  'rotation': 'rot',
  'button-rotation': 'rot',
  'box-trigger-rotation': 'rot',
  'singer-button-rotation': 'rot',
  'playlist-panel-rotation': 'rot',
  'scale': 'scale',
  'button-scale': 'scale',
  'box-trigger-scale': 'scale',
  'own-panel-position': 'pos',
  'own-panel-rotation': 'rot'
};

/**
 * The extra button rows' settings (button-2-position, button-3-rotation, ...) as the first
 * row's (button-position, ...), which they're read like; and the panel's places for other
 * buttons (playlist-panel-2-position, singer-panel-rotation, ...) as own-panel-position and
 * own-panel-rotation.
 */
export const baseName = (name: string): string =>
  name
    .replace(/^button-\d+-(position|rotation|scale)$/, 'button-$1')
    .replace(/^(?:playlist-panel-\d+|singer-panel)-(position|rotation)$/, 'own-panel-$1');

// Rotations in Unity's convention (Euler degrees applied Z, then X, then Y), for placing the
// buttons relative to the screen.
const D = Math.PI / 180;

/** Multiplies two quaternions [x, y, z, w]. */
export const qMul = (a: QuatTuple, b: QuatTuple): QuatTuple => [
  a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
  a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
  a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
  a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
];

/** Creates axis-angle quaternion. */
export const qAxis = (axis: 0 | 1 | 2, deg: number): QuatTuple => {
  const q: QuatTuple = [0, 0, 0, Math.cos(deg * D / 2)];
  q[axis] = Math.sin(deg * D / 2);
  return q;
};

/** Converts Euler angles [x, y, z] to quaternion. */
export const qEuler = ([x, y, z]: Vec3Tuple): QuatTuple =>
  qMul(qMul(qAxis(1, y), qAxis(0, x)), qAxis(2, z));

/** Converts quaternion to Euler angles [x, y, z]. */
export const qToEuler = ([x, y, z, w]: QuatTuple): Vec3Tuple => {
  const r = (v: number): number => Math.round(((v / D) % 360 + 360) % 360 * 1000) / 1000;
  // Pitched straight up or down, Y and Z turn about the same axis and only their sum is known:
  // all of it goes to Y (Z 0), read from the rotation's first row, as the formulas below lose it.
  const sx = 2 * (w * x - y * z);
  if (Math.abs(sx) > 0.999999) {
    const m00 = 1 - 2 * (y * y + z * z);
    const m01 = 2 * (x * y - w * z);
    return [r(Math.sign(sx) * Math.PI / 2), r(Math.atan2(Math.sign(sx) * m01, m00)), 0];
  }
  return [
    r(Math.asin(Math.max(-1, Math.min(1, 2 * (w * x - y * z))))),
    r(Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y))),
    r(Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)))
  ];
};

/** Rotates a 3D vector by a quaternion. */
export const qRotate = (q: QuatTuple, v: Vec3Tuple): Vec3Tuple => {
  const p = qMul(qMul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [p[0], p[1], p[2]];
};

/** Parses a 3-element numeric vector from string or falls back to default. */
export function vec(str: string | null | undefined, def: Vec3Tuple): Vec3Tuple;
export function vec(str: string | null | undefined, def: null): Vec3Tuple | null;
export function vec(str: string | null | undefined, def: Vec3Tuple | null): Vec3Tuple | null {
  const p = parse(str);
  if (p.length === 1 && !isNaN(p[0])) return [p[0], p[0], p[0]];
  return p.length >= 3 && !p.slice(0, 3).some(isNaN) ? [p[0], p[1], p[2]] : def;
}

export const round = (v: Vec3Tuple): Vec3Tuple => [
  Math.round(v[0] * 1000) / 1000,
  Math.round(v[1] * 1000) / 1000,
  Math.round(v[2] * 1000) / 1000
];
