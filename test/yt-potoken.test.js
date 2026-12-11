'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const PoTokens = require('../public/yt-potoken.js');

const INTERPRETER = 'https://www.google.com/js/th/abcDEF123_-.js';

// A YouTube and BotGuard stand-in: records requests, and its VM mints the bytes [1, 2, ...id].
function fakeEnv(opts = {}) {
  const calls = [];
  const env = {
    clock: 1000000,
    calls,
    global: {},
    mints: [],
    clientVersion: '2.20261209.09.00',
    now: () => env.clock,
    loadScript(url) {
      calls.push({ script: url });
      if (opts.scriptLate) env.clock += opts.scriptLate;
      if (opts.scriptFails) return Promise.reject(new Error('no script'));
      env.global.vmName = {
        a(program, cb) {
          env.vmStarted = true;
          assert.equal(program, 'PROGRAM');
          if (opts.vmHangs) return [() => {}];
          setTimeout(() => cb((done, args) => {
            args[2][0] = it => {
              assert.deepEqual([...it], [...Buffer.from('integrity?')]);
              const mint = id => Uint8Array.from([1, 2, ...id]);
              if (!opts.slowMint) return mint;
              // Each mint waits for the test to let it finish (env.mints).
              return id => new Promise(r => env.mints.push(() => r(mint(id))));
            };
            done('BG-RESPONSE');
          }), 1);
          return [() => {}, () => {}];
        }
      };
      return Promise.resolve();
    },
    fetch(url, init) {
      calls.push({ url, init });
      if (url.startsWith('/youtubei/v1/att/get')) {
        return Promise.resolve(json({
          bgChallenge: {
            interpreterUrl: { privateDoNotAccessOrElseTrustedResourceUrlWrappedValue: opts.interpreter || '//www.google.com/js/th/abcDEF123_-.js' },
            program: 'PROGRAM',
            globalName: 'vmName'
          }
        }));
      }
      if (url.endsWith('/api/jnn/v1/GenerateIT')) {
        if (opts.itStatus) return Promise.resolve(json({}, opts.itStatus));
        // "integrity?" as websafe base64 with '.' padding, as YouTube sends it.
        return Promise.resolve(json([Buffer.from('integrity?').toString('base64url') + '..', opts.ttl || 43200, 100, 'fallback']));
      }
      return Promise.reject(new Error('unexpected ' + url));
    }
  };
  return env;
}
function json(body, status = 200) {
  return { ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) };
}
const fetches = env => env.calls.filter(c => c.url);
const tokenFor = id => Buffer.from(Uint8Array.from([1, 2, ...Buffer.from(id)])).toString('base64').replace(/\+/g, '-').replace(/\//g, '_');

test('mints a video-bound token through the challenge, BotGuard and GenerateIT', async () => {
  const env = fakeEnv();
  const pt = PoTokens.create(env);
  const tok = await pt.token('dQw4w9WgXcQ', 'VISITOR', env.clock + 4000);
  assert.equal(tok, tokenFor('dQw4w9WgXcQ'));
  const [att, it] = fetches(env);
  assert.match(att.url, /^\/youtubei\/v1\/att\/get/);
  assert.equal(att.init.credentials, 'omit');
  assert.equal(att.init.headers['x-goog-visitor-id'], 'VISITOR');
  const attBody = JSON.parse(att.init.body);
  assert.equal(attBody.engagementType, 'ENGAGEMENT_TYPE_UNBOUND');
  assert.equal(attBody.context.client.visitorData, 'VISITOR');
  assert.deepEqual(JSON.parse(it.init.body), ['O43z0dpjhgX20SCx4KAo', 'BG-RESPONSE']);
  assert.equal(it.init.headers['content-type'], 'application/json+protobuf');
  assert.deepEqual(env.calls.filter(c => c.script).map(c => c.script), [INTERPRETER]);
});

test('keeps the minter per visitor id and each token', async () => {
  const env = fakeEnv();
  const pt = PoTokens.create(env);
  const dl = () => env.clock + 4000;
  await pt.token('aaaaaaaaaaa', 'V1', dl());
  await pt.token('aaaaaaaaaaa', 'V1', dl());
  assert.equal(fetches(env).length, 2, 'the same token again asks nothing');
  assert.equal(await pt.token('bbbbbbbbbbb', 'V1', dl()), tokenFor('bbbbbbbbbbb'));
  assert.equal(fetches(env).length, 2, 'another video for the same visitor only mints');
  await pt.token('aaaaaaaaaaa', 'V2', dl());
  assert.equal(fetches(env).length, 4, 'another visitor gets its own minter');
});

test('makes a new minter once the integrity token is near its end', async () => {
  const env = fakeEnv({ ttl: 3600 });
  const pt = PoTokens.create(env);
  await pt.token('aaaaaaaaaaa', 'V1', env.clock + 4000);
  env.clock += 51 * 60 * 1000; // past 60 min less the 10 min margin
  await pt.token('aaaaaaaaaaa', 'V1', env.clock + 4000);
  assert.equal(fetches(env).length, 4);
});

test('refuses an interpreter that is not YouTube BotGuard on www.google.com/js/th/', async () => {
  for (const interpreter of ['https://evil.example/js/th/x.js', '//www.google.com/js/other/x.js', 'https://www.google.com/js/th/x.js?y']) {
    const env = fakeEnv({ interpreter });
    await assert.rejects(PoTokens.create(env).token('aaaaaaaaaaa', 'V', env.clock + 4000), /No usable BotGuard challenge/);
    assert.equal(env.calls.filter(c => c.script).length, 0);
  }
});

test('gives up at the deadline when BotGuard hangs, and tries afresh next time', async () => {
  const env = fakeEnv({ vmHangs: true });
  env.now = Date.now;
  const pt = PoTokens.create(env);
  const t0 = Date.now();
  await assert.rejects(pt.token('aaaaaaaaaaa', 'V', Date.now() + 80), /too long/);
  assert.ok(Date.now() - t0 < 1000);
  await new Promise(r => setTimeout(r, 20));
  await assert.rejects(pt.token('aaaaaaaaaaa', 'V', Date.now() + 80), /too long/);
  assert.equal(fetches(env).filter(c => c.url.startsWith('/youtubei')).length, 2, 'a hung minter is not kept');
});

test('a GenerateIT error or a script that will not load fails the token', async () => {
  let env = fakeEnv({ itStatus: 403 });
  await assert.rejects(PoTokens.create(env).token('aaaaaaaaaaa', 'V', env.clock + 4000), /answered 403/);
  env = fakeEnv({ scriptFails: true });
  await assert.rejects(PoTokens.create(env).token('aaaaaaaaaaa', 'V', env.clock + 4000), /no script/);
});

test('no time left fails at once', async () => {
  const env = fakeEnv();
  await assert.rejects(PoTokens.create(env).token('aaaaaaaaaaa', 'V', env.clock - 1), /No time left/);
});

test('base64 helpers read YouTube websafe base64 with dot padding', () => {
  const bytes = Uint8Array.from([251, 255, 0, 62, 63]);
  const s = PoTokens.bytesToB64url(bytes);
  assert.doesNotMatch(s, /[+/]/);
  assert.deepEqual([...PoTokens.b64ToBytes(s)], [...bytes]);
  assert.deepEqual([...PoTokens.b64ToBytes('-_8.')], [251, 255]);
});

test("doesn't start BotGuard's VM when its script loads after the deadline", async () => {
  const env = fakeEnv({ scriptLate: 5000 });
  const pt = PoTokens.create(env);
  await assert.rejects(pt.token('dQw4w9WgXcQ', 'VISITOR', env.clock + 4000));
  await new Promise(r => setTimeout(r, 5));
  assert.equal(env.vmStarted, undefined);
});

test("keeps a token only as long as the minter that made it, even if a newer one replaced it meanwhile", async () => {
  const env = fakeEnv({ ttl: 3600, slowMint: true });
  const pt = PoTokens.create(env);
  const until = async n => { for (let i = 0; i < 1000 && env.mints.length < n; i++) await new Promise(r => setImmediate(r)); };
  const first = pt.token('aaaaaaaaaaa', 'V1', env.clock + 4000);
  await until(1);
  env.clock += 51 * 60 * 1000; // the first minter is past its end
  const second = pt.token('bbbbbbbbbbb', 'V1', env.clock + 4000);
  await until(2);
  assert.equal(fetches(env).length, 4, 'a new minter was made');
  env.mints[0]();
  assert.equal(await first, tokenFor('aaaaaaaaaaa'));
  env.mints[1]();
  await second;
  // The first token came from the old minter, now past its end: it's minted again, not reused.
  const again = pt.token('aaaaaaaaaaa', 'V1', env.clock + 4000);
  await Promise.race([until(3), again]);
  assert.equal(env.mints.length, 3, 'minted again');
  env.mints[2]();
  assert.equal(await again, tokenFor('aaaaaaaaaaa'));
});
