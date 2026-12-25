'use strict';
// Loads the page scripts (core.js, native-video.js) into a sandbox, for testing their handoffs
// without a world: the BS SDK, the browser and the server aren't there, so tests build objects
// from the classes' prototypes and set only the fields a method reads.
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const read = f => fs.readFileSync(path.join(__dirname, '..', 'public', f), 'utf8');

function load() {
  const window = { location: { search: '' }, MediaSources: null };
  const sandbox = {
    window, console, setTimeout, clearTimeout, setInterval, clearInterval, performance, URL, URLSearchParams,
    TextEncoder, TextDecoder, AbortController, Date, Math, JSON, Promise, Map, Set
  };
  sandbox.globalThis = sandbox;
  vm.createContext(sandbox);
  // Their Node exports are skipped: the sandbox has no `process`.
  vm.runInContext(read('commands.js'), sandbox, { filename: 'commands.js' });
  vm.runInContext(read('media-sources.js'), sandbox, { filename: 'media-sources.js' });
  window.MediaSources = vm.runInContext('MediaSources', sandbox);
  vm.runInContext(read('native-video.js'), sandbox, { filename: 'native-video.js' });
  // Without the line that starts the player on the page.
  vm.runInContext(read('core.js').replace(/\nwindow\.videoPlayerCore = new Core\(\);[\s\S]*$/, '\n'), sandbox, { filename: 'core.js' });
  return {
    sandbox,
    Commands: vm.runInContext('Commands', sandbox),
    MediaSources: window.MediaSources,
    Core: vm.runInContext('Core', sandbox),
    FireNativeScreen: vm.runInContext('FireNativeScreen', sandbox),
    // The class Core makes its native screens with (a stand-in, in tests that make them).
    setScreenClass(C) { sandbox.FireNativeScreen = C; }
  };
}

// The player page's class (player.js makes it once base-player.js has loaded), not started.
// `timers` ({ setTimeout, clearTimeout }) replaces the page's own, for a test that runs them itself.
function loadPlayer(timers = {}) {
  const script = { src: 'https://player.test/player.js', setAttribute() {}, addEventListener(type, f) { script.loaded = f; } };
  const window = { location: { search: '' } };
  const sandbox = {
    window, console, setTimeout, clearTimeout, setInterval, clearInterval, URL, URLSearchParams, location: window.location,
    document: { hidden: false, currentScript: script, createElement: () => script, body: { appendChild() {} } },
    BasePlayer: class {}, YT: { PlayerState: { UNSTARTED: -1, ENDED: 0, PLAYING: 1, PAUSED: 2, BUFFERING: 3, CUED: 5 } },
    ...timers
  };
  vm.createContext(sandbox);
  vm.runInContext(read('commands.js'), sandbox, { filename: 'commands.js' });
  const start = 'window.playerInstance = new Player();';
  const source = read('player.js');
  if (!source.includes(start)) throw new Error('player.js no longer starts its player as loadPlayer expects');
  vm.runInContext(source.replace(start, 'window.Player = Player;'), sandbox, { filename: 'player.js' });
  script.loaded();
  return { Player: window.Player, Commands: vm.runInContext('Commands', sandbox), YT: sandbox.YT };
}

module.exports = { load, loadPlayer };
