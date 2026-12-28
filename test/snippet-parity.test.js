'use strict';
// Side-by-side behavioral parity tests for public/snippet.js: runs the ORIGINAL
// script (test/fixtures/snippet.orig.txt) and the TypeScript build (public/snippet.js)
// across every snippet attribute (with 1, 3, 4, zero, negative-zero, and broken numbers),
// controls-follow-screen rotations (including gimbal lock and 360-degree undo guard),
// karaoke Singers button placement, playlist & karaoke modes, DOMContentLoaded, and script loading.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'snippet.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_SNIPPET_PATH || path.join(ROOT, 'public', 'snippet.js'),
  'utf8'
);

const ALL_TRANSFORM_ATTRS = [
  'position',
  'button-position',
  'button-2-position',
  'button-10-position',
  'box-trigger-position',
  'singer-button-position',
  'playlist-panel-position',
  'playlist-panel-offset',
  'playlist-panel-2-position',
  'singer-panel-position',
  'audio-position',
  'audio-position-left',
  'audio-position-right',
  'rotation',
  'button-rotation',
  'button-2-rotation',
  'box-trigger-rotation',
  'singer-button-rotation',
  'playlist-panel-rotation',
  'playlist-panel-2-rotation',
  'singer-panel-rotation',
  'scale',
  'button-scale',
  'button-2-scale',
  'box-trigger-scale'
];

const EXTRA_QUERY_ATTRS = [
  'instance',
  'placement-id',
  'singer-button-space',
  'button-position-is-set',
  'button-2-position-is-set',
  'playlist-panel-2-position-is-set',
  'singer-panel-position-is-set',
  'volume',
  'playlist',
  'mute',
  'missing-attr'
];

function runSnippet(src, opts = {}) {
  const now = opts.now !== undefined ? opts.now : 1_700_000_000_000;
  const logs = [];
  const warns = [];
  const errors = [];
  const appendedScripts = [];
  const started = [];
  let domReadyCb = null;

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(now).toString();
    if (args.length === 0) return new Date(now);
    return new Date(...args);
  }
  FakeDate.now = () => now;
  FakeDate.prototype = Date.prototype;

  const makeEl = attrs => ({
    attrs,
    getAttribute(k) {
      return Object.prototype.hasOwnProperty.call(attrs, k) ? attrs[k] : null;
    }
  });

  const snippets = (opts.snippets || []).map(makeEl);
  const win = {};
  if (opts.preloadedStartPlayer) {
    win.FireVPlayer = {
      startPlayer(source, mode) {
        started.push({ source, mode });
      }
    };
  }

  const doc = {
    readyState: opts.readyState || 'complete',
    currentScript: opts.currentScript !== undefined ? opts.currentScript : { src: 'https://vidya.firer.at/snippet.js' },
    querySelectorAll(sel) {
      return sel === 'bs-snippet' ? snippets : [];
    },
    addEventListener(type, fn) {
      if (type === 'DOMContentLoaded') domReadyCb = fn;
    },
    createElement(tag) {
      return {
        tagName: tag.toUpperCase(),
        attrs: {},
        listeners: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener(type, fn, capture) { this.listeners[type] = { fn, capture }; }
      };
    },
    body: {
      appendChild(el) {
        appendedScripts.push(el);
        if (opts.failPlaylistPlayerLoad) {
          el.listeners.error.fn();
        } else {
          win.FireVPlayer = {
            startPlayer(source, mode) {
              started.push({ source, mode });
            }
          };
          el.listeners.load.fn();
        }
        return el;
      }
    }
  };

  const sandbox = {
    window: win,
    document: doc,
    location: {
      href: opts.href || 'https://world.example/index.html',
      search: opts.search || ''
    },
    URL,
    URLSearchParams,
    Date: FakeDate,
    console: {
      log: (...a) => logs.push(a.map(String).join(' ')),
      warn: (...a) => warns.push(a.map(String).join(' ')),
      error: (...a) => errors.push(a.map(String).join(' '))
    }
  };

  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'snippet.js' });

  return {
    doc,
    win,
    logs,
    warns,
    errors,
    appendedScripts,
    started,
    async finishDomReady() {
      doc.currentScript = null;
      if (domReadyCb) await domReadyCb();
      for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r));
    },
    async flush() {
      for (let i = 0; i < 6; i++) await new Promise(r => setImmediate(r));
    }
  };
}

async function compareScenario(opts, queryAttrs = [...ALL_TRANSFORM_ATTRS, ...EXTRA_QUERY_ATTRS]) {
  const orig = runSnippet(ORIG_SRC, opts);
  const built = runSnippet(BUILT_SRC, opts);
  if (opts.readyState === 'loading') {
    await orig.finishDomReady();
    await built.finishDomReady();
  } else {
    await orig.flush();
    await built.flush();
  }

  const snap = env => ({
    logs: env.logs,
    warns: env.warns,
    errors: env.errors,
    scripts: env.appendedScripts.map(s => s.attrs.src),
    started: env.started.map(({ source, mode }) => {
      const attrs = {};
      for (const a of queryAttrs) attrs[a] = source.getAttribute(a);
      return { mode, src: source.src, hasSnippetRef: !!source.snippet, attrs };
    })
  });

  const oSnap = snap(orig);
  const bSnap = snap(built);
  assert.deepStrictEqual(bSnap, oSnap);
  return bSnap;
}

test('parity: every transform attribute with 1 number, 3 numbers, commas, -0, 4 numbers, and broken numbers', async () => {
  const sampleValues = [
    '2',
    '-3.5',
    '0',
    '1 2 3',
    '1, -2.5, 4',
    '-0 0 -0',
    '0 0 0',
    '1 2 3 4',
    '1 2',
    'abc',
    '1 abc 3',
    '',
    '   '
  ];

  for (const val of sampleValues) {
    const attrs = { name: 'Fire-V-Player', room: 'my-room', instance: 'place-99', volume: '60' };
    for (const k of ALL_TRANSFORM_ATTRS) attrs[k] = val;
    await compareScenario({ snippets: [attrs], preloadedStartPlayer: true });
  }
});

test('parity: controls-follow-screen rotations, gimbal lock, 360 undo guard, world-origin -is-set, and query fallback', async () => {
  // 1) General rotated screen with extra button rows, own-panel overrides, and playlist-panel fallback
  await compareScenario({
    preloadedStartPlayer: true,
    snippets: [{
      name: 'fire-v-player',
      'controls-follow-screen': 'true',
      position: '10 2 -5',
      rotation: '15 45 -10',
      'button-position': '0 -1 2',
      'button-rotation': '10 -20 5',
      'button-2-position': '-10 -2 5', // offset lands near world origin -> -is-set must be 'true'
      'button-2-rotation': '0 0 0',
      'playlist-panel-position': '2 0 -1',
      'playlist-panel-2-position': '3 1 -2',
      'playlist-panel-2-rotation': '0 0 0', // unset own-panel rotation -> null!
      'singer-panel-position': '-2 1 0.5',
      'singer-panel-rotation': '0 30 0'
    }]
  });

  // 2) Button rotation that exactly undoes screen rotation -> e=[0,0,0] becomes [360,0,0] -> converted to '-360 0 0'
  const undoSnap = await compareScenario({
    preloadedStartPlayer: true,
    snippets: [{
      name: 'fire-v-player',
      'controls-follow-screen': 'true',
      position: '0 0 0',
      rotation: '0 90 0',
      'button-position': '1 0 0',
      'button-rotation': '0 -90 0',
      'button-2-rotation': '0 0 0' // zero own rot stays screen rotation, NOT 360
    }]
  });
  assert.strictEqual(undoSnap.started[0].attrs['button-rotation'], '-360 0 0');
  assert.strictEqual(undoSnap.started[0].attrs['button-2-rotation'], '0 -90 0');

  // 3) Gimbal lock pitches (+90, -90, and near-90 on both sides of the 0.999999 threshold)
  for (const rot of ['90 30 0', '-90 45 15', '90 0 60', '89.95 30 45', '89.5 30 45']) {
    await compareScenario({
      preloadedStartPlayer: true,
      snippets: [{
        name: 'fire-v-player',
        'controls-follow-screen': 'true',
        position: '1 2 3',
        rotation: rot,
        'button-position': '0 1 2',
        'button-rotation': '0 15 0',
        'button-2-rotation': '0 0 15',
        'singer-button-position': '1 -1 0',
        'singer-button-rotation': '0 0 0'
      }]
    });
  }

  // 4) Screen position & rotation read from location.search when absent on snippet; playlist-panel-offset fallback
  await compareScenario({
    preloadedStartPlayer: true,
    search: '?position=4+5+-6&rotation=-10+-30+0',
    snippets: [{
      name: 'fire-v-player',
      'controls-follow-screen': 'true',
      'button-position': '1 0 0',
      'playlist-panel-offset': '2 0 -0.5'
    }]
  });
});

test('parity: karaoke Singers button placement (default, world, follow-screen, custom & default tilt)', async () => {
  // 1) Default (singer-button-position is 0 0 0 -> hangs off buttons)
  const defSnap = await compareScenario({
    preloadedStartPlayer: true,
    snippets: [{
      name: 'fire-v-player',
      karaoke: 'true',
      'singer-button-position': '0 0 0',
      'singer-button-rotation': '0 0 0'
    }]
  });
  assert.strictEqual(defSnap.started[0].mode, 'karaoke');
  assert.strictEqual(defSnap.started[0].attrs['singer-button-space'], null);
  assert.strictEqual(defSnap.started[0].attrs['singer-button-position'], null);
  assert.strictEqual(defSnap.started[0].attrs['singer-button-rotation'], null);

  // 2) No singer-button-position, but custom singer-button-rotation (falls through to convert)
  await compareScenario({
    preloadedStartPlayer: true,
    snippets: [{
      name: 'fire-v-player',
      mode: 'KARAOKE',
      'singer-button-position': '0 0 0',
      'singer-button-rotation': '15 90 0'
    }]
  });

  // 3) World placement (follow=false), with default tilt and with explicit rotation
  for (const sRot of ['0 0 0', '10 45 -5']) {
    const snap = await compareScenario({
      preloadedStartPlayer: true,
      snippets: [{
        name: 'fire-v-player',
        karaoke: 'TRUE',
        position: '2 3 4',
        rotation: '0 60 0',
        'singer-button-position': '5 1 -2',
        'singer-button-rotation': sRot
      }]
    });
    assert.strictEqual(snap.started[0].attrs['singer-button-space'], 'world');
  }

  // 4) Follow-screen placement (follow=true), with default tilt and with explicit rotation
  for (const sRot of ['0 0 0', '10 45 -5']) {
    await compareScenario({
      preloadedStartPlayer: true,
      snippets: [{
        name: 'fire-v-player',
        karaoke: 'true',
        'controls-follow-screen': 'true',
        position: '2 3 4',
        rotation: '0 60 0',
        'singer-button-position': '1 -0.5 2',
        'singer-button-rotation': sRot
      }]
    });
  }
});

test('parity: startup flows (DOMContentLoaded, missing/multiple snippets, script origin fallback, failed playlist-player load)', async () => {
  // 1) No matching snippet -> warns and stops
  await compareScenario({ snippets: [{ name: 'other-snippet' }] });

  // 2) Multiple snippets -> warns and uses first, loads playlist-player.js?r=<now>
  const multi = await compareScenario({
    readyState: 'loading',
    currentScript: null,
    snippets: [
      { name: '  FIRE-V-PLAYER ', script: 'https://cdn.example/custom/snippet.js', karaoke: 'true' },
      { name: 'fire-v-player', mode: 'playlist' }
    ]
  });
  assert.deepStrictEqual(multi.scripts, ['https://cdn.example/playlist-player.js?r=1700000000000']);
  assert.strictEqual(multi.started[0].src, 'https://cdn.example/karaoke.js');

  // 3) Default fallback origin https://vidya.firer.at when both script attr and currentScript are absent
  const fallback = await compareScenario({
    currentScript: null,
    snippets: [{ name: 'fire-v-player' }]
  });
  assert.deepStrictEqual(fallback.scripts, ['https://vidya.firer.at/playlist-player.js?r=1700000000000']);

  // 4) Failed playlist-player.js load logs error and does not call startPlayer
  const failed = await compareScenario({
    failPlaylistPlayerLoad: true,
    snippets: [{ name: 'fire-v-player' }]
  });
  assert.strictEqual(failed.started.length, 0);
  assert.strictEqual(failed.errors.length, 1);
});
