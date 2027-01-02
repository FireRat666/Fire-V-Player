// Shared type definitions for YouTube BotGuard PO-token minting (public/yt-potoken.js),
// used by both yt-potoken.js and yt-resolve.js. Purely type-level: emits nothing.

export interface PoTokenFetchResponse {
  ok: boolean;
  status: number;
  json(): Promise<unknown>;
}

export type PoTokenFetchFn = (url: string, init?: RequestInit) => Promise<PoTokenFetchResponse>;

export interface PoTokenBotGuardVm {
  a?: (
    program: string,
    callback: (asyncSnapshot: unknown) => void,
    flag: boolean,
    unused: undefined,
    noop: () => void,
    extra: [unknown[], unknown[]]
  ) => unknown;
}

export type PoTokenGlobalObject = object;

export interface PoTokenEnv {
  fetch: PoTokenFetchFn;
  loadScript: (url: string) => Promise<void>;
  global: PoTokenGlobalObject;
  now?: () => number;
  clientVersion: string;
}

export interface PoTokenMinterClient {
  token(videoId: string, visitor: string, deadline: number): Promise<string>;
}

export interface FvpPoTokensApi {
  create(env: PoTokenEnv): PoTokenMinterClient;
  b64ToBytes(s: string): Uint8Array;
  bytesToB64url(u: Uint8Array): string;
}
