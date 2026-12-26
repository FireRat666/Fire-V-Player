/**
 * @fileoverview Base player bootstrap class for loading configuration, core runtime,
 * and initializing in-world widgets or standalone players.
 * @module public/base-player
 */

// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['base-player'] = '__FVP_BUILD__';

// Loading the player's own scripts so that a browser can't mix builds. Banter's browsers can keep a
// script and hand it out again even though the server asks them to check back each time, so a
// page could get core.js from one build and playlist-panel.js from another, which breaks in odd
// ways ("this.core.youtubeTracks is not a function"). Each script says which build it's from (the
// line at its top). This file is always loaded by an address with the time in it (see
// playlist-player.js, player.js), so nothing has kept it and its build is this page's build.
(() => {
  const FVP = window.FireVPlayer = window.FireVPlayer || {};
  /** Whether a build mark is a real build: not empty, and not the mark itself (a file the server didn't stamp, as in tests). */
  FVP.realBuild = b => typeof b === 'string' && b !== '' && b.indexOf('__FVP') === -1;
  const own = FVP.builds && FVP.builds['base-player'];
  if (FVP.realBuild(own)) FVP.build = own;

  /**
   * Notes a script that is still from another build after loading it again, for the warning the
   * viewer gets (Core.warnStaleFiles, and the panel's own check).
   * @param {string} name - The script's name in FVP.builds.
   * @param {string} [build] - The build it came from, if it says.
   */
  FVP.addStaleFile = (name, build) => {
    const list = FVP.staleFiles = FVP.staleFiles || [];
    if (list.some(x => x.name === name)) return;
    list.push({ name, build: build || '' });
    console.error(`Vidya: ${name}.js is still from ${build ? `build ${build}` : 'an older build'}, not ${FVP.build}: this device keeps handing out an old copy, so parts of the player may not work.`);
  };

  /**
   * Loads one of the player's own scripts by an address with this page's build in it (?v=), which
   * no browser has kept from another build. A script that still says it's from another build is
   * loaded once more by an address with the time in it (&r=), and if it's still from another
   * build it goes in FVP.staleFiles.
   * @param {string} url - The script's address, with no query.
   * @param {string} name - Its name in FVP.builds (its file name without .js).
   * @param {{attrs: Object, check: boolean, track: function(HTMLScriptElement)}} [options] -
   *   Attributes to put on the script element; check: false for a script that can't run twice,
   *   which is only loaded by the address with the build; track is given each element made.
   * @returns {Promise<boolean>} Whether it loaded.
   */
  FVP.loadOwnScript = async (url, name, { attrs, check = true, track } = {}) => {
    const build = FVP.realBuild(FVP.build) ? FVP.build : '';
    const builds = FVP.builds = FVP.builds || {};
    const load = fresh => new Promise(resolve => {
      const query = [build && `v=${encodeURIComponent(build)}`, fresh && `r=${Date.now()}`].filter(Boolean).join('&');
      const s = document.createElement('script');
      s.setAttribute('src', query ? `${url}?${query}` : url);
      if (attrs) Object.keys(attrs).forEach(k => s.setAttribute(k, attrs[k]));
      s.addEventListener('load', () => resolve(true), false);
      s.addEventListener('error', () => resolve(false), false);
      if (track) track(s);
      document.body.appendChild(s);
    });
    // Its mark goes first, so a copy from before builds were marked (which sets none) shows.
    if (check) delete builds[name];
    if (!(await load(false))) return false;
    // Up to date now: an earlier note that it wasn't (an earlier load of it) goes.
    const fresh = () => { if (FVP.staleFiles) FVP.staleFiles = FVP.staleFiles.filter(x => x.name !== name); return true; };
    if (!check || !build) return true;
    if (builds[name] === build) return fresh();
    const first = builds[name];
    console.warn(`Vidya: ${name}.js came from ${first ? `build ${first}` : 'an older build'}, not ${build}, so it's loaded again.`);
    delete builds[name];
    const again = await load(true);
    if (builds[name] === build) {
      console.log(`Vidya: ${name}.js is from build ${build} now.`);
      return fresh();
    }
    // Not loaded again: the first copy is still the one here. One that loaded without a mark is older than marks.
    if (!again && first !== undefined) builds[name] = first;
    FVP.addStaleFile(name, builds[name]);
    return true;
  };
})();

/**
 * Abstract foundation class for specialized players (e.g. PlaylistPlayer, KaraokePlayer).
 * Handles host URL resolution, protocol determination, script injection, and core initialization.
 * @class BasePlayer
 */
var BasePlayer = class {
  /**
   * Constructs a BasePlayer instance.
   * @param {HTMLScriptElement} currentScript - The DOM script element that loaded the specialized player.
   */
  constructor(currentScript) {
    // The 'currentScript' is passed in from the child class (e.g., PlaylistPlayer)
    // because document.currentScript would be null for this dynamically loaded script.
    /** @type {HTMLScriptElement} */
    this.currentScript = currentScript;
  }

  /**
   * Resolves the authoritative backend host URL from APP_CONFIG or script origin.
   * @returns {string} Sanitized host domain (e.g. "localhost:3000" or "vidya.firer.at").
   */
  getHostUrl() {
    let host = window.APP_CONFIG ? window.APP_CONFIG.HOST_URL : '';
    if (window.APP_CONFIG && typeof window.APP_CONFIG.resolveHostUrl === 'function') {
      host = window.APP_CONFIG.resolveHostUrl(host);
    } else if (Array.isArray(host)) {
      let currentScriptHost = '';
      if (this.currentScript && this.currentScript.src) {
        try {
          currentScriptHost = new URL(this.currentScript.src).host;
        } catch (_) {}
      }
      const clean = h => String(h).replace(/^[a-zA-Z]+:\/\//, '').replace(/\/+$/, '').trim();
      host = host.find(h => clean(h) === currentScriptHost) || host[0];
    }
    if (typeof host === 'string') {
      host = host.replace(/^[a-zA-Z]+:\/\//, '').replace(/\/+$/, '').trim();
    }
    return host;
  }

  /**
   * Determines the network protocol ('http' or 'https') for connecting to the host.
   * @param {string} [host] - Optional target host to test for localhost / IP.
   * @returns {'http'|'https'} The resolved protocol without colon.
   */
  getProtocol(host) {
    const targetHost = host || this.getHostUrl();
    if (this.currentScript && this.currentScript.src) {
      try {
        const scriptProto = new URL(this.currentScript.src).protocol;
        if (scriptProto === 'http:' || scriptProto === 'https:') {
          return scriptProto.replace(':', '');
        }
      } catch (_) {}
    }
    if (targetHost && (targetHost.startsWith('localhost') || targetHost.startsWith('127.0.0.1'))) {
      return 'http';
    }
    if (typeof location !== 'undefined' && location.protocol === 'http:') {
      return 'http';
    }
    return 'https';
  }

  /**
   * Executes the common bootstrapping sequence: loads config, injects core.js,
   * configures parameters, and initiates core engine.
   * @returns {Promise<void>}
   */
  async init() {
    // This is the common initialization sequence shared by all player types.
    await this.setupConfigScript();
    const hostUrl = this.getHostUrl();
    if (window.APP_CONFIG) {
      window.APP_CONFIG.HOST_URL = hostUrl;
    }
    await this.setupCoreScript();
    if (!window.videoPlayerCore) throw new Error('core.js did not load.');
    this.core = window.videoPlayerCore;
    this.core.hostUrl = hostUrl;
    this.core.hostProtocol = this.getProtocol(hostUrl);
    this.core.parseParams(this.currentScript);
    await this.core.setupCommandsScript();
    await this.core.init();
  }

  /**
   * Injects the `core.js` engine script element into the document.
   * @returns {Promise<boolean>} Resolves when core script has loaded (true) or failed to (false).
   */
  setupCoreScript() {
    const host = this.getHostUrl();
    const proto = this.getProtocol(host);
    return window.FireVPlayer.loadOwnScript(`${proto}://${host}/core.js`, 'core');
  }

  /**
   * Injects the `config.js` script element into the document.
   * @returns {Promise<boolean>} Resolves when the configuration script has loaded (true) or failed to (false).
   */
  setupConfigScript() {
    const currentScriptUrl = new URL(this.currentScript.src);
    return window.FireVPlayer.loadOwnScript(`${currentScriptUrl.origin}/config.js`, 'config');
  }
};