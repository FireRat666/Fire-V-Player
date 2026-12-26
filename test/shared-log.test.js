'use strict';
// Share Log carries enough to debug with: who sent it and what the player was doing (the panel's
// logDetails), and the hidden lookup pages' own lines, which their console kept to itself.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');
const quiet = () => ({ log() {}, info() {}, warn() {}, error() {} });

// core.js (for FireLog), youtube-native.js and playlist-panel.js in one sandbox with a quiet console.
function page() {
  const window = { location: { search: '' }, user: { id: 'u123', name: 'Viewer One' } };
  const sandbox = { window, console: quiet(), setTimeout, clearTimeout, URL, URLSearchParams, performance, TextEncoder, Intl, Date,
    navigator: { language: 'en-AU', userAgent: 'test' }, location: { origin: 'https://space.test' } };
  vm.createContext(sandbox);
  vm.runInContext(read('core.js').replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n'), sandbox, { filename: 'core.js' });
  vm.runInContext(read('youtube-native.js'), sandbox, { filename: 'youtube-native.js' });
  vm.runInContext(read('tubi-native.js'), sandbox, { filename: 'tubi-native.js' });
  vm.runInContext(read('playlist-panel.js'), sandbox, { filename: 'playlist-panel.js' });
  return {
    window, sandbox, FireLog: vm.runInContext('FireLog', sandbox),
    Resolver: vm.runInContext('FireYouTubeResolver', sandbox),
    Tubi: vm.runInContext('FireTubiResolver', sandbox),
    Panel: vm.runInContext('FirePlaylistPanel', sandbox)
  };
}

test("the lookup pages' lines reach the player's log", () => {
  const { FireLog, Resolver, Tubi } = page();
  const yt = Object.create(Resolver.prototype);
  yt.onMessage({ detail: JSON.stringify({ from: 'yt-resolve', type: 'log', text: 'PO token: tried, failed (BotGuard didn\'t start.) in 812 ms' }) });
  const tubi = Object.create(Tubi.prototype);
  tubi.onMessage({ detail: { from: 'tubi-resolve', type: 'log', text: 'Page error: x is not defined' } });
  // Another page's messages aren't taken.
  yt.onMessage({ detail: JSON.stringify({ from: 'someone', type: 'log', text: 'not ours' }) });
  const lines = FireLog.lines().join('\n');
  assert.match(lines, /\[YouTubeNative\] Lookup page: PO token: tried, failed \(BotGuard didn't start\.\) in 812 ms/);
  assert.match(lines, /\[TubiNative\] Lookup page: Page error: x is not defined/);
  assert.doesNotMatch(lines, /not ours/);
});

test('a shared log says who sent it and what the player was doing', () => {
  const { Panel } = page();
  const panel = Object.create(Panel.prototype);
  const attrs = [{ name: 'src', value: 'https://h/script.js' }, { name: 'instance', value: 'room-1' }, { name: 'youtube-native', value: 'true' }, { name: 'api-key', value: 'hidden' }];
  panel.core = {
    params: { instance: 'room-1', 'youtube-native': 'true' },
    currentScript: { attributes: attrs },
    nativeScreen: null,
    ytResolver: { isReady: false, failed: "The YouTube lookup page didn't start." },
    player: { host: { id: 'h9', name: 'Host Person' }, currentTrack: 1, paused: true, lastStartTime: 0, currentTime: 65,
      playlist: [{ link: 'https://a' }, { link: 'https://www.youtube.com/watch?v=KTxLR8GOUt4', title: 'Song', user: { id: 'u5', name: 'Adder' } }] }
  };
  panel.clockSkew = 0;
  const text = panel.logDetails().join('\n');
  assert.match(text, /^Viewer: Viewer One \(id u123\)$/m);
  assert.match(text, /^Host: Host Person \(id h9\)$/m);
  assert.match(text, /^Shared: \d{4}-\d\d-\d\dT.*\(the log's times are UTC[+-]\d\d:\d\d/m);
  assert.match(text, /^Room: room-1$/m);
  assert.match(text, /^Playing: 2 of 2, https:\/\/www\.youtube\.com\/watch\?v=KTxLR8GOUt4 "Song", paused at 1:05, added by Adder \(id u5\)$/m);
  assert.match(text, /^Screen: the browser$/m);
  assert.match(text, /^YouTube lookup page: failed \(The YouTube lookup page didn't start\.\); youtube-native true, youtube-po-token unset \(on\)$/m);
  assert.match(text, /^Settings: instance="room-1" youtube-native="true"$/m);
});

test('one detail that breaks leaves the rest', () => {
  const { Panel, window } = page();
  window.user = null;
  const panel = Object.create(Panel.prototype);
  panel.core = { params: {}, get player() { throw new Error('gone'); } };
  const text = panel.logDetails().join('\n');
  assert.match(text, /^Viewer: \?$/m);
  assert.match(text, /^Shared: /m);
  assert.match(text, /^Language: en-AU$/m);
});

test("yt-resolve.js sends its lines to the world, and its page's errors", async () => {
  const sent = [];
  const listeners = {};
  const store = { fvpYtVisitor: 'v', fvpYtVisitorAt: String(Date.now() - 3 * 86400000) };
  const window = {
    O: { sendMessage: (to, json) => sent.push(JSON.parse(json)) },
    addEventListener: (type, f) => { listeners[type] = f; }
  };
  const sandbox = { window, console: quiet(), setTimeout, clearTimeout, Promise, Date, JSON, Object, String, Number, Math,
    localStorage: { getItem: k => store[k] || null, setItem: (k, v) => { store[k] = v; } },
    document: { currentScript: { src: 'https://h/yt-resolve.js?v=13' } }, fetch: () => new Promise(() => {}), TextEncoder, URL, AbortController };
  window.window = window;
  vm.createContext(sandbox);
  vm.runInContext(read('yt-resolve.js'), sandbox, { filename: 'yt-resolve.js' });
  await new Promise(r => setTimeout(r, 10));
  const logs = sent.filter(m => m.type === 'log').map(m => m.text);
  assert.ok(logs.some(t => /^Started: a visitor id kept on this device, 3 days old, web client /.test(t)), logs.join('\n'));
  assert.ok(sent.some(m => m.type === 'ready'));
  listeners.error({ message: 'boom', filename: 'https://h/yt-potoken.js?v=1', lineno: 7 });
  assert.ok(sent.some(m => m.type === 'log' && m.text === 'Page error: boom (https://h/yt-potoken.js:7)'));
  assert.ok(sent.every(m => m.from === 'yt-resolve'));
});

test('a log is only sent to the address that servers with password-protected logs have', async () => {
  const { FireLog, sandbox } = page();
  const asked = [];
  sandbox.AbortController = AbortController;
  sandbox.fetch = async url => { asked.push(url); return { ok: false, status: 404, json: async () => { throw new Error('not JSON'); } }; };
  const r = await FireLog.share('https://old.test', ['Fire-V-Player log']);
  assert.equal(r.ok, false);
  assert.deepEqual(asked, ['https://old.test/api/locked-logs']);
  // Not unencrypted either, except to this computer.
  assert.match((await FireLog.share('http://old.test:3000', [])).reason, /https/);
  assert.equal(asked.length, 1);
  await FireLog.share('http://localhost:3000', []);
  assert.equal(asked[1], 'http://localhost:3000/api/locked-logs');
});

test('a core.js loaded after an older one shares the log so far, to the protected address', async () => {
  const asked = [];
  const sandbox = { window: { location: { search: '' } }, console: quiet(), setTimeout, clearTimeout, URL, TextEncoder, AbortController, Date,
    fetch: async (url, init) => { asked.push([url, init.body]); return { ok: true, json: async () => ({ code: 'ABC2345' }) }; } };
  vm.createContext(sandbox);
  vm.runInContext("var FireLog = { lines: () => ['an earlier line'], listen() {}, share() { throw new Error('the old one'); } };", sandbox);
  vm.runInContext(read('core.js').replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n'), sandbox);
  const r = await vm.runInContext("FireLog.share('https://h', ['Top'])", sandbox);
  assert.equal(r.url, 'https://h/log/ABC2345');
  assert.equal(asked[0][0], 'https://h/api/locked-logs');
  assert.equal(asked[0][1], 'Top\n\nan earlier line');
});
