// Entry point for public/yt-potoken.js: exposes FvpPoTokens on self/this in browsers
// and module.exports in Node (tests).

import { b64ToBytes, bytesToB64url } from './potoken-b64';
import { create } from './potoken-minter';
import type { FvpPoTokensApi } from './potoken-types';

declare var module: { exports?: unknown } | undefined;

interface PoTokenExportRoot {
  FvpPoTokens?: FvpPoTokensApi;
}

function fallbackRoot(this: PoTokenExportRoot | void): PoTokenExportRoot | void {
  return this;
}

var api: FvpPoTokensApi = {
  create: create,
  b64ToBytes: b64ToBytes,
  bytesToB64url: bytesToB64url
};

if (typeof module === 'object' && module && module.exports) {
  module.exports = api;
} else {
  var root: PoTokenExportRoot | void = typeof self !== 'undefined' ? self : fallbackRoot();
  if (root) root.FvpPoTokens = api;
}
