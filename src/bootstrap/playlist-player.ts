// Unified launcher and coordinator for playlist and karaoke modes (public/playlist-player.js).
// Waits for Banter/Unity environment readiness, dynamically loads BasePlayer,
// resolves space admin mode overrides, binds WebSockets, and configures in-world screens.

import {
  installOpenPlaylist,
  markPlayerStartEnded,
  markPlayerStarting,
  markPlaylistReady,
  TOASTIFY_URL
} from '../shared';
import type {
  LaunchedPlayerCore,
  LaunchedPlayerInstance,
  PlayerMode,
  PlayerScriptSource
} from './types';

function initPlaylistPlayer(): void {
  const FVP = (window.FireVPlayer = window.FireVPlayer || {});
  installOpenPlaylist();
  if (FVP.startPlaylistPlayer) return;

  /**
   * Waits for the Banter SDK and Unity scene to finish initialization.
   * Resolves immediately if already loaded or after a 30s timeout fallback for non-Banter browsers.
   */
  FVP.waitForBanter = (label: string): Promise<void> => new Promise(resolve => {
    let done = false;
    const finish = (): void => { if (!done) { done = true; resolve(); } };
    const fallbackTimeout = setTimeout(() => {
      console.warn(`Vidya (${label}): bs-loaded/unity-loaded timed out after 30s. Assuming non-Banter context.`);
      finish();
    }, 30000);

    const init = (): void => {
      console.log('VIDYA: INIT');
      try {
        const banterScene = (BS.Scene || BS.BanterScene)!.GetInstance()!;
        clearTimeout(fallbackTimeout);
        if (banterScene.unityLoaded) {
          console.log('VIDYA: UNITY LOADED');
          finish();
        } else {
          banterScene.On!('unity-loaded', finish);
        }
      } catch (e) {
        console.error('Vidya: Banter detection failed, continuing without it.', e);
        clearTimeout(fallbackTimeout);
        finish();
      }
    };

    if (window.BS) init();
    else window.addEventListener('bs-loaded', init);
  });

  /**
   * Loads an external script file into the document head/body.
   */
  FVP.loadScript = (src: string): Promise<boolean> => new Promise(resolve => {
    const s = document.createElement('script');
    s.setAttribute('src', src);
    s.addEventListener('load', () => resolve(true), false);
    s.addEventListener('error', () => { console.error(`Vidya: failed to load ${src}`); resolve(false); }, false);
    document.body.appendChild(s);
  });

  // Only one player (of either mode) runs on a page.
  const running = (): unknown => window.playlistPlayerInstance || window.karaokePlayerInstance;

  /**
   * Starts a video player in the specified mode ('playlist' or 'karaoke').
   * Prevents concurrent player instances on the same page.
   */
  FVP.startPlayer = async (source: PlayerScriptSource, mode?: PlayerMode | string): Promise<LaunchedPlayerInstance | undefined> => {
    const resolvedMode: PlayerMode = mode === 'karaoke' ? 'karaoke' : 'playlist';
    if (running() || FVP.playerStarting) {
      console.warn('Vidya: a player is already running on this page. Only one is supported.');
      return;
    }
    FVP.playerStarting = true;
    markPlayerStarting(true);
    let started: LaunchedPlayerInstance | undefined;
    try {
      started = await startPlayer(source, resolvedMode);
      return started;
    } finally {
      // A failed start can be retried; a successful one is guarded by running().
      FVP.playerStarting = false;
      if (!started) markPlayerStartEnded();
    }
  };

  /** Launches a player in Playlist mode (see startPlayer). */
  FVP.startPlaylistPlayer = (source: PlayerScriptSource) => FVP.startPlayer!(source, 'playlist');
  /** Launches a player in Karaoke mode (see startPlayer). */
  FVP.startKaraokePlayer = (source: PlayerScriptSource) => FVP.startPlayer!(source, 'karaoke');

  /** Has the browser fetch what every start loads (see preloadScripts in build-loader.ts), and what only a world needs once it is one. */
  const preloadPlayer = (source: PlayerScriptSource, origin: string): void => {
    if (!FVP.preloadScripts) return;
    const own = (names: string[]): void => FVP.preloadScripts!(names.map(name => `${origin}/${name}.js`));
    own(['config', 'core', 'commands', 'media-sources', 'native-video']);
    if (typeof Toastify === 'undefined') FVP.preloadScripts([TOASTIFY_URL], false);
    const world = (): void => {
      // (The setting's default is in core/params-read.ts.)
      const youtube = String(source.getAttribute('youtube-native') || !!source.snippet).toLowerCase() === 'true';
      own([...(youtube ? ['youtube-native'] : []), 'i18n', 'playlist-panel']);
    };
    if (window.BS) world();
    else window.addEventListener('bs-loaded', world, { once: true });
  };

  /**
   * Internal routine setting up the specialized Player class extending BasePlayer.
   */
  const startPlayer = async (source: PlayerScriptSource, defaultMode: PlayerMode): Promise<LaunchedPlayerInstance | undefined> => {
    const origin = new URL(source.src).origin;
    // The scripts are fetched while the scene loads, which takes longer.
    const scene = FVP.waitForBanter!(defaultMode);

    if (typeof BasePlayer === 'undefined') {
      // By an address no browser has kept, so it's this build's: base-player.js then loads the
      // rest by addresses with this build in them (see FireVPlayer.loadOwnScript there).
      const loaded = await FVP.loadScript!(`${origin}/base-player.js?r=${Date.now()}`);
      if (!loaded || typeof BasePlayer === 'undefined') {
        console.error(`Vidya: could not load ${origin}/base-player.js, so the ${defaultMode} player can't start.`);
        return;
      }
    }
    preloadPlayer(source, origin);
    await scene;

    const Player = class extends BasePlayer implements LaunchedPlayerInstance {
      declare core: LaunchedPlayerCore;
      ready: Promise<void>;

      constructor() {
        super(source);
        this.ready = this.init().catch((e: unknown) => {
          // Removed while starting (Core.init): not a failure.
          if (e && typeof e === 'object' && (e as { cancelled?: unknown }).cancelled) {
            console.log(`Vidya: ${defaultMode} player removed before it finished starting.`);
          } else {
            console.error(`Vidya: ${defaultMode} player failed to start.`, e);
          }
        });
      }

      async init(): Promise<void> {
        try {
          // Run the common initialization sequence from BasePlayer.
          await super.init();
          const core = this.core;
          core.defaultMode = defaultMode;
          core.modeOverride = await core.loadModeOverride();
          const mode: PlayerMode = core.modeOverride || defaultMode;
          const karaoke = mode === 'karaoke';
          core.isKaraoke = karaoke;
          if (core.modeOverride && core.modeOverride !== defaultMode) {
            console.log(`Vidya: a space admin set ${mode} mode, so starting in that instead of ${defaultMode}.`);
          }

          await core.setupWebsocket('space', d => core.parseMessage(d), () => {
            core.sendMessage({
              path: 'instance',
              data: core.params.instance,
              u: window.user,
              untrusted: core.allowUntrusted === true,
              mature: core.allowMature === true,
              legacy: core.params['legacy-instance'] || undefined,
              readyDelay: core.params['ready-delay'] as string | undefined,
              // How long the room keeps in-world changes once everyone has gone (server/app.js resetAfterMs).
              resetAfter: (core.params['playlist-reset-after'] as string | undefined) || ''
            });
            // The current mode, which may have changed since the player started. Not while the
            // instance is unknown (see Core._switchMode): it may be a private instance's.
            if (!core.instanceRoomUnknown) core.sendMessage({ path: Commands.SET_INSTANCE_MODE, data: core.getMode() });
          });
          // Pass the mode to the player iframe so it knows which skip time to use.
          const proto = this.core.hostProtocol || (this.core.hostUrl.startsWith('localhost') || this.core.hostUrl.startsWith('127.0.0.1') ? 'http' : 'https');
          const url = `${proto}://${this.core.hostUrl}/?youtube=${encodeURIComponent(String(this.core.params.youtube))}&start=${this.core.params.start}&playlist=${encodeURIComponent(String(this.core.params.playlist))}&mute=${this.core.params.mute}&volume=${this.core.tempVolume}&instance=${encodeURIComponent(String(this.core.params.instance))}&legacy-instance=${encodeURIComponent(String(this.core.params['legacy-instance'] || ''))}${this.core.worldRoomQuery()}&user=${window.user!.id}-_-${encodeURIComponent(String(window.user!.name))}&mode=${mode}&captions=${core.loadCaptionsPref()}&untrusted-links=${core.allowUntrusted === true}&mature-links=${core.allowMature === true}&screen-debug=${core.params['screen-debug'] === 'true'}&spatial-toasts=${core.params['spatial-toasts'] !== 'false'}`;
          // This viewer's own screen resolution, if they picked one in the panel.
          core.loadResolutionPref();
          // Files play on the world's own video player instead of the browser (native-video.js).
          await core.setupScript(null, 'media-sources');
          await core.setupScript(null, 'native-video');
          // And YouTube, looked up by each viewer's own device (youtube-native.js), where the
          // youtube-native setting is on. It's optional, so a stalled load doesn't hold the screen up
          // past 20 s (as for tubi-native.js); arriving later, it's used from then on.
          // (Only in a world: a flat browser has no world video player to use it.)
          if (String(core.params['youtube-native']).toLowerCase() === 'true' && core.inWorld()) {
            let timer: ReturnType<typeof setTimeout> | undefined;
            await Promise.race([
              core.setupScript(null, 'youtube-native'),
              new Promise<void>(resolve => { timer = setTimeout(resolve, 20000); })
            ]);
            clearTimeout(timer);
          }
          await this.core.setupBrowserElement(url);
          if (karaoke) {
            try { await this.core.setupJoinLeaveButton(); }
            catch (e) { console.error('Vidya: could not create the Singers button.', e); }
          }

          if (this.core.shouldUsePlaylistPanel()) {
            await this.core.setupPlaylistPanel();
          }
          // An admin may have changed the mode while this was starting, so check once more.
          core.watchModeOverride();
          // (The local copy can still be empty here, so an empty one changes nothing.)
          const latest = core.readModeOverride();
          if (latest && latest !== core.modeOverride) {
            core.modeOverride = latest;
            await core.switchMode(latest || defaultMode); // this player only
          }
          markPlaylistReady(this.core, true);
          // Couldn't read the space state at the start: keep trying in the background.
          if (!core.modeStateRead) core.retryModeOverride().catch(e => console.warn('[Core] Could not read the mode:', e));
        } finally {
          markPlayerStartEnded();
        }
      }
    };
    const instance = new Player();
    if (defaultMode === 'karaoke') window.karaokePlayerInstance = instance;
    else window.playlistPlayerInstance = instance;
    return instance;
  };
}

initPlaylistPlayer();
