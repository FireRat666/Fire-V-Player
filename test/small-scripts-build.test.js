'use strict';
// Verifies built public/fit-screen.js, public/say-names.js, public/playlist.js, and
// public/karaoke.js match fresh builds, keep exact build-mark presence/absence, add no
// unexpected globals, capture document.currentScript synchronously, guard say-names.js
// against adding a second element on reload, and use no newer JS syntax.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { TARGETS, buildTarget } = require('../scripts/build.js');

const ROOT = path.resolve(__dirname, '..');

test('committed fit-screen.js, say-names.js, playlist.js, and karaoke.js match fresh builds', async () => {
  for (const name of ['fit-screen', 'say-names', 'playlist', 'karaoke']) {
    const target = TARGETS.find(t => t.name === name);
    assert.ok(target, `${name} target should be configured in scripts/build.js`);
    const fresh = await buildTarget(target, { write: false });
    const committed = fs.readFileSync(path.join(ROOT, 'public', `${name}.js`), 'utf8');
    assert.strictEqual(committed, fresh, `public/${name}.js is out of date; run \`npm run build\``);
  }
});

test('build-mark presence/absence and syntax level match originals for all four scripts', () => {
  const cases = [
    { name: 'fit-screen', dir: 'src/helpers/', hasMark: false },
    { name: 'say-names', dir: 'src/helpers/', hasMark: true },
    { name: 'playlist', dir: 'src/bootstrap/', hasMark: false },
    { name: 'karaoke', dir: 'src/bootstrap/', hasMark: false }
  ];

  for (const c of cases) {
    const src = fs.readFileSync(path.join(ROOT, 'public', `${c.name}.js`), 'utf8');
    assert.ok(src.startsWith(`// Generated from ${c.dir}`), `${c.name}.js should have generated header`);
    assert.strictEqual(src.includes('__FVP_BUILD__'), c.hasMark, `${c.name}.js build mark mismatch`);
    if (!c.hasMark) {
      assert.ok(!src.includes('.builds'), `${c.name}.js must not touch FireVPlayer.builds`);
    }
    const stripped = src
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
      .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
    assert.ok(!/\?\./.test(stripped), `${c.name}.js must not emit optional chaining (?.)`);
    assert.ok(!/\?\?/.test(stripped), `${c.name}.js must not emit nullish coalescing (??)`);
    assert.ok(!/(?:&&|\|\||\?\?)=/.test(stripped), `${c.name}.js must not emit logical assignment`);
  }
});

test('say-names.js runs build mark first, adds no extra globals, and never appends twice', () => {
  const src = fs.readFileSync(path.join(ROOT, 'public', 'say-names.js'), 'utf8');
  const events = [];
  const appended = [];
  const win = { location: { search: '' } };
  Object.defineProperty(win, 'FireVPlayer', {
    configurable: true,
    enumerable: true,
    get() { return this._fvp; },
    set(v) { events.push('FireVPlayer'); this._fvp = v; }
  });
  const doc = {
    currentScript: { getAttribute: () => null },
    createElement: tag => ({ tagName: tag.toUpperCase(), attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }),
    body: { appendChild(el) { events.push('appendChild'); appended.push(el); return el; } }
  };
  const sb = { window: win, document: doc, URLSearchParams };
  const before = new Set(Object.keys(sb));
  vm.createContext(sb);
  vm.runInContext(src, sb, { filename: 'say-names.js' });
  const added = Object.keys(sb).filter(k => !before.has(k));

  assert.deepStrictEqual(events, ['FireVPlayer', 'appendChild']);
  assert.strictEqual(win.FireVPlayer.builds['say-names'], '__FVP_BUILD__');
  assert.deepStrictEqual(added, []);
  assert.strictEqual(appended.length, 1);

  // Loading say-names.js a second time does not throw and does NOT add a second element.
  vm.runInContext(src, sb, { filename: 'say-names.js' });
  assert.strictEqual(appended.length, 1);
  assert.deepStrictEqual(Object.keys(win).filter(k => k !== '_fvp'), ['location', 'FireVPlayer']);
  assert.deepStrictEqual(Object.keys(win.FireVPlayer), ['builds']);

  // Without currentScript on first run: throws (matching original) and adds no element on 1st or 2nd load.
  const appendedNull = [];
  const docNull = {
    currentScript: null,
    createElement: tag => ({ tagName: tag.toUpperCase(), attrs: {}, setAttribute(k, v) { this.attrs[k] = v; } }),
    body: { appendChild(el) { appendedNull.push(el); return el; } }
  };
  const sbNull = { window: { location: { search: '' } }, document: docNull, URLSearchParams };
  vm.createContext(sbNull);
  assert.throws(() => vm.runInContext(src, sbNull, { filename: 'say-names.js' }));
  docNull.currentScript = { getAttribute: () => null };
  vm.runInContext(src, sbNull, { filename: 'say-names.js' });
  assert.strictEqual(appendedNull.length, 0);
});

test('fit-screen.js, playlist.js, and karaoke.js add zero globals and capture currentScript synchronously', () => {
  // fit-screen.js adds zero globals
  const fitSrc = fs.readFileSync(path.join(ROOT, 'public', 'fit-screen.js'), 'utf8');
  const fitSb = {
    window: {},
    document: { getElementById: () => null }
  };
  const beforeFit = new Set(Object.keys(fitSb));
  vm.createContext(fitSb);
  vm.runInContext(fitSrc, fitSb, { filename: 'fit-screen.js' });
  assert.deepStrictEqual(Object.keys(fitSb).filter(k => !beforeFit.has(k)), []);

  // playlist.js and karaoke.js add zero globals and capture currentScript before load fires
  for (const [name, method] of [['playlist', 'startPlaylistPlayer'], ['karaoke', 'startKaraokePlayer']]) {
    const src = fs.readFileSync(path.join(ROOT, 'public', `${name}.js`), 'utf8');
    let loadCb = null;
    const calledWith = [];
    const scriptTag = { src: `https://vidya.firer.at/${name}.js` };
    const doc = {
      currentScript: scriptTag,
      createElement: () => ({
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener(t, fn) { if (t === 'load') loadCb = fn; }
      }),
      body: { appendChild(el) { return el; } }
    };
    const win = {};
    const sb = { window: win, document: doc, URL, Date, console: { error() {} } };
    const before = new Set(Object.keys(sb));
    vm.createContext(sb);
    vm.runInContext(src, sb, { filename: `${name}.js` });
    assert.deepStrictEqual(Object.keys(sb).filter(k => !before.has(k)), []);

    // Clear document.currentScript before load fires to verify synchronous capture.
    doc.currentScript = null;
    win.FireVPlayer = { [method]: (...args) => calledWith.push(args) };
    loadCb({ type: 'load' });
    assert.strictEqual(calledWith.length, 1);
    assert.strictEqual(calledWith[0].length, 1);
    assert.strictEqual(calledWith[0][0], scriptTag);
  }
});
