// Karaoke's Singers button and the box a singer steps into.

import type { BSGameObject, SingerItem } from '../shared';
import { LAYER_TRIGGER, LAYER_UI } from './constants';
import type { CoreState, TimerHandle } from './types';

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
