// Hand controls: VR/desktop detection, placement choices, attachment, rejoin handling,
// collapse toggle, and the hand volume block bar.

import type { BSGameObject, BSScene, BSVector3, BSVector4 } from '../shared';
import {
  HAND_COLLAPSED_PREF_KEY,
  HAND_PLACE_PREF_KEY,
  HAND_PLACES,
  HAND_VOLUME_STEPS,
  LAYER_UI,
  VOLUME_SAME_PRESS_MS
} from './constants';
import type { CoreState } from './types';

// ---------------------------------------------------------------- hand controls
// Six buttons (mute, volume, skip, the panel) that go where each viewer chooses (HAND_PLACES).
// The snippet's hand-controls-place is the default; "auto" is the left wrist in VR and the big view corner
// on desktop, where the hands can't be turned to see the buttons.

export async function isVR(core: CoreState): Promise<boolean> {
  // A standalone headset is always in VR, whatever the client says or doesn't. A phone asks the client.
  if (core.isStandaloneHeadset()) return true;
  if (core.vrCheck === undefined) {
    const scene = core.banterScene();
    core.vrCheck = (async () => {
      if (!scene || typeof scene.IsVR !== 'function') return true; // older clients: as before
      try {
        const answer = await Promise.race([
          scene.IsVR(),
          new Promise<null>(resolve => setTimeout(() => resolve(null), 3000))
        ]);
        console.log(
          answer === null
            ? '[Core] The client did not say whether it is in VR.'
            : `[Core] This client is ${answer ? '' : 'not '}in VR.`
        );
        return answer !== false;
      } catch (e) {
        return true;
      }
    })();
  }
  return core.vrCheck;
}

// The viewer's own choice, else the snippet's (a place's name or "auto").
export function handPlaceChoice(core: CoreState): string {
  if (core.chosenHandPlace) return core.chosenHandPlace;
  try {
    const saved = localStorage.getItem(HAND_PLACE_PREF_KEY);
    if (saved && HAND_PLACES[saved]) return saved;
  } catch (e) {}
  const p = String(core.params['hand-controls-place'] || 'auto').trim().toLowerCase();
  return HAND_PLACES[p] ? p : 'auto';
}

// Whether a place can be seen by this kind of viewer (see HAND_PLACES).
export function handPlaceFits(place: string, vr: boolean): boolean {
  const p = HAND_PLACES[place];
  return !!p && (vr ? p.vr !== false : p.desktop !== false);
}

// The places this viewer can choose, in the panel button's order. A client that doesn't say
// whether it's in VR is taken to be (see isVR).
export async function handPlaces(core: CoreState): Promise<string[]> {
  const vr = await core.isVR();
  return Object.keys(HAND_PLACES).filter(p => core.handPlaceFits(p, vr));
}

export async function handPlace(core: CoreState): Promise<string> {
  const choice = core.handPlaceChoice();
  const vr = await core.isVR();
  // A choice this viewer can't see (the snippet's, or one saved on desktop and now in VR) is
  // the default for them instead.
  if (choice !== 'auto' && core.handPlaceFits(choice, vr)) return choice;
  return vr ? 'left' : 'big-corner';
}

// Steps to the next place this viewer can see, remembered on this device, and moves the buttons there.
export async function nextHandPlace(core: CoreState): Promise<void> {
  const order = await core.handPlaces();
  const now = core.currentHandPlace || (await core.handPlace());
  core.setHandPlace(order[(order.indexOf(now) + 1) % order.length]);
}

export function setHandPlace(core: CoreState, place: string): void {
  if (!HAND_PLACES[place]) return;
  try {
    localStorage.setItem(HAND_PLACE_PREF_KEY, place);
  } catch (e) {}
  core.chosenHandPlace = core.currentHandPlace = place;
  // A build still running sees the choice changed and stops, then builds again for the latest
  // choice (see setupHandControls), Off included, which builds nothing.
  // While a build is running, that build removes what it made at its next step, as removing it
  // now would leave the client adding parts to objects that are gone.
  core.handPlaceVersion = (core.handPlaceVersion || 0) + 1;
  core.showToast(`Hand controls: ${HAND_PLACES[place].label}`);
  if (core.handControlsBuilding) {
    core.handControlsRebuild = true;
    return;
  }
  core.removeHandControls();
  if (place !== 'off') {
    core.setupHandControls().catch(e => console.error('[Core] Could not set up the hand controls:', e));
  }
}

export function handPlaceLabel(core: CoreState): string {
  const place = core.currentHandPlace ? HAND_PLACES[core.currentHandPlace] : undefined;
  return place ? place.label : '...';
}

/**
 * Sets up the hand controls where the viewer wants them.
 * Reattaches automatically when users rejoin or scene resets.
 */
export async function setupHandControls(core: CoreState): Promise<void> {
  if (core.destroyed) return;
  const scene = core.banterScene();
  if (!scene || !core.inWorld()) {
    console.warn('[Core] Not in a world with the BS SDK, so no hand controls.');
    return;
  }
  if (!core.watchingHandUser) {
    core.watchingHandUser = true;
    core.onHandUserLeft = (e: { detail?: { isLocal?: boolean } }) => {
      if (!(e && e.detail && e.detail.isLocal)) return;
      clearTimeout(core.handRejoinTimer);
      core.handJoinedDuringBuild = false;
      // A build still running sees this and removes what it made (see buildHandControls).
      core.handLeftCount = (core.handLeftCount || 0) + 1;
      core.removeHandControls();
    };
    // user-joined also fires for the local player on arrival, when the controls already exist.
    core.onHandUserJoined = (e: { detail?: { isLocal?: boolean } }) => {
      if (!(e && e.detail && e.detail.isLocal) || core.handControls) return;
      // A build running now may be one the player left: it rebuilds once that one ends.
      if (core.handControlsBuilding) {
        core.handJoinedDuringBuild = true;
        return;
      }
      core.scheduleHandRejoin();
    };
    if (scene.On) {
      scene.On('user-left', core.onHandUserLeft);
      scene.On('user-joined', core.onHandUserJoined);
    }
  }
  if (core.handControls || core.handControlsBuilding) return;
  core.handControlsBuilding = true;
  const left = core.handLeftCount;
  try {
    await core.buildHandControls(scene);
  } finally {
    core.handControlsBuilding = false;
    // After leaving, a place chosen meanwhile waits for the next join's build, which is now
    // when the player joined again before this build ended.
    const joined = core.handJoinedDuringBuild;
    core.handJoinedDuringBuild = false;
    if (left !== core.handLeftCount) {
      core.handControlsRebuild = false;
      if (joined && !core.destroyed) core.scheduleHandRejoin();
    }
    if (core.handControlsRebuild) {
      // Another place was chosen meanwhile: whatever that build left goes, then the new one.
      core.handControlsRebuild = false;
      core.removeHandControls();
      if (!core.destroyed) {
        core.setupHandControls().catch(e => console.error('[Core] Could not set up the hand controls:', e));
      }
    }
  }
}

// Builds the hand controls a moment after the local player joins, which avoids a race on Quest.
export function scheduleHandRejoin(core: CoreState): void {
  clearTimeout(core.handRejoinTimer);
  core.handRejoinTimer = setTimeout(
    () => core.setupHandControls().catch(err => console.error('[Core] Could not set up the hand controls:', err)),
    5000
  );
}

export async function buildHandControls(core: CoreState, scene: BSScene): Promise<void> {
  // False once the player chooses another place (or the player is removed) during a wait.
  const version = core.handPlaceVersion;
  const left = core.handLeftCount;
  const current = (): boolean => !core.destroyed && core.handPlaceVersion === version && core.handLeftCount === left;
  // The build is out of date once the controls were removed or another place was chosen; then
  // it removes what it made (if still there) and stops.
  let root: BSGameObject | null = null;
  const stale = (): boolean => {
    if (root === core.handControls && current()) return false;
    if (root && root === core.handControls) core.removeHandControls();
    return true;
  };
  const name = await core.handPlace();
  if (!current()) return;
  core.currentHandPlace = name;
  const place = HAND_PLACES[name];
  if (name === 'off') return;
  const uid = (scene.localUser && scene.localUser.uid) || (window.user && window.user.id);
  if (place.attach !== undefined && (!uid || typeof scene.LegacyAttachObject !== 'function')) {
    console.warn('[Core] The local player or LegacyAttachObject is missing, so no hand controls.');
    return;
  }
  const front = name === 'front' ? await core.handFrontPose() : null;
  if (!current()) return;
  if (name === 'front' && !front) {
    core.showToast(
      "Couldn't tell where you are, so the hand controls aren't in front of you. Move a little and choose In Front again.",
      6000
    );
    return;
  }
  root = await core.makeObject('FireVPlayer_HandControls', front || {});
  if (!current()) {
    core.destroyObject(root);
    return;
  }
  core.handControls = root;
  // The buttons lie flat, facing out of the wrist (or toward the player). On the wrists the
  // hand-controls-position and hand-controls-rotation settings change where, mirrored for the right.
  let position: [number, number, number] = place.position || [0, 0, 0];
  let rotation: [number, number, number] = place.rotation || [0, 0, 0];
  if (name === 'left' || name === 'right') {
    const mirror = name === 'right';
    const p = core.vec3(core.params['hand-controls-position'], null);
    const r = core.vec3(core.params['hand-controls-rotation'], null);
    if (p) position = mirror ? [-p[0], p[1], p[2]] : p;
    if (r) rotation = mirror ? [r[0], -r[1], -r[2]] : r;
  }
  // Each step checks the build is still wanted, so nothing is added to, shown or hidden on
  // controls that were removed meanwhile (the client fails on objects that are gone).
  const alive = (): boolean => !stale();
  const s = place.scale || 0.1;
  const wrapper = await core.makeObject('FireVPlayer_HandWrapper', {
    parent: root,
    position: core.toVector3(position),
    rotation: core.toVector3(rotation),
    scale: new BS.Vector3(s, s, s)
  });
  // The show/hide button on the left, then the volume row on top and the playback row under it.
  // Reload is at the far end from Volume Up, so reaching for the volume doesn't reload the screen.
  if (stale()) return;
  const group = await core.makeObject('FireVPlayer_HandButtons', { parent: wrapper });
  if (stale()) return;
  const toggle = await core.setupSwapButton(
    wrapper,
    'HandToggle',
    new BS.Vector3(-1.0, 0.175, -0.3),
    {
      show: core.params['data-controls-show-icon-url'] as string | undefined,
      hide: core.params['data-controls-hide-icon-url'] as string | undefined
    },
    () => core.toggleHandControls(),
    0.36,
    alive
  );
  if (!toggle || stale()) return;
  core.handToggleButton = toggle;
  core.handButtonGroup = group;
  core.showHandButtons();
  const buttons: Array<[string, number, number, string, () => unknown]> = [
    ['Mute', -0.38, 0.4, 'data-mute-icon-url', () => core.mute()],
    ['VolumeDown', 0, 0.4, 'data-vol-down-icon-url', () => core.volume(false)],
    ['VolumeUp', 0.38, 0.4, 'data-vol-up-icon-url', () => core.volume(true)],
    ['Reload', -0.57, -0.05, 'data-reload-icon-url', () => core.reloadScreen()],
    ['SkipBack', -0.19, -0.05, 'data-skip-backward-icon-url', () => core.sendBrowserMessage({ path: Commands.SKIP_BACK })],
    ['SkipForward', 0.19, -0.05, 'data-skip-forward-icon-url', () => core.sendBrowserMessage({ path: Commands.SKIP_FORWARD })],
    ['Playlist', 0.57, -0.05, 'data-playlist-icon-url', () => core.openPlaylist('front')]
  ];
  const visibleButtons = buttons.filter(([button]) => button !== 'Playlist' || core.params['hand-controls-playlist'] !== 'false');
  for (const [button, x, y, icon, callback] of visibleButtons) {
    if (stale()) return;
    // Just off the wrist, toward -Z: the side a button is seen from.
    const at = new BS.Vector3(x, y, -0.3);
    const click = (): void => {
      Promise.resolve(callback()).catch(() => {});
    };
    if (button === 'Mute') {
      // Shows Unmute while muted, like the one under the screen.
      const mute = await core.setupSwapButton(
        group,
        'HandMute',
        at,
        {
          mute: core.params[icon] as string | undefined,
          unmute: core.params['data-unmute-icon-url'] as string | undefined
        },
        click,
        0.36,
        alive
      );
      if (!mute || stale()) return;
      core.handMuteButton = mute;
      core.updateScreenButtons();
    } else {
      await core.makeIconButton(
        `FireVPlayer_Hand${button}`,
        group,
        at,
        0.36,
        core.params[icon] as string | undefined,
        click,
        undefined,
        alive
      );
    }
  }
  // The volume bar under the buttons (see handVolumeStep).
  const blocks: BSGameObject[] = [];
  for (let k = 1; k <= HAND_VOLUME_STEPS; k++) {
    if (stale()) return;
    const x = -0.68 + ((k - 1) * 1.36) / (HAND_VOLUME_STEPS - 1);
    const block = await core.makeBlock(
      `FireVPlayer_HandVolume${k}`,
      group,
      new BS.Vector3(x, -0.39, -0.3),
      0.125,
      0.13,
      core.handVolumeColour(false),
      () => core.handVolumeStep(k),
      alive
    );
    if (stale()) return;
    blocks.push(block);
  }
  core.handVolumeBlocks = blocks;
  core.updateHandVolume();
  if (stale()) return;
  if (place.attach === undefined) {
    console.log('[Core] Hand controls put in front of the player.');
    return;
  }
  await new Promise(resolve => setTimeout(resolve, 1000));
  if (stale()) return;
  await scene.LegacyAttachObject!(root, uid!, place.attach);
  console.log(`[Core] Hand controls attached: ${place.label}.`);
  // Where the hand is, for opening the panel the way the player is looking. Only used without the
  // head marker (see the panel's frontPose), so not watched with it.
  if (!core.headMarkerPose && (name === 'left' || name === 'right')) core.watchWorldPose(root, 'handPose');
}

// A world position and rotation just in front of the player, a little below their eyes, tilted
// back to face them (Unity axes). Waits a few seconds for the head to report, as just after
// joining it may not have yet.
export async function handFrontPose(core: CoreState): Promise<{ position: BSVector3; rotation: BSVector3 } | null> {
  let head = await core.freshHeadPose();
  for (let k = 0; k < 10 && !(head && head.position && head.rotation); k++) {
    await new Promise(resolve => setTimeout(resolve, 500));
    head = core.headPose();
  }
  if (!head || !head.position || !head.rotation) return null;
  const q = head.rotation;
  const fx = 2 * (q.x * q.z + q.w * q.y);
  const fz = 1 - 2 * (q.x * q.x + q.y * q.y);
  if (Math.abs(fx) + Math.abs(fz) < 1e-6) return null;
  const yaw = Math.atan2(fx, fz);
  const d = 0.55;
  // pose-update's height is about the floor on Quest (see the panel's frontPose).
  const frontHeight = parseFloat(String(core.params['playlist-panel-front-height'] ?? ''));
  const y =
    head.source === 'pose-update'
      ? head.position.y + (Number.isFinite(frontHeight) ? frontHeight : 1.4) - 0.3
      : head.position.y - 0.3;
  return {
    position: new BS.Vector3(head.position.x + Math.sin(yaw) * d, y, head.position.z + Math.cos(yaw) * d),
    rotation: new BS.Vector3(30, (yaw * 180) / Math.PI, 0)
  };
}

// Folded away, the hand controls are just the show/hide button. Remembered on this device.
export function handControlsCollapsed(): boolean {
  try {
    return localStorage.getItem(HAND_COLLAPSED_PREF_KEY) === 'true';
  } catch (e) {
    return false;
  }
}

export function toggleHandControls(core: CoreState): void {
  const collapsed = !core.handControlsCollapsed();
  try {
    localStorage.setItem(HAND_COLLAPSED_PREF_KEY, String(collapsed));
  } catch (e) {}
  core.showHandButtons();
}

export function showHandButtons(core: CoreState): void {
  const collapsed = core.handControlsCollapsed();
  core.setActive(core.handButtonGroup, !collapsed);
  core.showSwapButton(core.handToggleButton, collapsed ? 'show' : 'hide');
}

export function removeHandControls(core: CoreState): void {
  core.handPose = null;
  core.handMuteButton = null;
  core.handVolumeBlocks = null;
  core.handToggleButton = null;
  core.handButtonGroup = null;
  if (!core.handControls) return;
  console.log('[Core] Removing the hand controls.');
  core.destroyObject(core.handControls);
  core.handControls = null;
}

// The hand controls' volume bar: HAND_VOLUME_STEPS blocks, each setting this viewer's volume to
// its share of 100 (the fifth of ten: 50), and unmuting. The first, pressed again at its own
// volume or below while not muted, turns it right down. The blocks up to the volume are lit in the panel's accent (grey while muted).
// A second press of the same block within VOLUME_SAME_PRESS_MS is the same press arriving twice
// (pointer and trigger), as in volumeStep, so it is ignored: otherwise the first
// block's second delivery, finding the volume already down, would turn it back up.
export function handVolumeStep(core: CoreState, k: number): void {
  const now = Date.now();
  const last = core.handVolumePress;
  if (last && last.k === k && now - last.at < VOLUME_SAME_PRESS_MS) return;
  const per = 100 / HAND_VOLUME_STEPS;
  const v = Math.round(k * per);
  // Muted: any block unmutes, at its volume (the first doesn't turn it down instead, which
  // would leave it muted at 0).
  const muted = core.params.mute == 'true';
  const volume = !muted && k === 1 && core.params.volume > 0 && core.params.volume <= v ? 0 : v;
  core.handVolumePress = { k, at: now };
  if (muted) {
    core.params.mute = 'false';
    core.sendBrowserMessage({ path: Commands.MUTE, data: core.params.mute });
    core.updateScreenButtons();
  }
  core.setOwnVolume(volume);
}

export function handVolumeColour(core: CoreState, lit: boolean, muted?: boolean): BSVector4 {
  if (!lit) return new BS.Vector4(0.22, 0.22, 0.24, 1);
  return muted ? new BS.Vector4(0.55, 0.55, 0.58, 1) : core.accentTint();
}

export function updateHandVolume(core: CoreState): void {
  const blocks = core.handVolumeBlocks;
  if (!blocks || typeof BS === 'undefined') return;
  const lit = Math.round(core.params.volume / (100 / HAND_VOLUME_STEPS));
  const muted = core.params.mute === 'true';
  blocks.forEach((go, i) => {
    const on = i < lit;
    const look = `${on}:${on && muted}:${core.playlistPanel && core.playlistPanel.accent}`;
    if (!go || go.destroyed || !go.fvpMaterial || go.fvpLook === look) return;
    go.fvpLook = look;
    try {
      go.fvpMaterial.color = core.handVolumeColour(on, muted);
    } catch (e) {}
  });
}

// A block of one colour for the hand controls' volume bar: a white rounded picture
// (world-icons/VolumeBlock.png) tinted by its material, as the icons are by pressLook, seen from
// -Z and pressed like an icon button when `onClick` is given. Stops early once `alive` says the
// build is no longer wanted, as makeIconButton does.
export async function makeBlock(
  core: CoreState,
  name: string,
  parent: BSGameObject,
  position: BSVector3,
  width: number,
  height: number,
  colour: BSVector4,
  onClick?: () => void,
  alive?: () => boolean
): Promise<BSGameObject> {
  const go = await core.makeImage(name, parent, position, width, height, core.assetUrl('world-icons/VolumeBlock.png'), {
    layer: LAYER_UI,
    alive
  });
  if (alive && !alive()) return go;
  try {
    if (go.fvpMaterial) go.fvpMaterial.color = colour;
  } catch (e) {}
  if (!onClick) return go;
  await core.addColliderBox(go, new BS.Vector3(width, height, 0.01), true);
  go.On('click', () => {
    if (core.blocked) return;
    onClick();
  });
  return go;
}
