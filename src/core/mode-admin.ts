// Mode switching (playlist / karaoke), protected space state overrides,
// space admin take over, and blacklist enforcement.

import { clearPendingOpenPlaylist, markPlaylistNotReady } from '../shared';
import type { BSScene, BSSpaceStateChange, BSSpaceStateErrorDetail } from '../shared';
import { ADMIN_STATE_KEY, BLOCKED_VOLUME_MS, MODE_STATE_KEY, MODE_WRITE_TIMEOUT_MS } from './constants';
import type { CoreState } from './types';

// ---------------------------------------------------------------- mode (playlist / karaoke)
//
// The snippet (or script tag) picks the default mode. A space admin can switch it in world from
// the panel; that choice is saved as protected space state, which only the world's owner, the
// community's Owners and Moderators, and SideQuest admins can write (the server enforces it).
// Everyone in the space follows it, and players who join later start in it. "default" means no
// override. Space state lasts 24 hours after its last change, so after a quiet day the player
// goes back to the snippet's mode.

export function getMode(core: CoreState): 'karaoke' | 'playlist' {
  return core.isKaraoke ? 'karaoke' : 'playlist';
}

export function banterScene(): BSScene | null {
  // BS.Scene in the current SDK, BS.BanterScene in older clients.
  try {
    const Scene = window.BS && (BS.Scene || BS.BanterScene);
    return Scene ? Scene.GetInstance() : null;
  } catch (e) {
    return null;
  }
}

// Informational only (it can read false for a real admin); the server decides who may write.
export function isSpaceAdmin(core: CoreState): boolean {
  const scene = core.banterScene();
  return !!(scene && scene.localUser && scene.localUser.isSpaceAdmin);
}

export function parseModeValue(value: unknown): 'karaoke' | 'playlist' | null {
  if (value && typeof value === 'object' && 'value' in value) value = (value as { value?: unknown }).value;
  const v = String(value == null ? '' : value).trim().replace(/^"|"$/g, '').toLowerCase();
  return v === 'karaoke' || v === 'playlist' ? v : null;
}

// The saved override from the local copy of the space state (protected values only).
export function readModeOverride(core: CoreState): 'karaoke' | 'playlist' | null {
  const scene = core.banterScene();
  if (!scene) return null;
  const json = scene.spaceStateJson && scene.spaceStateJson.protected;
  if (json && json[MODE_STATE_KEY] !== undefined) return core.parseModeValue(json[MODE_STATE_KEY]);
  const str = scene.spaceState && scene.spaceState.protected;
  return str ? core.parseModeValue(str[MODE_STATE_KEY]) : null;
}

// The override, asked of the server when the SDK can, so a player who has just arrived starts in
// the right mode instead of switching a moment later.
export async function loadModeOverride(core: CoreState, timeoutMs: number = 4000): Promise<'karaoke' | 'playlist' | null> {
  const scene = core.banterScene();
  if (!scene) return null;
  if (typeof scene.SpaceStateGetAll === 'function') {
    try {
      const all = await Promise.race([
        scene.SpaceStateGetAll(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timed out')), timeoutMs))
      ]);
      if (all && all.protected) {
        core.modeStateRead = true;
        const v = all.protected[MODE_STATE_KEY];
        return v === undefined ? core.readModeOverride() : core.parseModeValue(v);
      }
    } catch (e) {
      const err = e as { code?: string; message?: string } | null;
      console.log(`[Core] Could not read the space state (${err && (err.code || err.message)}), using the local copy.`);
    }
  }
  core.modeStateRead = false;
  return core.readModeOverride();
}

// When the space state couldn't be read at the start, keep trying for a while, so a player that
// loaded slowly still ends up in the space admin's mode. Changes this player only.
export async function retryModeOverride(core: CoreState, tries: number = 6, everyMs: number = 5000): Promise<void> {
  for (let i = 0; i < tries && !core.modeStateRead; i++) {
    await new Promise(r => setTimeout(r, everyMs));
    if (core.destroyed) return;
    const v = await core.loadModeOverride();
    if (core.destroyed) return;
    if (!core.modeStateRead && !v) continue;
    core.modeOverride = v;
    const mode = v || core.defaultMode;
    if (mode && mode !== core.getMode()) {
      console.log(`[Core] Read the space admin's mode late: ${mode}.`);
      await core.switchMode(mode);
    }
    return;
  }
}

// Follows changes to the saved mode. Public writes to the same key are ignored, so only an
// admin's choice counts.
export function watchModeOverride(core: CoreState): void {
  const scene = core.banterScene();
  if (!scene || core.watchingMode) return;
  core.watchingMode = true;
  core.onSpaceStateChanged = (e: { detail?: BSSpaceStateChange[] | { changes?: BSSpaceStateChange[] } }) => {
    const d = e && e.detail;
    const changes = Array.isArray(d) ? d : d && Array.isArray(d.changes) ? d.changes : [];
    const admin = changes.find(c => c && c.property === ADMIN_STATE_KEY);
    if (admin) core.adminStateChanged(admin);
    const c = changes.find(c => c && c.property === MODE_STATE_KEY);
    if (!c) return;
    const isPublic = c.isPublic === true || c.type === 'public';
    if (!isPublic) {
      if (core.modeWriteTimer) clearTimeout(core.modeWriteTimer);
      core.modeWriteTimer = null;
    }
    const isProtected = c.isPublic === false || c.type === 'protected';
    if (isPublic) return;
    const override = isProtected ? core.parseModeValue(c.newValue) : core.readModeOverride();
    core.modeOverride = override;
    // Only a change known to be to the protected value (which only admins can write) switches
    // the room for everyone. Anything less certain changes this player only.
    core.switchMode(override || core.defaultMode || 'playlist', isProtected);
  };
  core.onSpaceStateError = (e: { detail?: BSSpaceStateErrorDetail }) => {
    const d: BSSpaceStateErrorDetail = (e && e.detail) || {};
    if (d.key === ADMIN_STATE_KEY || d.path === ADMIN_STATE_KEY) {
      console.warn('[Core] Could not take control as a space admin:', d.code, d.message);
      core.adminWriteRefused(d.code);
      return;
    }
    if (d.key !== MODE_STATE_KEY && d.path !== MODE_STATE_KEY) return;
    console.warn('[Core] Could not save the mode:', d.code, d.message);
    core.modeWriteRefused(d.code);
  };
  if (scene.On) {
    scene.On('space-state-changed', core.onSpaceStateChanged);
    scene.On('space-state-error', core.onSpaceStateError);
  }
}

// Saves the mode for everyone in the space ('karaoke', 'playlist', or null for the snippet's).
// The change comes back through space-state-changed, which does the switch.
// Anyone can press the button, since the client can't always tell who is a space admin
// (isSpaceAdmin can read false for a real one). The server refuses other players' writes: that
// may arrive as a space-state-error, or as nothing at all, so a switch that hasn't come back
// after a few seconds is reported as refused too.
// True when asked, false without the SDK, null when refused here with a reason shown.
export function setModeOverride(core: CoreState, mode: 'karaoke' | 'playlist' | null): boolean | null {
  const scene = core.banterScene();
  if (!scene || typeof scene.SetProtectedSpaceProps !== 'function') return false;
  if (core.instanceRoomUnknown) {
    // As for Admin Take Over: this may be a private instance whose creator is an admin only in
    // there, while this player is in the world's room (joinInstanceRoom).
    const msg = "The mode can't be changed: the app didn't say which instance this is. Rejoin and try again.";
    core.showToast(msg);
    if (core.playlistPanel) core.playlistPanel.setStatus(msg);
    return null;
  }
  if (core.modeWriteTimer) clearTimeout(core.modeWriteTimer);
  core.modeWriteTimer = setTimeout(() => core.modeWriteRefused(), MODE_WRITE_TIMEOUT_MS);
  scene.SetProtectedSpaceProps({ [MODE_STATE_KEY]: mode || 'default' });
  return true;
}

export function modeWriteRefused(core: CoreState, code?: string): void {
  if (core.modeWriteTimer) clearTimeout(core.modeWriteTimer);
  core.modeWriteTimer = null;
  const msg =
    code && code !== 'not_authorized'
      ? 'Could not change the mode.'
      : "The mode didn't change. Only space admins can switch it.";
  core.showToast(msg);
  if (core.playlistPanel) core.playlistPanel.setStatus(msg);
}

// ---------------------------------------------------------------- space admin take over
//
// A space admin can take control of the player even when it's locked or Take Over is off. The
// server can't tell who is a space admin, but only a space admin can write protected space state,
// so the admin's press writes ADMIN_STATE_KEY there, naming themselves. When that change comes
// back, the named person's player asks the server for control (Commands.ADMIN_TAKE_OVER). The
// time in the value makes every press a change. A write from anyone else is refused, which may
// arrive as a space-state-error or as nothing at all, as for the mode.
// True when asked, false without the SDK (or a user), null when refused here with a reason shown.
export function adminTakeOver(core: CoreState): boolean | null {
  const scene = core.banterScene();
  const uid = window.user && window.user.id;
  if (!scene || typeof scene.SetProtectedSpaceProps !== 'function' || !uid) return false;
  if (core.instanceRoomUnknown) {
    // This may be a private instance whose creator is an admin only in there (joinInstanceRoom).
    const msg = "Admin Take Over isn't available: the app didn't say which instance this is. Rejoin and try again.";
    core.showToast(msg);
    if (core.playlistPanel) core.playlistPanel.setStatus(msg);
    return null; // refused, with its reason shown (not false: the app lacks the SDK)
  }
  core.watchModeOverride();
  if (core.adminWriteTimer) clearTimeout(core.adminWriteTimer);
  core.adminWriteTimer = setTimeout(() => core.adminWriteRefused(), MODE_WRITE_TIMEOUT_MS);
  // "uid:time". Not "|", "§" or "¶": the SDK uses those to separate its own messages, and refuses
  // a value with one in it ("Invalid prop").
  scene.SetProtectedSpaceProps({ [ADMIN_STATE_KEY]: `${String(uid).replace(/[|§¶:]/g, '')}:${Date.now()}` });
  return true;
}

export function adminStateChanged(
  core: CoreState,
  c: { isPublic?: boolean; type?: string; newValue?: unknown }
): void {
  // Anyone can write a public value with the same name, so only a protected one counts.
  if (c.isPublic === true || c.type === 'public') return;
  let value: unknown = c.newValue;
  if (value && typeof value === 'object' && 'value' in value) value = (value as { value?: unknown }).value;
  const uid = String(value == null ? '' : value).trim().replace(/^"|"$/g, '').split(':')[0];
  const me = window.user && String(window.user.id).replace(/[|§¶:]/g, '');
  if (!uid || uid !== me) return;
  // As adminTakeOver: space state is the instance's, so with the instance unknown this may be a
  // private one's admin while this player is in the world's room.
  if (core.instanceRoomUnknown) {
    console.warn("[Core] Not taking control: the app didn't say which instance this is.");
    return;
  }
  // Without a type on the change, check it's in the local copy of the protected state.
  if (c.isPublic !== false && c.type !== 'protected' && !core.protectedValueHas(ADMIN_STATE_KEY, uid)) return;
  if (core.adminWriteTimer) clearTimeout(core.adminWriteTimer);
  core.adminWriteTimer = null;
  console.log('[Core] Taking control of the player as a space admin.');
  core.sendMessage({ path: Commands.ADMIN_TAKE_OVER });
  const msg = 'You have control of the player (space admin).';
  core.showToast(msg);
  if (core.playlistPanel) core.playlistPanel.setStatus(msg);
}

export function protectedValueHas(core: CoreState, key: string, text: string): boolean {
  const scene = core.banterScene();
  if (!scene) return false;
  const json = scene.spaceStateJson && scene.spaceStateJson.protected;
  const str = scene.spaceState && scene.spaceState.protected;
  const v = json && json[key] !== undefined ? json[key] : str ? str[key] : undefined;
  return (
    v !== undefined &&
    String(typeof v === 'object' && v && 'value' in v ? (v as { value?: unknown }).value : v).includes(text)
  );
}

export function adminWriteRefused(core: CoreState, code?: string): void {
  if (core.adminWriteTimer) clearTimeout(core.adminWriteTimer);
  core.adminWriteTimer = null;
  const msg = code && code !== 'not_authorized' ? 'Could not take control.' : 'Only space admins can take control this way.';
  core.showToast(msg);
  if (core.playlistPanel) core.playlistPanel.setStatus(msg);
}

// ---------------------------------------------------------------- blacklist
//
// The server tells a blacklisted person's player (Commands.SET_BLOCKED). They can still watch,
// but nothing they press does anything and their volume stays at 100%, so the player just looks
// frozen. The server ignores their controls as well, so this is only how it looks to them.
export function setBlocked(core: CoreState, blocked: boolean): void {
  blocked = !!blocked;
  if (core.blocked === blocked) return;
  core.blocked = blocked;
  if (core.blockedTimer) clearInterval(core.blockedTimer);
  core.blockedTimer = null;
  // No clicking on the screen either (to pause or skip their own copy). The player's own clicks
  // (Commands.CLICK_BROWSER, for Twitch) are browser actions, so they still work.
  core.setScreenInteraction(!blocked);
  if (!blocked) return;
  clearPendingOpenPlaylist();
  core.stopPreview();
  if (core.playlistPanel && core.playlistPanel.visible) {
    Promise.resolve(core.playlistPanel.close()).catch(() => {});
  }
  core.forceFullVolume(true);
  core.blockedTimer = setInterval(() => core.forceFullVolume(false), BLOCKED_VOLUME_MS);
}

// The page only shows a toast when the volume changes, but on every mute message, so unmute once.
export function forceFullVolume(core: CoreState, unmute: boolean): void {
  core.params.volume = 100;
  core.tempVolume = 100;
  core.params.mute = 'false';
  core.updateScreenButtons();
  // Rejected while there's no screen yet; the page then starts at the volume from browserUrl().
  if (unmute) Promise.resolve(core.sendBrowserMessage({ path: Commands.MUTE, data: 'false' })).catch(() => {});
  Promise.resolve(core.sendBrowserMessage({ path: Commands.SET_VOLUME, data: 100 })).catch(() => {});
}

// Switches this player in place: the server room, the buttons, the panel and the video page.
// Switches run one at a time, so quick changes can't interleave the panel rebuild.
// Each player follows the space admin's mode (the protected space state) by itself. Only a
// change an admin made to that setting (forEveryone, from watchModeOverride) switches the room on
// the server; any other switch, e.g. a player that read the setting late, changes this player
// only, so one player seeing something different can't switch everyone else.
export function switchMode(core: CoreState, mode: string, forEveryone: boolean = false): Promise<void> {
  const run = (): Promise<void> =>
    core._switchMode(mode, forEveryone).catch(e => console.error('[Core] Mode switch failed:', e));
  core.modeSwitch = (core.modeSwitch || Promise.resolve()).then(run, run);
  return core.modeSwitch;
}

export async function _switchMode(core: CoreState, mode: string, forEveryone: boolean = false): Promise<void> {
  mode = mode === 'karaoke' ? 'karaoke' : 'playlist';
  if (mode === core.getMode()) {
    if (core.playlistPanel) core.playlistPanel.renderSoon();
    return;
  }
  const karaoke = mode === 'karaoke';
  console.log(`[Core] Switching to ${mode} mode${forEveryone ? ' (a space admin changed it)' : ''}.`);
  core.stopPreview();
  core.isKaraoke = karaoke;
  // Without forEveryone the server only uses this when nobody else is in the space (see
  // App.requestInstanceMode). While the instance is unknown nothing is sent: this player is in
  // the world's room, and the mode (an admin's change in space state included) may be a private
  // instance's, which mustn't change the world's room, even with nobody else in it. This player
  // still switches.
  if (!core.instanceRoomUnknown) {
    core.sendMessage({ path: Commands.SET_INSTANCE_MODE, data: mode, switch: forEveryone === true });
  }
  // The video page only uses the mode for its skip times, and every message to it carries the
  // mode (see sendBrowserMessage), so it needs no message of its own.
  core.setPlaylistLabel(karaoke).catch(e => console.error('[Core] Could not change the Playlist button label:', e));
  if (karaoke) core.setupJoinLeaveButton().catch(e => console.error('[Core] Could not create the Singers button:', e));
  else core.removeJoinLeaveButton();
  if (core.playlistPanel) {
    // The panel's layout depends on the mode, so build a new one, open on the same view.
    const wasOpen = core.playlistPanel.visible;
    const view = core.playlistPanel.view;
    markPlaylistNotReady(core);
    core.playlistPanel.destroy();
    core.playlistPanel = null;
    await core.setupPlaylistPanel();
    const getPanel = (): CoreState['playlistPanel'] => core.playlistPanel;
    const rebuilt = getPanel();
    if (rebuilt) rebuilt.view = view;
    if (wasOpen && rebuilt && core.getMode() === mode) {
      await rebuilt.build();
      const readyPanel = getPanel();
      if (readyPanel && !readyPanel.failed) await readyPanel.open(true);
    }
  }
  core.showToast(karaoke ? 'Switched to Karaoke mode' : 'Switched to Playlist mode');
}
