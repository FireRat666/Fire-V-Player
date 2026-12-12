/**
 * @fileoverview YouTube's proof-of-origin (PO) token, made in the hidden lookup page (yt-resolve.js)
 * by running YouTube's own BotGuard there. It's a last try for a video whose lookup YouTube
 * answered with its bot check ("Sign in to confirm you're not a bot"): yt-resolve.js loads this
 * only then. It's only a try: whether YouTube honours a token for this page's client is unproven,
 * and the PO Token Guide (https://github.com/yt-dlp/yt-dlp/wiki/PO-Token-Guide) says a token
 * doesn't get past IP-based sign-in checks on its own.
 *
 * The steps follow LuanRT's BgUtils (MIT, https://github.com/LuanRT/BgUtils), written out here:
 *   1. a BotGuard challenge from YouTube (/youtubei/v1/att/get);
 *   2. its interpreter (YouTube's script, on www.google.com/js/th/, named by the challenge) runs
 *      the challenge's program, giving a BotGuard response and a minter factory;
 *   3. YouTube trades that response for an integrity token (/api/jnn/v1/GenerateIT), good for
 *      hours;
 *   4. the minter turns a video id into that video's token.
 * The minter is kept per visitor id until its integrity token is near its end, and each video's
 * token with it.
 *
 * In a browser it's window.FvpPoTokens; in Node (tests) it's module.exports.
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.FvpPoTokens = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var REQUEST_KEY = 'O43z0dpjhgX20SCx4KAo';
  // YouTube's public web API key, as its own pages send it to GenerateIT.
  var API_KEY = 'AIzaSyDyT5W0Jh49F30Pqqtyfdf7pDLFKLJoAnw';
  var GENERATE_IT = 'https://www.youtube.com/api/jnn/v1/GenerateIT';
  // Only YouTube's BotGuard scripts are run: an interpreter address anywhere else is refused.
  var INTERPRETER = /^https:\/\/www\.google\.com\/js\/th\/[A-Za-z0-9_-]+\.js$/;
  // A minter is used until this long before its integrity token's end.
  var REFRESH_MARGIN_MS = 10 * 60 * 1000;
  var DEFAULT_TTL_S = 6 * 60 * 60;
  var MAX_VISITORS = 4, MAX_TOKENS = 50;

  function b64ToBytes(s) {
    s = String(s).replace(/-/g, '+').replace(/_/g, '/').replace(/\./g, '=');
    while (s.length % 4) s += '=';
    var bin = atob(s), out = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  function bytesToB64url(u) {
    var bin = '';
    for (var i = 0; i < u.length; i += 0x8000) bin += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000));
    return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_');
  }

  /**
   * @param {Object} env
   * @param {Function} env.fetch - fetch, as the page has it.
   * @param {function(string): Promise} env.loadScript - Runs a script from an address.
   * @param {Object} env.global - Where the interpreter puts its VM (window).
   * @param {function(): number} [env.now] - Date.now.
   * @param {string} env.clientVersion - The WEB client version to ask for the challenge with.
   */
  function create(env) {
    var now = env.now || Date.now;
    var minters = {}; // visitor -> { until, minter: Promise }
    var tokens = {};  // visitor + ' ' + videoId -> { until, token }

    // Settles with p, or rejects at deadline. Whatever p was doing still finishes, unused.
    function by(deadline, p) {
      var ms = deadline - now();
      if (!(ms > 0)) { Promise.resolve(p).catch(function () {}); return Promise.reject(new Error('No time left for a PO token.')); }
      var timer;
      return Promise.race([p, new Promise(function (_, reject) {
        timer = setTimeout(function () { reject(new Error('The PO token took too long.')); }, ms);
      })]).finally(function () { clearTimeout(timer); });
    }

    // A fetch stopped at the deadline (asking and reading alike).
    function fetchJson(url, init, deadline) {
      var controller = typeof AbortController === 'function' ? new AbortController() : null;
      var timer = controller && setTimeout(function () { controller.abort(); }, Math.max(0, deadline - now()));
      return env.fetch(url, Object.assign({ credentials: 'omit', signal: controller && controller.signal }, init))
        .then(function (r) {
          if (!r.ok) throw new Error(url.replace(/\?.*/, '') + ' answered ' + r.status + '.');
          return r.json();
        })
        .finally(function () { if (timer) clearTimeout(timer); });
    }

    function challenge(visitor, deadline) {
      return fetchJson('/youtubei/v1/att/get?prettyPrint=false', {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-youtube-client-name': '1', 'x-youtube-client-version': env.clientVersion, 'x-goog-visitor-id': visitor },
        body: JSON.stringify({ context: { client: { clientName: 'WEB', clientVersion: env.clientVersion, hl: 'en', gl: 'US', visitorData: visitor } }, engagementType: 'ENGAGEMENT_TYPE_UNBOUND' })
      }, deadline).then(function (json) {
        var c = (json && json.bgChallenge) || {};
        var url = String(((c.interpreterUrl || {}).privateDoNotAccessOrElseTrustedResourceUrlWrappedValue) || '');
        if (url.indexOf('//') === 0) url = 'https:' + url;
        if (!INTERPRETER.test(url)) throw new Error('No usable BotGuard challenge.');
        if (!/^[A-Za-z_$][\w$]*$/.test(String(c.globalName || '')) || !c.program) throw new Error('No usable BotGuard challenge.');
        return { url: url, program: c.program, globalName: c.globalName };
      });
    }

    // Runs the challenge: its BotGuard response and the minter factory.
    function runBotGuard(c, deadline) {
      return env.loadScript(c.url).then(function () {
        // Loaded after the try gave up (by() has already answered): the VM isn't started for nothing.
        if (!(deadline - now() > 0)) throw new Error('No time left for a PO token.');
        var vm = env.global[c.globalName];
        if (!vm || typeof vm.a !== 'function') throw new Error("BotGuard didn't start.");
        return new Promise(function (resolve, reject) {
          var done = false;
          // The VM hands its functions over a moment after a() returns, not during it.
          vm.a(c.program, function (asyncSnapshot) {
            if (done) return;
            done = true;
            if (typeof asyncSnapshot !== 'function') { reject(new Error("BotGuard didn't start.")); return; }
            var out = [];
            try {
              asyncSnapshot(function (response) {
                if (typeof out[0] !== 'function' || !response) reject(new Error('BotGuard gave no minter.'));
                else resolve({ response: response, getMinter: out[0] });
              }, [undefined, undefined, out, undefined]);
            } catch (e) { reject(e); }
          }, true, undefined, function () {}, [[], []]);
        });
      });
    }

    function newMinter(visitor, deadline) {
      return challenge(visitor, deadline).then(function (c) {
        return by(deadline, runBotGuard(c, deadline));
      }).then(function (bg) {
        return fetchJson(GENERATE_IT, {
          method: 'POST',
          headers: { 'content-type': 'application/json+protobuf', 'x-goog-api-key': API_KEY, 'x-user-agent': 'grpc-web-javascript/0.1' },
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
    function minterFor(visitor, deadline) {
      var kept = minters[visitor];
      if (kept && kept.until > now()) return kept.minter;
      var entry = { until: Infinity };
      // Stopped at the deadline too, so one that hangs isn't kept for the next try.
      entry.minter = by(deadline, newMinter(visitor, deadline)).then(function (m) {
        entry.until = m.until;
        return m;
      }, function (e) {
        if (minters[visitor] === entry) delete minters[visitor];
        throw e;
      });
      minters[visitor] = entry;
      var keys = Object.keys(minters);
      while (keys.length > MAX_VISITORS) delete minters[keys.shift()];
      return entry.minter;
    }

    /**
     * The PO token for a video, for this visitor id, by the deadline (a Date.now() time).
     * @returns {Promise<string>}
     */
    function token(videoId, visitor, deadline) {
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
          while (keys.length > MAX_TOKENS) delete tokens[keys.shift()];
          return t;
        });
      }));
    }

    return { token: token };
  }

  return { create: create, b64ToBytes: b64ToBytes, bytesToB64url: bytesToB64url };
});
