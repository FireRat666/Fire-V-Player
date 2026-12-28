// Entry point for public/yt-potoken.js: exposes the FvpPoTokens API object
// (`{ create, b64ToBytes, bytesToB64url }`), wrapped as UMD by scripts/build.js
// so it exports via module.exports in Node and self/this.FvpPoTokens in browsers.

import { b64ToBytes, bytesToB64url } from './potoken-b64';
import { create } from './potoken-minter';
import type { FvpPoTokensApi } from './potoken-types';

export var FvpPoTokens: FvpPoTokensApi = {
  create: create,
  b64ToBytes: b64ToBytes,
  bytesToB64url: bytesToB64url
};
