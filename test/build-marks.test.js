'use strict';
// Builds marked in the player's own scripts: the server stamps them as it sends them, the loader
// loads a script from another build again by a new address, and what's still from another build
// is found and named (core.js, and the panel beside a core.js from before scripts were marked).
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const vm = require('node:vm');
const http = require('node:http');
const express = require('express');
const buildStamp = require('../server/build-stamp.js');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const BUILD = '2026-12-20 (675dd93)';
// A value from a sandbox, as one of this realm's.
const plain = v => JSON.parse(JSON.stringify(v));
const OLD = '2026-12-11 (1234567)';

test('the server stamps scripts that carry the mark, answers an unchanged one 304, and leaves the rest to static', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fvp-stamp-'));
  fs.writeFileSync(path.join(dir, 'a.js'), `var a = '${buildStamp.BUILD_TOKEN}';`);
  fs.writeFileSync(path.join(dir, 'plain.js'), 'var plain = 1;');
  fs.writeFileSync(path.join(os.tmpdir(), 'fvp-outside.js'), `var x = '${buildStamp.BUILD_TOKEN}';`);
  const app = express();
  app.use(buildStamp.middleware(dir, BUILD));
  app.use(express.static(dir));
  const server = app.listen(0);
  await new Promise(r => server.once('listening', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  try {
    const r = await fetch(`${base}/a.js?v=whatever`);
    assert.strictEqual(r.status, 200);
    assert.strictEqual(await r.text(), `var a = '${BUILD}';`);
    assert.strictEqual(r.headers.get('cache-control'), 'no-cache');
    assert.match(r.headers.get('content-type'), /javascript/);
    // (By http.get: fetch adds Cache-Control: no-cache to a request with If-None-Match.)
    const again = await new Promise((resolve, reject) => http.get(`${base}/a.js`, { headers: { 'If-None-Match': r.headers.get('etag') } }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject));
    assert.strictEqual(again, 304);
    const plain = await fetch(`${base}/plain.js`);
    assert.strictEqual(await plain.text(), 'var plain = 1;');
    const outside = await fetch(`${base}/..%2ffvp-outside.js`);
    assert.notStrictEqual(outside.status, 200);
    // A file changed since it was read is read again.
    fs.writeFileSync(path.join(dir, 'a.js'), `var a2 = '${buildStamp.BUILD_TOKEN}';`);
    const t = Date.now() / 1000 + 5;
    fs.utimesSync(path.join(dir, 'a.js'), t, t);
    assert.strictEqual(await (await fetch(`${base}/a.js`)).text(), `var a2 = '${BUILD}';`);
  } finally {
    server.close();
  }
});

test('without a build label the mark stays, and labels keep only safe characters', () => {
  assert.strictEqual(buildStamp.stamp(`'${buildStamp.BUILD_TOKEN}'`, ''), `'${buildStamp.BUILD_TOKEN}'`);
  assert.strictEqual(buildStamp.buildLabel(`2026-12-20 (ab'c\\d)`), '2026-12-20 (abcd)');
});

// base-player.js in a sandbox, stamped as BUILD (or not stamped), with a document whose scripts
// "run" by setting the build mark that `serve` gives for their address.
function loader({ stamped = true, serve }) {
  const loads = [];
  const window = {};
  const document = {
    createElement: () => {
      const el = { attrs: {}, listeners: {} };
      el.setAttribute = (k, v) => { el.attrs[k] = v; };
      el.addEventListener = (type, f) => { el.listeners[type] = f; };
      return el;
    },
    body: {
      appendChild(el) {
        const src = el.attrs.src;
        loads.push(src);
        const name = src.split('/').pop().split('.js')[0];
        const mark = serve(src, loads.length);
        setTimeout(() => {
          if (mark === false) return el.listeners.error();
          if (mark !== undefined) ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})[name] = mark;
          el.listeners.load();
        }, 0);
      }
    }
  };
  const sandbox = { window, document, console: { log() {}, warn() {}, error() {} }, setTimeout, Date, URL };
  vm.createContext(sandbox);
  const source = read('base-player.js');
  vm.runInContext(stamped ? buildStamp.stamp(source, BUILD) : source, sandbox, { filename: 'base-player.js' });
  return { FVP: window.FireVPlayer, loads, window };
}

test('a script from this build loads once, by an address with the build in it', async () => {
  const { FVP, loads } = loader({ serve: () => BUILD });
  assert.strictEqual(FVP.build, BUILD);
  assert.strictEqual(await FVP.loadOwnScript('https://h/core.js', 'core'), true);
  assert.deepStrictEqual(loads, [`https://h/core.js?v=${encodeURIComponent(BUILD)}`]);
  assert.strictEqual(FVP.staleFiles, undefined);
});

test('a script kept from another build (or from before marks) is loaded again by a new address', async () => {
  for (const first of [OLD, undefined]) {
    const { FVP, loads } = loader({ serve: (src, n) => n === 1 ? first : BUILD });
    assert.strictEqual(await FVP.loadOwnScript('https://h/playlist-panel.js', 'playlist-panel'), true);
    assert.strictEqual(loads.length, 2);
    assert.match(loads[1], /\?v=[^&]+&r=\d+$/);
    assert.strictEqual(FVP.builds['playlist-panel'], BUILD);
    assert.strictEqual(FVP.staleFiles, undefined);
  }
});

test('a script still from another build after loading it again is noted', async () => {
  const { FVP } = loader({ serve: () => OLD });
  await FVP.loadOwnScript('https://h/core.js', 'core');
  assert.deepStrictEqual(plain(FVP.staleFiles), [{ name: 'core', build: OLD }]);
  // A copy from before marks, whose second load fails, is noted too.
  const second = loader({ serve: (src, n) => n === 1 ? undefined : false });
  await second.FVP.loadOwnScript('https://h/core.js', 'core');
  assert.deepStrictEqual(plain(second.FVP.staleFiles), [{ name: 'core', build: '' }]);
  // The second copy is from before marks: the first one's mark isn't put on it. One that didn't load leaves the first.
  for (const [again, build] of [[undefined, ''], [false, OLD]]) {
    const third = loader({ serve: (src, n) => n === 1 ? OLD : again });
    await third.FVP.loadOwnScript('https://h/core.js', 'core');
    assert.deepStrictEqual(plain(third.FVP.staleFiles), [{ name: 'core', build }]);
    assert.strictEqual(third.FVP.builds.core, build || undefined);
  }
});

test('a script noted as out of date is no longer noted once a load of it is up to date', async () => {
  const { FVP } = loader({ serve: (src, n) => n <= 4 ? OLD : BUILD });
  await FVP.loadOwnScript('https://h/core.js', 'core');
  await FVP.loadOwnScript('https://h/qr.js', 'qr');
  assert.deepStrictEqual(plain(FVP.staleFiles).map(x => x.name), ['core', 'qr']);
  await FVP.loadOwnScript('https://h/core.js', 'core');
  assert.deepStrictEqual(plain(FVP.staleFiles).map(x => x.name), ['qr']);
});

test('unchecked scripts, failed loads and unstamped pages', async () => {
  const unchecked = loader({ serve: () => OLD });
  assert.strictEqual(await unchecked.FVP.loadOwnScript('https://h/say-names.js', 'say-names', { check: false, attrs: { a: 'b' } }), true);
  assert.strictEqual(unchecked.loads.length, 1);
  const failed = loader({ serve: () => false });
  assert.strictEqual(await failed.FVP.loadOwnScript('https://h/qr.js', 'qr'), false);
  assert.strictEqual(failed.loads.length, 1);
  // Not stamped (tests, or no git): plain addresses and no checks.
  const unstamped = loader({ stamped: false, serve: () => undefined });
  assert.strictEqual(unstamped.FVP.build, undefined);
  await unstamped.FVP.loadOwnScript('https://h/core.js', 'core');
  assert.deepStrictEqual(plain(unstamped.loads), ['https://h/core.js']);
});

// core.js and playlist-panel.js's classes, with window.FireVPlayer as `fvp`. Each file is stamped
// as the build given for it (core.js from before marks: its line taken out), or left unstamped.
function classes(fvp, { core = BUILD, panel = BUILD } = {}) {
  const src = (f, build) => build === 'unmarked' ? read(f).replace(/^if \(typeof window[^\n]*\n/m, '')
    : build ? buildStamp.stamp(read(f), build) : read(f);
  const window = { location: { search: '' }, FireVPlayer: fvp };
  const sandbox = { window, console: { log() {}, warn() {}, error() {} }, setTimeout, clearTimeout, URL, URLSearchParams, performance };
  vm.createContext(sandbox);
  vm.runInContext(src('core.js', core).replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n'), sandbox, { filename: 'core.js' });
  vm.runInContext(src('playlist-panel.js', panel), sandbox, { filename: 'playlist-panel.js' });
  return { Core: vm.runInContext('Core', sandbox), Panel: vm.runInContext('FirePlaylistPanel', sandbox) };
}

test('core.js names files from another build and tells the viewer once', () => {
  const stale = [];
  const fvp = {
    build: BUILD, builds: { 'base-player': BUILD, player: OLD, config: '__FVP' + '_BUILD__' },
    realBuild: b => typeof b === 'string' && b !== '' && b.indexOf('__FVP') === -1,
    addStaleFile: (name, build) => { stale.push(name); (fvp.staleFiles = fvp.staleFiles || []).push({ name, build }); }
  };
  const { Core } = classes(fvp);
  const notices = [];
  const core = Object.create(Core.prototype);
  core.notice = text => notices.push(text);
  core.checkBuildMarks();
  core.warnStaleFiles();
  assert.deepStrictEqual(stale, ['player']);
  assert.strictEqual(notices.length, 1);
  assert.match(notices[0], /out of date \(player\.js\)/);
});

test('the panel finds a core.js from before marks, and its tracks call degrades beside one', () => {
  const { Panel } = classes({ build: BUILD, builds: {} }, { core: 'unmarked' });
  const panel = Object.create(Panel.prototype);
  panel.core = {};
  assert.deepStrictEqual(plain(panel.mixedFiles()), ['core']);
  assert.strictEqual(panel.youtubeTracks(), null);
  let status = null;
  panel.setStatus = (text, ms) => { status = { text, ms }; };
  panel.warnMixedFiles();
  assert.match(status.text, /out of date \(core\.js\)/);
  assert.strictEqual(status.ms, 0);
  // An older core.js that is marked, with no page build (an old base-player.js): found by the panel's own mark.
  const older = classes({}, { core: OLD });
  assert.deepStrictEqual(plain(Object.create(older.Panel.prototype).mixedFiles()), ['core']);
  // All from one build, or none marked (as in tests): nothing to say.
  const same = classes({ build: BUILD, builds: {} });
  assert.deepStrictEqual(plain(Object.create(same.Panel.prototype).mixedFiles()), []);
  const none = classes({}, { core: '', panel: '' });
  assert.deepStrictEqual(plain(Object.create(none.Panel.prototype).mixedFiles()), []);
});
