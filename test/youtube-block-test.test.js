'use strict';
// After YouTube's bot check, the lookup page and a second one with a user agent that fits the lookup
// each ask YouTube in three ways and log the answers (yt-resolve.js and youtube-native.js testBlock).
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const ID = 'XaCrQL_8eMY';
const until = async (f, what) => {
  for (let i = 0; i < 400; i++) { if (f()) return; await new Promise(r => setTimeout(r, 5)); }
  assert.fail(`never happened: ${what}`);
};

// yt-resolve.js on a stand-in for YouTube, which answers each client as `answers` says.
function page(answers, send, extra) {
  const listeners = {}, asked = [];
  const window = { addEventListener: (t, f) => { listeners[t] = f; }, O: { sendMessage: (_, json) => send(JSON.parse(json)) } };
  const store = {};
  const sandbox = {
    window, console: { log() {} }, setTimeout, clearTimeout, URL, TextEncoder, TextDecoder, AbortController,
    localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } },
    document: { currentScript: null, cookie: '' }, navigator: { userAgent: 'TEST-AGENT' },
    fetch: async (url, init) => {
      if (url.startsWith('/watch')) return { ok: true, text: async () => '"VISITOR_DATA":"VIS","INNERTUBE_CLIENT_VERSION":"2.20261222.00.00","STS":20444' };
      const body = JSON.parse(init.body);
      asked.push({ body, init });
      const a = answers[body.context.client.clientName];
      if (a instanceof Error) throw a;
      return { ok: true, json: async () => a };
    },
    ...extra
  };
  vm.runInNewContext(read('yt-resolve.js'), sandbox);
  return { asked, post: msg => listeners.bsmessage({ detail: { message: JSON.stringify(msg) } }) };
}

const BOT = { playabilityStatus: { status: 'LOGIN_REQUIRED', reason: 'Sign in to confirm you’re not a bot' } };

test('the page asks in three ways, signed out, and logs each answer', async () => {
  const out = [];
  const p = page({
    VISIONOS: BOT,
    WEB_EMBEDDED_PLAYER: { playabilityStatus: { status: 'OK' }, streamingData: { adaptiveFormats: [{ url: 'u' }, { signatureCipher: 's' }] } },
    WEB: new Error('Failed to fetch')
  }, m => out.push(m));
  p.post({ type: 'test-block', id: ID });
  await until(() => out.some(m => m.type === 'block-tested'), 'block-tested');
  const lines = out.filter(m => m.type === 'log').map(m => m.text).filter(t => t.startsWith('Block test:'));
  assert.equal(lines.length, 4);
  assert.match(lines[0], /signed in to YouTube here: no .*timestamp 20444.*TEST-AGENT/);
  assert.match(lines[1], /the usual lookup: LOGIN_REQUIRED: .*not a bot.*no streams/);
  assert.match(lines[2], /embedded player: OK, 2 streams \(1 with an address, 1 scrambled\), HLS no/);
  assert.match(lines[3], /website: failed \(Failed to fetch\)/);
  assert.ok(p.asked.every(a => a.init.credentials === 'omit'));
  assert.equal(p.asked[0].body.playbackContext, undefined);
  assert.equal(p.asked[1].body.context.thirdParty.embedUrl, 'https://www.youtube.com/');
  assert.equal(p.asked[1].body.playbackContext.contentPlaybackContext.signatureTimestamp, 20444);
});

test('a watch page that never answers is given up on, and the page still asks', async () => {
  const out = [], asked = [];
  const p = page({}, m => out.push(m), {
    setTimeout: (f, ms) => setTimeout(f, ms >= 1000 ? 5 : ms),
    fetch: (url, init) => {
      asked.push(url);
      if (!url.startsWith('/watch')) return Promise.resolve({ ok: true, json: async () => BOT });
      return new Promise((_, reject) => init.signal && init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
    }
  });
  p.post({ type: 'test-block', id: ID });
  await until(() => out.some(m => m.type === 'block-tested'), 'block-tested');
  assert.ok(out.some(m => m.text === 'Block test: no watch page (no answer in 5 s).'));
  assert.equal(asked.filter(url => !url.startsWith('/watch')).length, 3);
});

// youtube-native.js with stand-in browsers: each says it's ready when given the loader, and done
// when asked for the test (unless `silent`).
function world({ silent = false, params = { 'youtube-block-test': 'true' } } = {}) {
  const made = [], destroyed = [], logs = [];
  const sandbox = {
    window: {}, setTimeout, clearTimeout, performance, AbortController,
    console: { log: t => logs.push(t), warn: t => logs.push(t) },
    BS: { Vector3: class {} }
  };
  const core = {
    params, hostUrl: 'x', getProtocol: () => 'https',
    screenTransform: () => ({ position: { x: 0, y: 0, z: 0 } }),
    makeObject: async name => ({ name, On(_, f) { this.hear = f; } }),
    destroyObject: go => destroyed.push(go.name),
    bsComponent: (_, settings) => ({ settings }),
    addComponent: async (go, c) => {
      const say = msg => setTimeout(() => go.hear({ detail: JSON.stringify({ from: 'yt-resolve', ...msg }) }), 1);
      c.tests = 0;
      c.RunActions = json => {
        const a = JSON.parse(json).actions[0];
        if (a.actionType === 'runscript') { say({ type: 'ready' }); return; }
        const msg = JSON.parse(a.strParam1);
        if (msg.type === 'resolve') say({ type: 'result', n: msg.n, ok: false, reason: 'Sign in to confirm you’re not a bot', unplayable: true, botCheck: true });
        if (msg.type === 'test-block') { c.tests++; if (!silent) { say({ type: 'log', text: 'Block test: x' }); say({ type: 'block-tested' }); } }
      };
      made.push({ name: go.name, c });
      return c;
    }
  };
  vm.createContext(sandbox);
  vm.runInContext(read('youtube-native.js'), sandbox);
  const Resolver = vm.runInContext('FireYouTubeResolver', sandbox);
  return { r: new Resolver(core), made, destroyed, logs };
}

test('a bot check is tested once a visit, on both browsers, and the second one is removed', async () => {
  const { r, made, destroyed, logs } = world();
  const found = await r.resolve(ID, 1080);
  assert.equal(found.botCheck, true);
  await until(() => destroyed.length === 1, 'the second browser removed');
  await r.resolve(ID, 1080);
  await new Promise(res => setTimeout(res, 30));
  assert.deepEqual(made.map(m => [m.name, m.c.tests]), [['FireVPlayer_YouTubeLookup', 1], ['FireVPlayer_YouTubeBlockTest', 1]]);
  assert.equal(made[0].c.settings.useCustomUserAgent, undefined);
  assert.equal(made[1].c.settings.useCustomUserAgent, true);
  assert.match(made[1].c.settings.userAgent, /Safari/);
  assert.deepEqual(destroyed, ['FireVPlayer_YouTubeBlockTest']);
  assert.ok(logs.includes('[YouTubeNative] Second lookup page: Block test: x'));
  r.destroy();
});

test('off unless youtube-block-test is on', async () => {
  for (const params of [{}, { 'youtube-block-test': 'false' }]) {
    const { r, made } = world({ params });
    assert.equal((await r.resolve(ID, 1080)).botCheck, true);
    await new Promise(res => setTimeout(res, 20));
    assert.deepEqual(made.map(m => [m.name, m.c.tests]), [['FireVPlayer_YouTubeLookup', 0]]);
    r.destroy();
  }
});

test('the player removed during the test leaves no browser behind', async () => {
  const { r, made, destroyed } = world({ silent: true });
  await r.resolve(ID, 1080);
  r.endBlockTest(); // the first page's part is over
  await until(() => made[1] && made[1].c.tests === 1, 'the second browser asked');
  r.destroy();
  await new Promise(res => setTimeout(res, 20));
  assert.deepEqual([...destroyed].sort(), ['FireVPlayer_YouTubeBlockTest', 'FireVPlayer_YouTubeLookup']);
});

test('a second browser whose object comes after the test is over is removed, with no browser put on it', async () => {
  const { r, made, destroyed } = world();
  const holder = { go: null, component: null, over: true };
  await r.ready;
  await r.makeBrowser(holder, 'Late', {}, () => {});
  assert.deepEqual([destroyed.includes('Late'), holder.go, made.some(m => m.name === 'Late')], [true, null, false]);
  r.destroy();
});
