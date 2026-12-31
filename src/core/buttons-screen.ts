// The buttons by the screen: where they go, making them, and keeping them up to date.

import type { BSGameObject, BSVector3 } from '../shared';
import type { ButtonRowResult, CoreState, SwapButtonState } from './types';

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

// ---------------------------------------------------------------- playlist panel

/** Whether the current client exposes the BS UI Kit required for the in-world playlist panel. */
export function hasUiKit(): boolean {
  const UIClass = typeof window !== 'undefined' && window.BS && (BS.UI || BS.BanterUI);
  return !!(UIClass && UIClass.prototype && typeof UIClass.prototype.CreateKitButton === 'function');
}
