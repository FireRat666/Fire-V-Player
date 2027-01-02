// Websafe base64 (with YouTube's dot padding) conversion helpers for public/yt-potoken.js.

export function b64ToBytes(s: string): Uint8Array {
  'use strict';
  var normalized = String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/\./g, '=');
  while (normalized.length % 4) normalized += '=';
  var bin = atob(normalized);
  var out = new Uint8Array(bin.length);
  for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function bytesToB64url(u: Uint8Array): string {
  'use strict';
  var bin = '';
  for (var i = 0; i < u.length; i += 0x8000) {
    var end = Math.min(i + 0x8000, u.length);
    var chunk: number[] = [];
    for (var j = i; j < end; j++) chunk.push(u[j]);
    bin += String.fromCharCode.apply(null, chunk);
  }
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_');
}
