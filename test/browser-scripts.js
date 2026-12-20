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

module.exports = { load };
