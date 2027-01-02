// YouTube BotGuard challenge, interpreter execution, GenerateIT integrity token exchange,
// and per-visitor / per-video PO-token minting and caching for public/yt-potoken.js.

import { b64ToBytes, bytesToB64url } from './potoken-b64';
import type { PoTokenBotGuardVm, PoTokenEnv, PoTokenMinterClient } from './potoken-types';

var REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';
// YouTube's public web API key, as its own pages send it to GenerateIT.
var API_KEY = 'AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw';
var GENERATE_IT = 'https://www.youtube.com/api/jnn/v1/GenerateIT';
// Only YouTube's BotGuard scripts are run: an interpreter address anywhere else is refused.
var INTERPRETER = /^https:\/\/www\.google\.com\/js\/th\/[A-Za-z0-9_-]+\.js$/;
// A minter is used until this long before its integrity token's end.
var REFRESH_MARGIN_MS = 10 * 60 * 1000;
var DEFAULT_TTL_S = 6 * 60 * 60;
var MAX_VISITORS = 4;
var MAX_TOKENS = 50;

interface ChallengePayload {
  bgChallenge?: {
    interpreterUrl?: {
      privateDoNotAccessOrElseTrustedResourceUrlWrappedValue?: string;
    };
    program?: string;
    globalName?: string;
  };
}

interface ParsedChallenge {
  url: string;
  program: string;
  globalName: string;
}

type MintFn = (id: Uint8Array) => Uint8Array | ArrayLike<number> | Promise<Uint8Array | ArrayLike<number>>;
type GetMinterFn = (itBytes: Uint8Array) => MintFn | Promise<MintFn>;

interface BotGuardResult {
  response: unknown;
  getMinter: GetMinterFn;
}

interface MinterRecord {
  minter: MintFn;
  until: number;
}

interface MinterCacheEntry {
  until: number;
  minter?: Promise<MinterRecord>;
}

interface TokenCacheEntry {
  token: string;
  until: number;
}

type AsyncSnapshotFn = (
  done: (response: unknown) => void,
  args: [undefined, undefined, unknown[], undefined]
) => void;

export function create(env: PoTokenEnv): PoTokenMinterClient {
  'use strict';
  var now = env.now || Date.now;
  var minters: Record<string, MinterCacheEntry> = {}; // visitor -> { until, minter: Promise }
  var tokens: Record<string, TokenCacheEntry> = {};  // visitor + ' ' + videoId -> { until, token }

  // Settles with p, or rejects at deadline. Whatever p was doing still finishes, unused.
  function by<T>(deadline: number, p: Promise<T>): Promise<T> {
    var ms = deadline - now();
    if (!(ms > 0)) {
      Promise.resolve(p).catch(function () {});
      return Promise.reject(new Error('No time left for a PO token.'));
    }
    var timer: ReturnType<typeof setTimeout>;
    return Promise.race([
      p,
      new Promise<T>(function (_, reject) {
        timer = setTimeout(function () { reject(new Error('The PO token took too long.')); }, ms);
      })
    ]).finally(function () { clearTimeout(timer); });
  }

  // A fetch stopped at the deadline (asking and reading alike).
  function fetchJson(url: string, init: RequestInit, deadline: number): Promise<unknown> {
    var controller = typeof AbortController === 'function' ? new AbortController() : null;
    var timer = controller ? setTimeout(function () { if (controller) controller.abort(); }, Math.max(0, deadline - now())) : null;
    return env.fetch(url, Object.assign({ credentials: 'omit', signal: controller ? controller.signal : null }, init))
      .then(function (r) {
        if (!r.ok) throw new Error(url.replace(/\?.*/, '') + ' answered ' + r.status + '.');
        return r.json();
      })
      .finally(function () { if (timer) clearTimeout(timer); });
  }

  function challenge(visitor: string, deadline: number): Promise<ParsedChallenge> {
    return fetchJson('/youtubei/v1/att/get?prettyPrint=false', {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-youtube-client-name': '1',
        'x-youtube-client-version': env.clientVersion,
        'x-goog-visitor-id': visitor
      },
      body: JSON.stringify({
        context: { client: { clientName: 'WEB', clientVersion: env.clientVersion, hl: 'en', gl: 'US', visitorData: visitor } },
        engagementType: 'ENGAGEMENT_TYPE_UNBOUND'
      })
    }, deadline).then(function (json) {
      var payload = (json && typeof json === 'object' ? json : {}) as ChallengePayload;
      var c = payload.bgChallenge || {};
      var url = String(((c.interpreterUrl || {}).privateDoNotAccessOrElseTrustedResourceUrlWrappedValue) || '');
      if (url.indexOf('//') === 0) url = 'https:' + url;
      if (!INTERPRETER.test(url)) throw new Error('No usable BotGuard challenge.');
      if (!/^[A-Za-z_$][\w$]*$/.test(String(c.globalName || '')) || !c.program) throw new Error('No usable BotGuard challenge.');
      return { url: url, program: c.program, globalName: c.globalName as string };
    });
  }

  // Runs the challenge: its BotGuard response and the minter factory.
  function runBotGuard(c: ParsedChallenge, deadline: number): Promise<BotGuardResult> {
    return env.loadScript(c.url).then(function () {
      // Loaded after the try gave up (by() has already answered): the VM isn't started for nothing.
      if (!(deadline - now() > 0)) throw new Error('No time left for a PO token.');
      var globalRecord = env.global as Record<string, unknown>;
      var vm = globalRecord[c.globalName] as PoTokenBotGuardVm | null | undefined;
      if (!vm || typeof vm.a !== 'function') throw new Error("BotGuard didn't start.");
      var startVm = vm.a;
      return new Promise<BotGuardResult>(function (resolve, reject) {
        var done = false;
        // The VM hands its functions over a moment after a() returns, not during it.
        startVm.call(vm, c.program, function (asyncSnapshot: unknown) {
          if (done) return;
          done = true;
          if (typeof asyncSnapshot !== 'function') { reject(new Error("BotGuard didn't start.")); return; }
          var out: unknown[] = [];
          try {
            (asyncSnapshot as AsyncSnapshotFn)(function (response: unknown) {
              if (typeof out[0] !== 'function' || !response) reject(new Error('BotGuard gave no minter.'));
              else resolve({ response: response, getMinter: out[0] as GetMinterFn });
            }, [undefined, undefined, out, undefined]);
          } catch (e) { reject(e); }
        }, true, undefined, function () {}, [[], []]);
      });
    });
  }

  function newMinter(visitor: string, deadline: number): Promise<MinterRecord> {
    return challenge(visitor, deadline).then(function (c) {
      return by(deadline, runBotGuard(c, deadline));
    }).then(function (bg) {
      return fetchJson(GENERATE_IT, {
        method: 'POST',
        headers: {
          'content-type': 'application/json+protobuf',
          'x-goog-api-key': API_KEY,
          'x-user-agent': 'grpc-web-javascript/0.1'
        },
        body: JSON.stringify([REQUEST_KEY, bg.response])
      }, deadline).then(function (it) {
        if (!Array.isArray(it) || typeof it[0] !== 'string' || !it[0]) throw new Error('YouTube gave no integrity token.');
        var ttl = Number(it[1]) > 0 ? Number(it[1]) : DEFAULT_TTL_S;
        return Promise.resolve(bg.getMinter(b64ToBytes(it[0]))).then(function (minter) {
          if (typeof minter !== 'function') throw new Error('BotGuard gave no minter.');
          return { minter: minter, until: now() + ttl * 1000 - REFRESH_MARGIN_MS };
        });
      });
    });
  }

  // A promise of { minter, until }: the token it mints is good as long as the minter.
  function minterFor(visitor: string, deadline: number): Promise<MinterRecord> {
    var kept = minters[visitor];
    if (kept && kept.minter && kept.until > now()) return kept.minter;
    var entry: MinterCacheEntry = { until: Infinity };
    // Stopped at the deadline too, so one that hangs isn't kept for the next try.
    var minterPromise = by(deadline, newMinter(visitor, deadline)).then(function (m) {
      entry.until = m.until;
      return m;
    }, function (e) {
      if (minters[visitor] === entry) delete minters[visitor];
      throw e;
    });
    entry.minter = minterPromise;
    minters[visitor] = entry;
    var keys = Object.keys(minters);
    while (keys.length > MAX_VISITORS) {
      var oldest = keys.shift();
      if (oldest !== undefined) delete minters[oldest];
    }
    return minterPromise;
  }

  // The PO token for a video, for this visitor id, by the deadline (a Date.now() time).
  function token(videoId: string, visitor: string, deadline: number): Promise<string> {
    var key = visitor + ' ' + videoId;
    var kept = tokens[key];
    if (kept && kept.until > now()) return Promise.resolve(kept.token);
    return by(deadline, minterFor(visitor, deadline).then(function (m) {
      return Promise.resolve(m.minter(new TextEncoder().encode(videoId))).then(function (bytes) {
        if (!bytes || !bytes.length) throw new Error('BotGuard minted nothing.');
        var t = bytesToB64url(bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes));
        // The minter that made it, even if a newer one has taken its place meanwhile.
        tokens[key] = { token: t, until: m.until };
        var keys = Object.keys(tokens);
        while (keys.length > MAX_TOKENS) {
          var oldest = keys.shift();
          if (oldest !== undefined) delete tokens[oldest];
        }
        return t;
      });
    }));
  }

  return { token: token };
}
