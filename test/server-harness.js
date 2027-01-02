'use strict';
// Shared harness for server TypeScript build verification and side-by-side parity tests.
// Loads original fixtures (test/fixtures/server/<rel>.orig.txt) and built files (server/<rel>.js)
// in the host realm with exact virtual __filename/__dirname, intercepted require(), optional
// shadowed globals (Date, Math, timers, console, fetch, process, etc.), and deterministic
// fake clock/timer/random helpers.

const assert = require('node:assert/strict');
const fs = require('node:fs');
const Module = require('node:module');
const path = require('node:path');
const { readSource } = require('./additions.js');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');

function readServerSources(rel, envKey) {
  const origPath = path.join(ROOT, 'test', 'fixtures', 'server', `${rel}.orig.txt`);
  const builtPath = (envKey && process.env[envKey]) || path.join(ROOT, 'server', `${rel}.js`);
  return {
    orig: readSource(origPath),
    built: readSource(builtPath),
    origPath,
    builtPath,
    virtualFilename: path.join(ROOT, 'server', `${rel}.js`)
  };
}

/**
 * Evaluates a CommonJS module source string with exact __filename / __dirname,
 * require interception, and optional shadowed globals (in the host realm so
 * instanceof Error, Buffer, Uint8Array, Express, etc. match seamlessly).
 */
function loadCjsModule(source, opts = {}) {
  const filename = opts.filename || path.join(ROOT, 'server', 'virtual.js');
  const dirname = path.dirname(filename);
  const realRequire = Module.createRequire(filename);
  const required = [];
  const mocks = opts.mocks || {};

  function customRequire(specifier) {
    required.push(specifier);
    if (typeof opts.onRequire === 'function') {
      const handled = opts.onRequire(specifier, realRequire);
      if (handled !== undefined) return handled;
    }
    if (Object.prototype.hasOwnProperty.call(mocks, specifier)) {
      const entry = mocks[specifier];
      return typeof entry === 'function' && entry.__isMockFactory ? entry(specifier, realRequire) : entry;
    }
    return realRequire(specifier);
  }
  customRequire.resolve = realRequire.resolve;
  customRequire.cache = realRequire.cache;
  customRequire.extensions = realRequire.extensions;
  customRequire.main = Object.prototype.hasOwnProperty.call(opts, 'main') ? opts.main : undefined;

  const mod = {
    id: filename,
    filename,
    loaded: false,
    exports: {},
    require: customRequire,
    paths: []
  };
  if (opts.isMain) {
    customRequire.main = mod;
  }

  const globals = opts.globals || {};
  const globalNames = Object.keys(globals);
  const globalValues = globalNames.map(k => globals[k]);
  const params = ['exports', 'require', 'module', '__filename', '__dirname', ...globalNames];
  const wrapper = `(function(${params.join(', ')}) {\n${source}\n})`;
  const script = new vm.Script(wrapper, { filename });
  const fn = script.runInThisContext();
  fn(mod.exports, customRequire, mod, filename, dirname, ...globalValues);
  mod.loaded = true;

  return {
    exports: mod.exports,
    module: mod,
    required
  };
}

/**
 * Produces a canonical structural description of a module's exports so tests can assert
 * exact export shape parity (names, kinds, function lengths, static & prototype members,
 * and absence of extra __esModule / default keys).
 */
function describeExports(value, seen = new WeakSet()) {
  if (value === null) return { kind: 'null' };
  const t = typeof value;
  if (t !== 'object' && t !== 'function') return { kind: t };
  if (seen.has(value)) return { kind: 'circular' };
  seen.add(value);

  const ownNames = Object.getOwnPropertyNames(value).sort();
  if (t === 'function') {
    const isClass = /^\s*class\b/.test(Function.prototype.toString.call(value));
    const staticNames = ownNames.filter(n => !['length', 'name', 'prototype', 'arguments', 'caller'].includes(n));
    const staticProps = {};
    for (const k of staticNames) {
      const desc = Object.getOwnPropertyDescriptor(value, k);
      staticProps[k] = desc && ('value' in desc) ? describeExports(desc.value, seen) : { kind: 'accessor' };
    }
    const proto = value.prototype;
    const protoNames = proto && typeof proto === 'object'
      ? Object.getOwnPropertyNames(proto).filter(n => n !== 'constructor').sort()
      : [];
    const protoProps = {};
    for (const k of protoNames) {
      const desc = Object.getOwnPropertyDescriptor(proto, k);
      if (desc && typeof desc.value === 'function') {
        protoProps[k] = { kind: 'method', length: desc.value.length };
      } else if (desc && ('get' in desc || 'set' in desc)) {
        protoProps[k] = { kind: 'accessor', get: !!desc.get, set: !!desc.set };
      } else {
        protoProps[k] = { kind: typeof (desc && desc.value) };
      }
    }
    return {
      kind: isClass ? 'class' : 'function',
      length: value.length,
      staticProps,
      protoProps
    };
  }

  // Plain object or class instance
  const ctorName = value.constructor ? value.constructor.name : null;
  const proto = Object.getPrototypeOf(value);
  const protoMethods = {};
  if (proto && proto !== Object.prototype) {
    for (const k of Object.getOwnPropertyNames(proto).filter(n => n !== 'constructor').sort()) {
      const desc = Object.getOwnPropertyDescriptor(proto, k);
      if (desc && typeof desc.value === 'function') {
        protoMethods[k] = { kind: 'method', length: desc.value.length };
      } else {
        protoMethods[k] = { kind: 'accessor' };
      }
    }
  }
  const props = {};
  for (const k of ownNames) {
    const desc = Object.getOwnPropertyDescriptor(value, k);
    if (!desc) continue;
    if ('value' in desc) {
      const v = desc.value;
      if (v instanceof Map) props[k] = { kind: 'Map', size: v.size };
      else if (v instanceof Set) props[k] = { kind: 'Set', size: v.size };
      else if (Array.isArray(v)) props[k] = { kind: 'Array', length: v.length };
      else if (v instanceof RegExp) props[k] = { kind: 'RegExp', source: v.source, flags: v.flags };
      else props[k] = describeExports(v, seen);
    } else {
      props[k] = { kind: 'accessor', get: !!desc.get, set: !!desc.set };
    }
  }
  return {
    kind: ctorName && ctorName !== 'Object' ? `instance:${ctorName}` : 'object',
    ownNames,
    props,
    protoMethods
  };
}

/**
 * Verifies a module has no synthetic ESM interop keys (__esModule, stray default) unless the
 * original had them, and matches the original export shape and required module list.
 */
function assertExportParity(builtMod, origMod, label = '') {
  const prefix = label ? `${label}: ` : '';
  assert.deepStrictEqual(builtMod.required, origMod.required, `${prefix}require() order/paths mismatch`);
  assert.deepStrictEqual(
    describeExports(builtMod.exports),
    describeExports(origMod.exports),
    `${prefix}export shape mismatch`
  );
  if (origMod.exports && (typeof origMod.exports === 'object' || typeof origMod.exports === 'function')) {
    assert.strictEqual(
      Object.prototype.hasOwnProperty.call(builtMod.exports, '__esModule'),
      Object.prototype.hasOwnProperty.call(origMod.exports, '__esModule'),
      `${prefix}unexpected __esModule property`
    );
    assert.strictEqual(
      Object.prototype.hasOwnProperty.call(builtMod.exports, 'default'),
      Object.prototype.hasOwnProperty.call(origMod.exports, 'default'),
      `${prefix}unexpected default property`
    );
  }
}

/**
 * Deterministic fake clock + timers (setTimeout, clearTimeout, setInterval, clearInterval, Date).
 */
function createFakeClock(startMs = 1_700_000_000_000) {
  let now = startMs;
  let nextId = 1;
  const timers = new Map();

  function FakeDate(...args) {
    if (new.target) {
      return args.length === 0 ? new Date(now) : new Date(...args);
    }
    return new Date(now).toString();
  }
  FakeDate.now = () => now;
  FakeDate.parse = Date.parse;
  FakeDate.UTC = Date.UTC;
  FakeDate.prototype = Date.prototype;

  function makeHandle(id) {
    const handle = {
      id,
      unrefCalled: false,
      refCalled: false,
      unref() { this.unrefCalled = true; return this; },
      ref() { this.refCalled = true; return this; },
      [Symbol.toPrimitive]() { return id; }
    };
    return handle;
  }

  function fakeSetTimeout(fn, ms = 0, ...args) {
    const id = nextId++;
    const handle = makeHandle(id);
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, handle, type: 'timeout', fn, args, step: delay, next: now + delay });
    return handle;
  }

  function fakeClearTimeout(handle) {
    const id = handle && typeof handle === 'object' ? handle.id : handle;
    timers.delete(id);
  }

  function fakeSetInterval(fn, ms = 0, ...args) {
    const id = nextId++;
    const handle = makeHandle(id);
    const delay = Math.max(1, Number(ms) || 1);
    timers.set(id, { id, handle, type: 'interval', fn, args, step: delay, next: now + delay });
    return handle;
  }

  function fakeClearInterval(handle) {
    const id = handle && typeof handle === 'object' ? handle.id : handle;
    timers.delete(id);
  }

  function advance(ms) {
    const target = now + ms;
    for (let guard = 0; guard < 10000; guard++) {
      let earliest = null;
      for (const t of timers.values()) {
        if (t.next <= target && (!earliest || t.next < earliest.next || (t.next === earliest.next && t.id < earliest.id))) {
          earliest = t;
        }
      }
      if (!earliest) break;
      now = earliest.next;
      if (earliest.type === 'timeout') {
        timers.delete(earliest.id);
      } else {
        earliest.next = now + earliest.step;
      }
      earliest.fn(...earliest.args);
    }
    now = target;
  }

  return {
    get now() { return now; },
    setNow(v) { now = v; },
    Date: FakeDate,
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    setInterval: fakeSetInterval,
    clearInterval: fakeClearInterval,
    advance,
    pendingTimers() {
      return [...timers.values()].map(t => ({
        type: t.type,
        step: t.step,
        next: t.next,
        unrefCalled: t.handle.unrefCalled
      }));
    },
    clearAll() {
      timers.clear();
    }
  };
}

function createLogCapture() {
  const entries = [];
  const capture = {
    log: (...args) => entries.push(['log', ...args]),
    warn: (...args) => entries.push(['warn', ...args]),
    error: (...args) => entries.push(['error', ...args]),
    info: (...args) => entries.push(['info', ...args]),
    debug: (...args) => entries.push(['debug', ...args])
  };
  return { console: capture, entries };
}

module.exports = {
  ROOT,
  readServerSources,
  loadCjsModule,
  describeExports,
  assertExportParity,
  createFakeClock,
  createLogCapture
};
