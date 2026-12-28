// In-world button rows under the screen, Playlist/Singers button & panel launch,
// karaoke Singers button & stage trigger box, volume/mute/skip controls, and 2D search overlay.

import type { BSGameObject, BSVector3, SingerItem } from '../shared';
import {
  LAYER_TRIGGER,
  LAYER_UI,
  VOLUME_SAME_PRESS_MS,
  VOLUME_STEPS_DOWN,
  VOLUME_STEPS_UP,
  VOLUME_STREAK_MS
} from './constants';
import type { ButtonRowResult, CoreState, SwapButtonState, TimerHandle } from './types';
import { volumeShare } from './world';

// Where each button in the row under the screen goes (x, in the row's own metres). With the
// optional Reload and Play/Pause buttons turned off it's the original row. Play/Pause comes first
// in its group, so for everyone but the host (who alone sees it) it's just a wider gap.
// unity/Editor/FireVPlayerSnippetPreview.cs draws the same layout.
export function screenButtonLayout(core: CoreState): Record<string, number> {
  const playPause = core.params['play-pause-button'] !== 'false';
  const reload = core.params['reload-button'] !== 'false';
  if (!playPause && !reload) {
    return { Playlist: -0.633, SkipBack: -0.332, SkipForward: -0.081, Mute: 0.23, VolumeDown: 0.471, VolumeUp: 0.693 };
  }
  const groups = [
    ['Playlist', reload && 'Reload'],
    [playPause && 'PlayPause', 'SkipBack', 'SkipForward'],
    ['Mute', 'VolumeDown', 'VolumeUp']
  ].map(g => g.filter((item): item is string => Boolean(item)));
  const STEP = 0.24;
  const GAP = 0.31;
  const CENTRE = 0.03; // the original row's middle
  const layout: Record<string, number> = {};
  let x = 0;
  groups.forEach((group, i) => {
    if (i) x += GAP - STEP;
    group.forEach(name => {
      layout[name] = x;
      x += STEP;
    });
  });
  const shift = CENTRE - (x - STEP) / 2;
  Object.keys(layout).forEach(name => {
    layout[name] = Math.round((layout[name] + shift) * 1000) / 1000;
  });
  return layout;
}

// The row of buttons under the screen: Playlist (Singers), Reload, Play/Pause (host), skip
// back/forward, mute, volume.
export async function setupBrowserUi(core: CoreState): Promise<void> {
  const p = core.params;
  const screenPos = core.vec3(p.position, [0, 0, 0]);
  const yScale = core.vec3(p.scale, [1, 1, 1])[1];
  const under: [number, number, number] = [screenPos[0], screenPos[1] - yScale * 0.335, screenPos[2]];
  const position =
    p['button-position'] === '0 0 0' && !core.positionIsSet('button-position') ? under : core.vec3(p['button-position'], under);
  const rotation = core.vec3(p['button-rotation'] === '0 0 0' ? p.rotation : p['button-rotation'], [0, 0, 0]);
  // Kept (in Unity values) to work out where the Singers button is.
  core.buttonsTransform = {
    position: core.toUnityPos(position),
    rotation: core.toUnityEuler(rotation),
    scale: core.toVector3(core.vec3(p['button-scale'], [1, 1, 1]))
  };
  core.playlistContainer = await core.makeObject('FireVPlayer_Buttons', core.buttonsTransform);
  const row = await core.fillButtonRow(core.playlistContainer);
  core.playlistButtonHolder = row.playlistHolder;
  core.playlistButtonText = row.playlistLabel;
  core.playlistLabelKaraoke = row.labelKaraoke;
  core.muteButton = row.muteButton;
  core.playPauseButton = row.playPauseButton;
  // More copies of the row (button-2-position, button-3-position, ...; see parseParams), each
  // with its own place, doing the same as the first.
  core.extraButtonRows = [];
  for (const n of core.extraButtonRowNumbers || []) {
    try {
      const rot = p[`button-${n}-rotation`];
      const container = await core.makeObject(`FireVPlayer_Buttons${n}`, {
        position: core.toUnityPos(core.vec3(p[`button-${n}-position`], under)),
        rotation: core.toUnityEuler(core.vec3(!rot || rot === '0 0 0' ? p.rotation : rot, [0, 0, 0])),
        scale: core.toVector3(core.vec3(p[`button-${n}-scale`], [1, 1, 1]))
      });
      core.extraButtonRows.push({ container, ...(await core.fillButtonRow(container, n)) });
    } catch (e) {
      console.error(`[Core] Could not create button row ${n}:`, e);
    }
  }
  // The mode may have changed while the rows were being made, after a row's label was: every
  // row's label to the mode's now (setPlaylistLabel skips a row it doesn't know yet).
  const labelled = [row, ...core.extraButtonRows].filter(r => r.playlistHolder);
  if (labelled.some(r => r.labelKaraoke !== !!core.isKaraoke)) {
    core.setPlaylistLabel(!!core.isKaraoke).catch(e => console.error('[Core] Could not change the Playlist button label:', e));
  }
  core.updateScreenButtons();
}

// Puts the row's buttons in `container` (see setupBrowserUi). `n` tells a copy's objects apart.
export async function fillButtonRow(core: CoreState, container: BSGameObject, n: string | number = ''): Promise<ButtonRowResult> {
  const layout = core.screenButtonLayout();
  const labelKaraoke = !!core.isKaraoke; // the label setupPlaylistButton gives it
  const playlist = core.hasPlaylistButton(n)
    ? await core.setupPlaylistButton(container, n)
    : { holder: null, label: null };
  await core.setupVolButton(true, container, n);
  await core.setupVolButton(false, container, n);
  const muteButton = await core.setupMuteButton(container, n);
  await core.setupSkipButton(true, container, n);
  await core.setupSkipButton(false, container, n);
  if (layout.Reload !== undefined) {
    await core.setupButton(
      container,
      `Reload${n}`,
      layout.Reload,
      core.params['data-reload-icon-url'] as string | undefined,
      () => core.reloadScreen()
    );
  }
  let playPauseButton: SwapButtonState | null = null;
  if (layout.PlayPause !== undefined) {
    playPauseButton = await core.setupSwapButton(
      container,
      `ButtonPlayPause${n}`,
      new BS.Vector3(layout.PlayPause, 0, 0),
      {
        pause: core.params['data-pause-icon-url'] as string | undefined,
        play: core.params['data-play-icon-url'] as string | undefined
      },
      () => core.sendMessage({ path: Commands.TOGGLE_PAUSE })
    );
  }
  return {
    playlistHolder: playlist.holder,
    playlistLabel: playlist.label,
    labelKaraoke,
    muteButton,
    playPauseButton
  };
}

// Whether row `n` (empty: the first) has the Playlist button (button-playlist, button-N-playlist).
export function hasPlaylistButton(core: CoreState, n: string | number = ''): boolean {
  return core.params[n ? `button-${n}-playlist` : 'button-playlist'] !== 'false';
}

// A button with a picture for each state (see showSwapButton). Each picture is its own icon
// button, and only the one for the current state is active, so it's the one seen and clicked.
// Null when `alive` (see makeIconButton) says it's no longer wanted.
export async function setupSwapButton(
  core: CoreState,
  parent: BSGameObject,
  name: string,
  position: BSVector3,
  icons: Record<string, string | undefined>,
  callback: () => void,
  size: number = 0.2,
  alive?: () => boolean
): Promise<SwapButtonState | null> {
  const holder = await core.makeObject(`FireVPlayer_${name}`, { parent, position });
  if (alive && !alive()) return null;
  const button: SwapButtonState = { holder, icons: {}, state: null, shown: true };
  for (const state of Object.keys(icons)) {
    const go = await core.makeIconButton(
      `FireVPlayer_${name}_${state}`,
      holder,
      new BS.Vector3(0, 0, 0),
      size,
      icons[state],
      callback,
      undefined,
      alive
    );
    if (alive && !alive()) return null;
    button.icons[state] = go;
    core.setActive(go, false);
  }
  const group = Object.values(button.icons);
  group.forEach(go => {
    go.fvpPressGroup = group;
  });
  return button;
}

// Shows the picture for `state`, or hides the whole button when `shown` is false.
export function showSwapButton(
  core: CoreState,
  button: SwapButtonState | null | undefined,
  state: string,
  shown: boolean = true
): void {
  if (!button) return;
  if (button.shown !== shown) {
    button.shown = shown;
    core.setActive(button.holder, shown);
  }
  if (button.state === state) return;
  button.state = state;
  Object.keys(button.icons).forEach(key => core.setActive(button.icons[key], key === state));
}

export function isHost(core: CoreState): boolean {
  const p = core.player;
  return !!(p && p.host && window.user && p.host.id === window.user.id);
}

// The Mute button shows Unmute while muted, and Play/Pause shows what pressing it does, only to the host.
export function updateScreenButtons(core: CoreState): void {
  const mute = core.params.mute === 'true' ? 'unmute' : 'mute';
  const p = core.player;
  const play = p && p.paused ? 'play' : 'pause';
  const host = core.isHost();
  core.showSwapButton(core.muteButton, mute);
  core.showSwapButton(core.handMuteButton, mute);
  core.updateHandVolume();
  core.showSwapButton(core.playPauseButton, play, host);
  (core.extraButtonRows || []).forEach(row => {
    core.showSwapButton(row.muteButton, mute);
    core.showSwapButton(row.playPauseButton, play, host);
  });
}

// One of the buttons under the screen, with an optional label below it.
export async function setupButton(
  core: CoreState,
  playlistContainer: BSGameObject,
  name: string,
  xOffset: number,
  iconUrl: string | undefined,
  callback: () => void,
  text?: string
): Promise<{ holder: BSGameObject; label: BSGameObject | null }> {
  const holder = await core.makeObject(`FireVPlayer_Button${name}`, {
    parent: playlistContainer,
    position: new BS.Vector3(xOffset, 0, 0)
  });
  await core.makeIconButton(`FireVPlayer_Button${name}Icon`, holder, new BS.Vector3(0, 0, 0), 0.2, iconUrl, callback);
  // Just in front of the icon (toward -Z, the side it's seen from), below it.
  const label = text ? await core.makeButtonLabel(name, holder, text) : null;
  return { holder, label };
}

/** Sets up the in-world 3D Playlist/Singers button under the video screen. */
export async function setupPlaylistButton(
  core: CoreState,
  playlistContainer: BSGameObject,
  n: string | number = ''
): Promise<{ holder: BSGameObject; label: BSGameObject | null }> {
  const playlistIconUrl = core.params['data-playlist-icon-url'] as string | undefined;
  // Use the isKaraoke flag to provide a context-specific text label
  const buttonText = core.isKaraoke ? 'Singers' : 'Playlist';
  // Its holder and label are kept (by setupBrowserUi) so the label can follow a mode change.
  return core.setupButton(
    playlistContainer,
    `Playlist${n}`,
    core.screenButtonLayout().Playlist,
    playlistIconUrl,
    () => core.openPlaylist(n ? `row${n}` : undefined),
    buttonText
  );
}

// The label under a button, as a picture (assets/<text>Label.png).
export function makeButtonLabel(core: CoreState, name: string, holder: BSGameObject, text: string): Promise<BSGameObject> {
  return core.makeImage(
    `FireVPlayer_Button${name}Text`,
    holder,
    new BS.Vector3(0, -0.15, -0.005),
    0.32,
    0.08,
    core.assetUrl(`${text}Label.png`)
  );
}

// Swaps the Playlist button's label for the mode's (Playlist or Singers), on every row.
// A row without the button (button-playlist="false", button-N-playlist) is skipped.
export async function setPlaylistLabel(core: CoreState, karaoke: boolean): Promise<void> {
  if (!core.playlistContainer) return;
  const token = (core.playlistLabelToken = {});
  const text = karaoke ? 'Singers' : 'Playlist';
  if (core.playlistButtonHolder) {
    const old = core.playlistButtonText;
    const label = await core.makeButtonLabel('Playlist', core.playlistButtonHolder, text);
    if (token !== core.playlistLabelToken || !core.playlistButtonHolder) {
      core.destroyObject(label);
      return;
    }
    core.playlistButtonText = label;
    core.playlistLabelKaraoke = !!karaoke;
    core.destroyObject(old);
  }
  for (const row of core.extraButtonRows || []) {
    if (!row.playlistHolder) continue;
    const was = row.playlistLabel;
    const made = await core.makeButtonLabel('Playlist', row.playlistHolder, text);
    if (token !== core.playlistLabelToken || !core.extraButtonRows || !core.extraButtonRows.includes(row)) {
      core.destroyObject(made);
      return;
    }
    row.playlistLabel = made;
    row.labelKaraoke = !!karaoke;
    core.destroyObject(was);
  }
}

export function setupVolButton(
  core: CoreState,
  isUp: boolean,
  playlistContainer: BSGameObject,
  n: string | number = ''
): Promise<{ holder: BSGameObject; label: BSGameObject | null }> {
  const volIconUrl = (isUp ? core.params['data-vol-up-icon-url'] : core.params['data-vol-down-icon-url']) as string | undefined;
  const name = isUp ? 'VolumeUp' : 'VolumeDown';
  return core.setupButton(playlistContainer, `${name}${n}`, core.screenButtonLayout()[name], volIconUrl, () =>
    core.volume(isUp)
  );
}

export function setupSkipButton(
  core: CoreState,
  isBack: boolean,
  playlistContainer: BSGameObject,
  n: string | number = ''
): Promise<{ holder: BSGameObject; label: BSGameObject | null }> {
  const skipIconUrl = (isBack ? core.params['data-skip-backward-icon-url'] : core.params['data-skip-forward-icon-url']) as
    | string
    | undefined;
  const name = isBack ? 'SkipBack' : 'SkipForward';
  return core.setupButton(playlistContainer, `${name}${n}`, core.screenButtonLayout()[name], skipIconUrl, () =>
    isBack ? core.back() : core.forward()
  );
}

export function setupMuteButton(
  core: CoreState,
  playlistContainer: BSGameObject,
  n: string | number = ''
): Promise<SwapButtonState | null> {
  return core.setupSwapButton(
    playlistContainer,
    `ButtonMute${n}`,
    new BS.Vector3(core.screenButtonLayout().Mute, 0, 0),
    {
      mute: core.params['data-mute-icon-url'] as string | undefined,
      unmute: core.params['data-unmute-icon-url'] as string | undefined
    },
    () => core.mute()
  );
}

// ---------------------------------------------------------------- playlist panel & page

/** Toggles or opens the playlist panel or web interface. */
export function openPlaylist(core: CoreState, where?: string): void {
  if (core.blocked) return;
  // Clicks can arrive twice in quick succession (pointer + trigger), so debounce.
  const now = Date.now();
  if (core._lastPlaylistToggle && now - core._lastPlaylistToggle < 600) return;
  core._lastPlaylistToggle = now;
  console.log(
    `[Core] Playlist button pressed (${core.playlistPanel ? 'toggling the in-world panel' : 'opening the menu page'}).`
  );

  // In-world UI Toolkit panel (new SDK), when one was set up for this player.
  if (core.playlistPanel) {
    core.playlistPanel.toggle(where);
    return;
  }
  core.openPlaylistPage();
}

export function getPlaylistPageUrl(core: CoreState): string {
  // Determine the mode ('karaoke' or 'playlist') based on the in-world script's setting.
  const mode = core.isKaraoke ? 'karaoke' : 'playlist';
  const playlistParam =
    (core.params.playlist ? `&playlist=${encodeURIComponent(core.params.playlist)}` : '') +
    (core.params.playlists ? `&playlists=${encodeURIComponent(core.params.playlists)}` : '');
  // Pass the mode as a URL parameter so the UI page knows its context.
  const proto = core.getProtocol();
  // The room's old code too, so the old room is copied even when this page joins first.
  const legacy = core.params['legacy-instance'] ? `&legacy-instance=${encodeURIComponent(core.params['legacy-instance'])}` : '';
  const user = window.user!;
  return `${proto}://${core.hostUrl}/${mode}/?instance=${encodeURIComponent(core.params.instance || '')}${legacy}${core.worldRoomQuery()}${playlistParam}&user=${user.id}-_-${encodeURIComponent(user.name || '')}&mode=${mode}&mature-links=${core.allowMature === true}&untrusted-links=${core.allowUntrusted === true}`;
}

// Opens the 2D playlist page in the client's menu browser.
export function openPlaylistPage(core: CoreState): boolean {
  if (!window.user || !window.user.id) {
    console.warn('[Core] openPlaylist called but window.user is not set. Skipping.');
    return false;
  }
  return core.openPage(core.getPlaylistPageUrl());
}

// Old Banter exposed a global window.openPage. Some clients have window.banter.openPage or the
// scene's OpenPage() instead.
export function openPage(core: CoreState, url: string): boolean {
  const shown = core.urlForLog(url);
  try {
    if (typeof window.openPage === 'function') {
      console.log('[Core] Opening page with window.openPage:', shown);
      window.openPage(url);
      return true;
    }
    if (window.banter && typeof window.banter.openPage === 'function') {
      console.log('[Core] Opening page with banter.openPage:', shown);
      window.banter.openPage(url);
      return true;
    }
    const scene = core.banterScene();
    if (scene && typeof scene.OpenPage === 'function') {
      console.log("[Core] Opening page with the scene's OpenPage:", shown);
      scene.OpenPage(url);
      return true;
    }
  } catch (e) {
    console.error('[Core] Failed to open page:', e);
    return false;
  }
  console.warn(`[Core] No openPage API available. Playlist URL: ${shown}`);
  return false;
}

// "panel" = in-world UI Toolkit panel, "page" = 2D menu browser page,
// "auto" = panel whenever the app has the UI system and its UI Kit (the panel is built from the
// kit's controls; an older app gets the page). (The SideQuest/Altspace client can define a
// window.openPage that doesn't open anything, so its presence doesn't mean the page works.)
export function shouldUsePlaylistPanel(core: CoreState): boolean {
  if (!window.isBanter) return false;
  const UIClass = window.BS && (BS.UI || BS.BanterUI);
  const hasKit = !!(UIClass && UIClass.prototype && typeof UIClass.prototype.CreateKitButton === 'function');
  const mode = String(core.params['playlist-ui'] || 'auto').toLowerCase();
  const use = mode === 'page' ? false : hasKit;
  console.log(
    `[Core] playlist-ui=${mode}, UI Kit ${hasKit ? 'found' : 'missing'}, window.openPage ${typeof window.openPage}: using the ${use ? 'in-world panel' : 'menu page'}.`
  );
  return use;
}

export async function setupPlaylistPanel(core: CoreState): Promise<void> {
  try {
    // The panel's translations (i18n.js), then the panel. Without i18n.js it stays in English,
    // and a load that never finishes doesn't hold the panel up for more than 8 seconds.
    if (typeof FvpI18n === 'undefined') {
      let timer: TimerHandle | undefined;
      const waited = await Promise.race([
        core.setupScript(null, 'i18n').then(() => true),
        new Promise<boolean>(resolve => {
          timer = setTimeout(() => resolve(false), 8000);
        })
      ]);
      clearTimeout(timer);
      if (!waited) console.warn('[Core] i18n.js took over 8s to load: the panel stays in English.');
    }
    if (core.destroyed) return; // cleaned up while waiting: make nothing new
    if (typeof FirePlaylistPanel === 'undefined') {
      await core.setupScript(null, 'playlist-panel');
      if (core.destroyed) return;
    }
    console.log('[Core] Creating the in-world playlist panel.');
    core.playlistPanel = new FirePlaylistPanel!(core);
    // Build in the background so the first click is quick. toggle() waits for it if needed.
    core.playlistPanel.build();
  } catch (e) {
    console.error('[Core] Could not create the in-world playlist panel, falling back to the page.', e);
    core.playlistPanel = null;
  }
}

// ---------------------------------------------------------------- karaoke Singers button & stage trigger

/**
 * Sets up karaoke's 3D in-world Singers button and optional trigger volume box.
 * Cleans up automatically on mode changes or teardown.
 */
export async function setupJoinLeaveButton(core: CoreState): Promise<void> {
  if (!core.playlistContainer || !core.inWorld()) return;
  core.removeJoinLeaveButton();
  // removeJoinLeaveButton() during the build replaces the token, and the build then cleans up.
  const token = (core.singerToken = {});
  const made: BSGameObject[] = (core.singerButtonElements = []);
  const alive = (): boolean => {
    if (token === core.singerToken) return true;
    made.forEach(go => core.destroyObject(go));
    return false;
  };
  const p = core.params;
  const world = p['singer-button-space'] === 'world';
  const position = core.toUnityPos(core.vec3(p['singer-button-position'], [0, 0, 0]));
  const rotation = core.toUnityEuler(core.vec3(p['singer-button-rotation'], [0, 0, 0]));
  const button = await core.makeObject('FireVPlayer_SingerButton', {
    parent: world ? null : core.playlistContainer,
    position,
    rotation,
    layer: LAYER_UI
  });
  made.push(button);
  if (!alive()) return;
  // A picture on each side, so it reads from either one. Each is tracked in `made` too: if the
  // button is removed while one is being made, it can end up with no parent, loose in the world.
  const url = core.assetUrl('SingersButton.png');
  const front = await core.makeImage('FireVPlayer_SingerButtonFront', button, new BS.Vector3(0, 0, -0.005), 1, 0.3, url, {
    made,
    layer: LAYER_UI
  });
  if (!alive()) return;
  const back = await core.makeImage('FireVPlayer_SingerButtonBack', button, new BS.Vector3(0, 0, 0.005), 1, 0.3, url, {
    made,
    layer: LAYER_UI,
    rotation: new BS.Vector3(0, 180, 0)
  });
  if (!alive()) return;
  await core.addColliderBox(button, new BS.Vector3(1, 0.3, 0.05), true);
  // Like the hand's Playlist button, it brings the panel to itself (just above it).
  button.On('click', () => {
    if (core.blocked) return;
    core.pressLook(front);
    core.pressLook(back);
    core.openPlaylist('singer');
  });
  // Where it is in the world, for the panel. Unity only reports a transform when it changes, so
  // a button that never moves is worked out from its settings (see PlaylistPanel.singerPose).
  core.singerLayout = { world, position, rotation, parent: core.buttonsTransform };
  core.watchSingerButton(button, token);

  const triggerEnter = p['box-trigger-enter-enabled'] === 'true';
  const triggerExit = p['box-trigger-exit-enabled'] === 'true';
  if (triggerEnter || triggerExit) {
    const boxTrigger = await core.makeObject('FireVPlayer_BoxTrigger', {
      parent: core.playlistContainer,
      position: core.toUnityPos(core.vec3(p['box-trigger-position'], [0, 0, 0])),
      rotation: core.toUnityEuler(core.vec3(p['box-trigger-rotation'], [0, 0, 0])),
      scale: core.toVector3(core.vec3(p['box-trigger-scale'], [1, 1, 1])),
      layer: LAYER_TRIGGER
    });
    made.push(boxTrigger);
    if (!alive()) return;
    await core.addColliderBox(boxTrigger, new BS.Vector3(1, 1, 1), true);
    // ColliderEvents sends the trigger's contacts to the page.
    if (core.modernSdk() && typeof BS.ColliderEvents === 'function') await core.addComponent(boxTrigger, new BS.ColliderEvents());
    else if (typeof BS.BanterColliderEvents === 'function') await core.addComponent(boxTrigger, new BS.BanterColliderEvents());
    if (!alive()) return;
    core.watchBoxTrigger(boxTrigger, triggerEnter, triggerExit);
  }
}

interface TriggerEventDetail {
  user?: { isLocal?: boolean; uid?: string };
  collider?: { id?: unknown; name?: unknown } | string | number;
  name?: unknown;
}

/** Monitors avatar body part contacts with the trigger volume to auto-start or stop karaoke. */
export function watchBoxTrigger(core: CoreState, boxTrigger: BSGameObject, triggerEnter: boolean, triggerExit: boolean): void {
  const inside = new Set<string>();
  const isLocal = (d: TriggerEventDetail | null | undefined): boolean => {
    const user = d && d.user;
    if (!user) return false;
    const scene = core.banterScene();
    return user.isLocal === true || !!(scene && scene.localUser && user.uid === scene.localUser.uid);
  };
  const part = (d: TriggerEventDetail): string => {
    const c = d.collider;
    return String(c && typeof c === 'object' ? c.id || c.name : c != null ? c : d.name);
  };
  let hasStarted = false;
  let hasStartedTimeout: TimerHandle | undefined;
  boxTrigger.On('trigger-enter', e => {
    const d = (e && e.detail) as TriggerEventDetail | undefined;
    if (!isLocal(d)) return;
    const wasOutside = inside.size === 0;
    inside.add(part(d!));
    if (!wasOutside) return;
    clearTimeout(hasStartedTimeout);
    // The next approved singer starts their song by stepping in, unless one is already playing.
    const next = core.nextSinger();
    if (triggerEnter && next && window.user && next.id === window.user.id && !hasStarted) {
      if (core.player && core.player.locked) {
        core.showToast('Player is locked! The host needs to unlock it first!');
      } else if (core.player && core.player.playlist && core.player.playlist.length) {
        core.showToast('Wait for the current song to finish!');
      } else {
        // The server starts the next singer's song and takes them off the queue.
        core.sendMessage({ path: Commands.PLAY_KARAOKE_TRACK });
        hasStarted = true;
      }
    }
  });
  boxTrigger.On('trigger-exit', e => {
    const d = (e && e.detail) as TriggerEventDetail | undefined;
    if (!isLocal(d)) return;
    inside.delete(part(d!));
    if (inside.size > 0) return;
    clearTimeout(hasStartedTimeout);
    hasStartedTimeout = setTimeout(() => {
      if (!hasStarted) return;
      hasStarted = false;
      if (!triggerExit) return;
      // Once started, the singer is off the queue and their song is the one playing: leaving
      // the stage stops it (the server stops a song when its singer removes themselves).
      const song = core.player && core.player.playlist && core.player.playlist[0];
      if (song && song.user && window.user && song.user.id === window.user.id) {
        core.sendMessage({ path: Commands.REMOVE_FROM_PLAYERS, data: window.user.id });
      }
    }, 5000);
  });
}

/** Tracks the world transform of the Singers button to position the playlist panel directly above it. */
export async function watchSingerButton(core: CoreState, button: BSGameObject, token: object): Promise<void> {
  const PN = BS.PN || BS.PropertyName;
  if (typeof button.WatchTransform !== 'function' || !PN) return;
  try {
    await button.WatchTransform([PN.position, PN.rotation], t => {
      if (token === core.singerToken && t && t.position) core.singerPose = { position: t.position, rotation: t.rotation };
    });
  } catch (e) {
    console.warn('[Core] Could not watch the Singers button:', e);
  }
}

/** Cleans up and destroys all GameObjects associated with the karaoke Singers button and trigger. */
export function removeJoinLeaveButton(core: CoreState): void {
  core.singerToken = null;
  core.singerPose = null;
  core.singerLayout = null;
  (core.singerButtonElements || []).forEach(go => core.destroyObject(go));
  core.singerButtonElements = [];
}

// Karaoke: the next singer in the queue whose song is approved (see karaokeHandler).
export function nextSinger(core: CoreState): SingerItem | null {
  const list = core.player && Array.isArray(core.player.players) ? core.player.players : [];
  return list.find(p => p.a !== false) || null;
}

// ---------------------------------------------------------------- volume, mute, skip controls

export function setVolume(core: CoreState, isUp: boolean, amount?: number): void {
  if (isUp) {
    core.params.volume += amount || 1;
    if (core.params.volume > 100) {
      core.params.volume = 100;
    }
  } else {
    core.params.volume -= amount || 3;
    if (core.params.volume < 0) {
      core.params.volume = 0;
    }
  }
}

// The volume this viewer hears: the setting, faded by their distance while `spatial` is on, and
// scaled by the world's script (setVolumeScale).
export function heardVolume(core: CoreState): number {
  const fade = core.fadesVolume() && Number.isFinite(core.spatialFade) ? (core.spatialFade as number) : 1;
  return Math.round(core.params.volume * fade * volumeShare().scale);
}

/**
 * For world scripts: scales the volume heard here, such as fading the music out as the viewer
 * leaves a room. It multiplies the viewer's volume and any distance fade, and leaves their volume
 * setting as it is. It applies to every player on the page, and to ones made later, until the page
 * reloads. It can be called every frame: the screen is only told when the volume changes.
 */
export function setVolumeScale(scale: number): void {
  if (typeof scale !== 'number' || !Number.isFinite(scale)) {
    console.warn('[Core] setVolumeScale needs a number from 0 to 1, so it was ignored.');
    return;
  }
  const share = volumeShare();
  share.used = true;
  share.scale = Math.max(0, Math.min(1, scale));
  share.cores.forEach(c => c.applyVolumeScale());
}

// Sends the screen the volume with the world's scale, when that changes it. A blocked viewer's
// stays full (see forceFullVolume); the scale is back with their next fade or volume change.
export function applyVolumeScale(core: CoreState): void {
  if (core.blocked || core.destroyed || !core.params) return;
  const volume = core.heardVolume();
  if (volume === core.tempVolume) return;
  // Rejected while there's no screen: the next one starts at this volume (see browserUrl).
  Promise.resolve(core.sendVolume('world')).catch(() => {});
}

// Sends the screen the volume this viewer hears. The buttons go through here, so with `spatial`
// on a press changes the faded volume; sending the setting itself was louder until the next
// head movement faded it again, which sounded like the volume dropping by itself.
export function sendVolume(core: CoreState, type?: string): Promise<void> | undefined {
  core.updateHandVolume();
  core.tempVolume = core.heardVolume();
  return core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: core.tempVolume, type });
}

export function setAbsoluteVolume(core: CoreState, amount: number): void {
  if (core.blocked) return;
  core.params.volume = amount;
  if (core.params.volume > 100) {
    core.params.volume = 100;
  } else if (core.params.volume < 0) {
    core.params.volume = 0;
  }
  core.sendVolume();
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}

export function setVolumeIncrement(core: CoreState, amount: number): void {
  if (core.blocked) return;
  core.params.volume += amount;
  if (core.params.volume > 100) {
    core.params.volume = 100;
  } else if (core.params.volume < 0) {
    core.params.volume = 0;
  }
  core.sendVolume();
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}

export function volume(core: CoreState, isUp: boolean): void {
  if (core.blocked) return;
  const step = core.volumeStep(isUp);
  if (step == null) return; // the same press again (see volumeStep)
  core.setVolume(isUp, step);
  if (isUp && core.params.mute == 'true') {
    core.params.mute = 'false';
    core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
    core.updateScreenButtons();
  }
  core.sendVolume();
  // The panel shows the volume, and the buttons under the screen change it too.
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}

// How far a press of a volume button moves the volume: a small step at first, and a bigger one
// for each quick press after it the same way (VOLUME_STEPS_UP / VOLUME_STEPS_DOWN). A pause of
// VOLUME_STREAK_MS, or a press the other way, starts again from the small step. A second press
// within VOLUME_SAME_PRESS_MS is the same press arriving twice (pointer and trigger): null, so
// it doesn't move the volume again or make the next step bigger.
export function volumeStep(core: CoreState, isUp: boolean): number | null {
  const now = Date.now();
  const s = core.volumeStreak;
  const steps = isUp ? VOLUME_STEPS_UP : VOLUME_STEPS_DOWN;
  // The same press again keeps the streak as the first left it, its time too, so duplicates
  // don't stretch it past VOLUME_STREAK_MS.
  if (s && s.up === isUp && now - s.at < VOLUME_SAME_PRESS_MS) return null;
  let n = 0;
  if (s && s.up === isUp && now - s.at < VOLUME_STREAK_MS) n = s.n + 1;
  core.volumeStreak = { up: isUp, at: now, n };
  return steps[Math.min(n, steps.length - 1)];
}

// This viewer's volume from a slider (the panel's, the hand controls' bar), 0 to 100. Turning it
// up while muted unmutes, as the volume up button does.
export function setOwnVolume(core: CoreState, value: number): void {
  if (core.blocked) return;
  const n = Math.round(Number(value));
  if (!Number.isFinite(n)) return;
  const volume = Math.max(0, Math.min(100, n));
  const up = volume > core.params.volume;
  core.params.volume = volume;
  if (up && core.params.mute == 'true') {
    core.params.mute = 'false';
    core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
    core.updateScreenButtons();
  }
  core.sendVolume();
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}

export function mute(core: CoreState): void {
  if (core.blocked) return;
  core.params.mute = core.params.mute == 'true' ? 'false' : 'true';
  core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
  core.updateScreenButtons();
  if (core.playlistPanel) core.playlistPanel.renderSoon();
}

export function back(core: CoreState): void {
  if (core.blocked) return;
  const isHostNow = core.player && core.player.host && window.user && core.player.host.id === window.user.id;
  // The host can only perform a global skip in playlist mode.
  // In karaoke mode, their skip is local, just like any other user.
  if (isHostNow && !core.isKaraoke) {
    // If the host skips, send a command to the server to sync everyone.
    core.sendMessage({ path: Commands.HOST_SKIP_BACK });
  } else {
    // If a regular user skips, or if the host is in karaoke mode, it's a local-only adjustment.
    core.sendBrowserMessage({ path: Commands.SKIP_BACK });
  }
}

export function forward(core: CoreState): void {
  if (core.blocked) return;
  const isHostNow = core.player && core.player.host && window.user && core.player.host.id === window.user.id;
  // The host can only perform a global skip in playlist mode.
  // In karaoke mode, their skip is local, just like any other user.
  if (isHostNow && !core.isKaraoke) {
    core.sendMessage({ path: Commands.HOST_SKIP_FORWARD });
  } else {
    core.sendBrowserMessage({ path: Commands.SKIP_FORWARD });
  }
}

export function vol(core: CoreState, num: number): void {
  if (core.blocked) return;
  core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: num });
}

// ---------------------------------------------------------------- 2D search overlay (playlist/karaoke pages)

// This new method centralizes all the logic for the search overlay UI.
export function setupSearchOverlay(
  core: CoreState,
  searchCallback: (query: string) => void,
  storageKey: string
): void {
  core.searchOverlay = document.querySelector<HTMLElement>('.search-overlay');
  if (!core.searchOverlay) return; // Don't run if the overlay isn't on the page

  core.openSearchButton = document.querySelector<HTMLElement>('#open-search-overlay-btn');
  core.searchInputOverlay = document.querySelector<HTMLInputElement>('.search-overlay-box .searchInput');
  core.clearSearchButton = document.querySelector<HTMLElement>('#clear-search-btn');
  core.closeSearchButton = document.querySelector<HTMLElement>('#close-search-btn');
  core.submitSearchButton = document.querySelector<HTMLElement>('#submit-search-btn');

  const populateRecentSearches = (): void => {
    const recentSearches: string[] = JSON.parse(localStorage.getItem(`recent${storageKey}Searches`) || '[]');
    const recentSearchesContainer = document.querySelector<HTMLElement>('.recent-searches');
    if (!recentSearchesContainer) return;

    recentSearchesContainer.innerHTML = '';
    if (recentSearches.length > 0) {
      recentSearches.forEach(search => {
        const item = document.createElement('div');
        item.textContent = search;
        item.classList.add('recent-search-item');
        item.addEventListener('click', () => setSearchAndSubmit(search));
        recentSearchesContainer.appendChild(item);
      });
    }
  };

  const showSearchOverlay = (): void => {
    core.searchOverlay!.style.display = 'flex';
    core.searchInputOverlay!.focus();
    const lastSearch = localStorage.getItem(`last${storageKey}Search`);
    if (lastSearch) {
      core.searchInputOverlay!.value = lastSearch;
    }
    populateRecentSearches();
  };

  const hideSearchOverlay = (): void => {
    core.searchOverlay!.style.display = 'none';
    localStorage.setItem(`last${storageKey}Search`, core.searchInputOverlay!.value);
  };

  const submitSearch = (): void => {
    const query = core.searchInputOverlay!.value;
    if (query.trim() !== '') {
      hideSearchOverlay();
      localStorage.setItem(`last${storageKey}Search`, query);
      let recentSearches: string[] = JSON.parse(localStorage.getItem(`recent${storageKey}Searches`) || '[]');
      recentSearches = [query, ...recentSearches.filter(s => s !== query)].slice(0, 5);
      localStorage.setItem(`recent${storageKey}Searches`, JSON.stringify(recentSearches));
      searchCallback(query);
    }
  };

  const setSearchAndSubmit = (searchTerm: string): void => {
    core.searchInputOverlay!.value = searchTerm;
    submitSearch();
  };

  core.openSearchButton!.addEventListener('click', showSearchOverlay);
  core.closeSearchButton!.addEventListener('click', hideSearchOverlay);
  core.submitSearchButton!.addEventListener('click', submitSearch);
  core.clearSearchButton!.addEventListener('click', () => {
    core.searchInputOverlay!.value = '';
    core.searchInputOverlay!.focus();
  });

  // Add a listener to close the overlay when clicking on the dark background.
  core.searchOverlay.addEventListener('click', event => {
    if (event.target === core.searchOverlay) {
      hideSearchOverlay();
    }
  });

  // Add a listener for the Enter key on the input field.
  core.searchInputOverlay!.addEventListener('keydown', event => {
    if (event.key === 'Enter') {
      event.preventDefault(); // Prevent any default form submission behavior
      submitSearch();
    }
  });
}
