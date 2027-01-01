// Pure 3D math, vector/quaternion conversion, time formatting, and media-source name helpers.

import { PLAIN_SYMBOLS } from './constants';
import type { BSVector3, QuatInput, QuatTuple, Vec3Input, Vec3Tuple } from './external';
import type { Pose, TimerHandle } from './types';

export function vec3(str: string | number | null | undefined, def: Vec3Tuple): Vec3Tuple;
export function vec3(str: string | number | null | undefined, def: null): Vec3Tuple | null;
export function vec3(str: string | number | null | undefined, def: Vec3Tuple | null): Vec3Tuple | null {
  const p = String(str || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (p.length === 1 && !isNaN(p[0])) return [p[0], p[0], p[0]];
  return (p.length >= 3 && !p.slice(0, 3).some(isNaN)) ? (p.slice(0, 3) as Vec3Tuple) : def;
}

// Script-tag values use A-Frame's axes, where Z is mirrored from Unity's (see Core.toUnityPos).
export function toUnityPos([x, y, z]: Vec3Tuple): BSVector3 {
  return new BS.Vector3(x, y, -z);
}

export function toUnityEuler([x, y, z]: Vec3Tuple): BSVector3 {
  return new BS.Vector3(-x, -y, z);
}

export function v3(p: Vec3Input): Vec3Tuple {
  return Array.isArray(p) ? (p.slice() as Vec3Tuple) : [p.x, p.y, p.z];
}

export function q4(q: QuatInput): QuatTuple {
  return Array.isArray(q) ? (q.slice() as QuatTuple) : [q.x, q.y, q.z, q.w];
}

export function qInv(q: QuatTuple): QuatTuple {
  return [-q[0], -q[1], -q[2], q[3]];
}

// Rotations in Unity's convention: Euler degrees applied Z, then X, then Y.
export function qMul(a: QuatTuple, b: QuatTuple): QuatTuple {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
  ];
}

export function qEuler(e: Vec3Input): QuatTuple {
  const D = Math.PI / 360;
  const ax = (i: 0 | 1 | 2, deg: number): QuatTuple => {
    const q: QuatTuple = [0, 0, 0, Math.cos(deg * D)];
    q[i] = Math.sin(deg * D);
    return q;
  };
  const v: Vec3Tuple = Array.isArray(e) ? e : [e.x, e.y, e.z];
  return qMul(qMul(ax(1, v[1]), ax(0, v[0])), ax(2, v[2]));
}

export function qRotate(q: QuatTuple, v: Vec3Tuple): Vec3Tuple {
  const p = qMul(qMul(q, [v[0], v[1], v[2], 0]), [-q[0], -q[1], -q[2], q[3]]);
  return [p[0], p[1], p[2]];
}

// A quaternion as Unity's Euler angles (Z, then X, then Y), in degrees.
export function qToEuler(q: QuatTuple): BSVector3 {
  const [x, y, z, w] = q;
  const R = 180 / Math.PI;
  const sx = Math.max(-1, Math.min(1, 2 * (w * x - y * z)));
  // Tipped straight up or down, the turns about Y and Z are about the same axis: all of it goes
  // to Y (the formula below would lose it), so the same rotation comes back.
  if (Math.abs(sx) > 1 - 1e-9) return new BS.Vector3(Math.sign(sx) * 90, 2 * Math.atan2(y, w) * R, 0);
  return new BS.Vector3(
    Math.asin(sx) * R,
    Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y)) * R,
    Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)) * R
  );
}

// A position and rotation as arrays: [x, y, z] and a quaternion [x, y, z, w].
export function poseOf(pos: Vec3Input, euler: Vec3Input): Pose {
  const toVec = (p: Vec3Input): Vec3Tuple => (Array.isArray(p) ? (p.slice() as Vec3Tuple) : [p.x, p.y, p.z]);
  return { pos: toVec(pos), q: qEuler(euler) };
}

export function timeCode(seconds: number | null | undefined): string {
  const secs = Math.max(0, Math.floor(seconds || 0));
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  const pad = (n: number): string => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

// "95", "1:35" or "1:02:03" -> seconds, or null.
export function parseTime(str: string | number | null | undefined): number | null {
  const t = String(str || '').trim();
  if (!t) return null;
  if (/^\d+(\.\d+)?$/.test(t)) return Number(t);
  if (!/^\d+(:\d{1,2}){1,2}$/.test(t)) return null;
  return t.split(':').map(Number).reduce((acc, n) => acc * 60 + n, 0);
}

// Waits for a Unity call, but gives up after `ms` so a missing reply can't hang the build.
export function withTimeout<T>(promise: Promise<T>, ms: number, what: string): Promise<T> {
  let timer: TimerHandle | undefined;
  return Promise.race([
    promise,
    new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(new Error(`${what} timed out after ${ms / 1000}s`)), ms);
    })
  ]).finally(() => clearTimeout(timer));
}

// The UI font on a Quest has fewer symbols than on PC, and draws an empty box for one it
// lacks. These are the ones seen missing there, with a symbol or letter it has. PC shows the
// same, so the panel looks alike everywhere and what's tested on one holds on the other.
export function plainSymbols(text: string): string {
  return text.replace(/[\u275A\u2715\u265B\u2630\u25D4\u261A]/g, ch => PLAIN_SYMBOLS[ch]);
}

// Where a video is from, for the line under its title.
export function sourceName(link: string | null | undefined): string {
  const m = window.MediaSources ? MediaSources.detect(link || '') : null;
  if (!m) return '';
  if (m.drive) return 'Google Drive';
  if (/dropbox/i.test(String(link))) return 'Dropbox';
  if (/archive\.org/i.test(String(link))) return 'archive.org';
  if (m.bilibili) return 'Bilibili';
  const names: Record<string, string> = {
    youtube: 'YouTube',
    twitch: 'Twitch',
    twitchclip: 'Twitch clip',
    vimeo: 'Vimeo',
    vdoninja: 'VDO.Ninja',
    sdq: 'Screen share',
    hls: 'Stream',
    mpegts: 'Stream',
    file: 'File',
    radio: 'Radio',
    tubi: 'Tubi',
    bilibili: 'Bilibili',
    peertube: 'PeerTube',
    owncast: 'Owncast',
    streamable: 'Streamable',
    beatsaver: 'BeatSaver',
    soundcloud: 'SoundCloud',
    audiomack: 'Audiomack',
    mixcloud: 'Mixcloud',
    audius: 'Audius',
    hayasaka: 'Hayasaka',
    monochrome: 'Monochrome',
    amhook: 'am-hook',
    fantastic: 'Fantastic',
    image: 'Image'
  };
  return names[m.type] || '';
}
