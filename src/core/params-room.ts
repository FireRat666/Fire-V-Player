// The player's room, and how addresses are written in the log.

import type { BSRoomInfo } from '../shared';
import { INSTANCE_ROOM_WAIT_MS } from './constants';
import type { CoreState, IntervalHandle, TimerHandle } from './types';

// A room (or text with one in it) as the console shows it: a private instance's key hidden.
export function roomForLog<T>(room: T): T {
  return (typeof room === 'string' ? room.replace(/ private:\S+/g, ' private:[redacted]') : room) as T;
}

// A page address as the console shows it: a private instance's key in its room (instance=,
// see joinInstanceRoom) hidden, as it lets anyone in and logs can be shared.
export function urlForLog(core: CoreState, url: string): string {
  try {
    const u = new URL(url);
    const room = u.searchParams.get('instance');
    if (room && / private:\S/.test(room)) {
      u.searchParams.set('instance', core.roomForLog(room));
      return u.toString();
    }
    return url;
  } catch (e) {
    return String(url).replace(/(private(?::|%3A))[^&\s]+/gi, '$1[redacted]');
  }
}

/**
 * The room (instance) for this space, from the world's room code:
 * - no code: the space's address, as before;
 * - a code: the space's address and the code, so spaces that happen to pick the same code
 *   don't share a playlist;
 * - "shared:<code>": the code alone, the same room in every world that uses it (how every code
 *   worked before), for linking worlds on purpose.
 * Unity play mode has the same localhost address for every creator, so there the snippet's own
 * id (BSSnippet's per-placement id) is added too, giving each project its own room.
 * `legacy-instance` is the room this code used before, which the server copies a saved
 * playlist from the first time the new room is used.
 */
export function setRoom(core: CoreState, code: string): void {
  const trimmed = String(code || '').trim();
  let room = location.href;
  let legacy = '';
  if (/^shared:/i.test(trimmed)) room = trimmed.slice(7).trim() || location.href;
  else if (trimmed) {
    room = `${location.href} room:${trimmed}`;
    legacy = trimmed;
  }
  const local = /^(localhost|127\.0\.0\.1|\[::1\])$/i.test(location.hostname);
  const placement = local && core.currentScript ? core.currentScript.getAttribute('placement-id') : null;
  if (placement) {
    room += ` snippet:${placement}`;
    legacy = '';
  }
  core.params.instance = room;
  core.params['legacy-instance'] = legacy;
}

/** For a page the player opens in a private or event instance: the world's own room. */
export function worldRoomQuery(core: CoreState): string {
  if (!core.instanceRoomJoined) return '';
  return (
    `&world-instance=${encodeURIComponent(core.params['world-instance'] || '')}` +
    `&world-legacy-instance=${encodeURIComponent(core.params['world-legacy-instance'] || '')}`
  );
}

/**
 * Gives a private instance, or an event's instance, a room of its own: the space's room with
 * " private:<key>" (or " event:<id>") after it. The app strips the query from a space's
 * address, so every instance of a world has the same address, and a private instance's creator
 * (a space admin only in there) could otherwise Admin Take Over the public instance's playlist.
 * The room is joined a moment after the page loads, so this waits for it (scene.GetRoomInfo, or
 * the "instances" "room" host-ext event). An app without private instances answers
 * app_unavailable and keeps the space's room, as does one without GetRoomInfo: the SDK added
 * private instances and GetRoomInfo together, so an app without it has no private instances. If the room never comes, the space's room is
 * kept too, but Admin Take Over is refused (see adminTakeOver), as this may be a private one.
 */
export async function joinInstanceRoom(core: CoreState): Promise<void> {
  core.instanceRoomUnknown = false;
  if (core.roomFromAddress || core.instanceRoomJoined) return;
  const scene = core.banterScene();
  if (!scene || typeof scene.GetRoomInfo !== 'function') return;
  const info = await new Promise<BSRoomInfo | null>(resolve => {
    let done = false;
    let poll: IntervalHandle | null = null;
    let giveUp: TimerHandle | null = null;
    let off: (() => void) | null = null;
    const finish = (v: BSRoomInfo | null): void => {
      if (done) return;
      done = true;
      if (poll !== null) clearInterval(poll);
      if (giveUp !== null) clearTimeout(giveUp);
      try {
        if (off) off();
      } catch (e) {}
      resolve(v);
    };
    const take = (r: BSRoomInfo | null | undefined): void => {
      if (!r) return;
      if (r.ok === false && r.error !== 'loading' && r.error !== 'unavailable') {
        finish(r);
        return;
      }
      if (r.roomKind) finish(r);
    };
    const ask = (): void => {
      if (core.destroyed) {
        finish(null);
        return;
      }
      try {
        // GetRoomInfo resolves through the app; never wait on it longer than the poll.
        Promise.race([scene.GetRoomInfo!(), new Promise<null>(r => setTimeout(() => r(null), 3000))]).then(take, e =>
          console.warn('[Core] GetRoomInfo failed:', e)
        );
      } catch (e) {
        console.warn('[Core] GetRoomInfo failed:', e);
      }
    };
    const onRoom = (e: { detail?: { command?: string; evt?: string; data?: BSRoomInfo } }): void => {
      const d = e && e.detail;
      if (d && d.command === 'instances' && d.evt === 'room') take(Object.assign({ ok: true }, d.data));
    };
    // The timers first, so a finish() from the first ask() or the listener (a player removed
    // meanwhile) clears them, rather than their being made after it and never cleared.
    poll = setInterval(ask, 2000);
    giveUp = setTimeout(() => finish(null), INSTANCE_ROOM_WAIT_MS);
    try {
      if (typeof scene.On === 'function') {
        const r = scene.On('host-ext', onRoom);
        off = typeof r === 'function' ? r : () => scene.removeEventListener && scene.removeEventListener('host-ext', onRoom);
      } else if (typeof scene.addEventListener === 'function') {
        scene.addEventListener('host-ext', onRoom);
        off = () => scene.removeEventListener && scene.removeEventListener('host-ext', onRoom);
      }
    } catch (e) {}
    ask();
  });
  if (core.destroyed) return;
  if (!info) {
    core.instanceRoomUnknown = true;
    console.warn(
      "[Core] The app didn't say which instance this is, so using the world's room. Admin Take Over is off until the page reloads."
    );
    return;
  }
  if (info.ok === false) {
    if (info.error !== 'app_unavailable' && info.error !== 'not_a_world') {
      core.instanceRoomUnknown = true;
      console.warn(
        '[Core] Could not tell which instance this is:',
        info.error,
        info.message,
        "- using the world's room; Admin Take Over is off."
      );
    }
    return;
  }
  // Not the private instance's key: it lets anyone in, and logs can be shared.
  console.log(
    '[Core] Room kind:',
    info.roomKind,
    info.isPrivateInstance
      ? `(private instance${info.key ? ', key [redacted]' : ', no key'})`
      : info.isEventInstance
        ? `(event ${info.eventsV2Id})`
        : ''
  );
  let suffix = '';
  if (info.isPrivateInstance || info.roomKind === 'private') {
    if (!info.key) {
      core.instanceRoomUnknown = true;
      console.warn("[Core] A private instance without a key: using the world's room; Admin Take Over is off.");
      return;
    }
    suffix = ` private:${String(info.key).replace(/\s+/g, '')}`;
  } else if (info.isEventInstance || info.roomKind === 'event') {
    const id = String(info.eventsV2Id || info.key || '').replace(/\s+/g, '');
    if (!id || id === '0') {
      core.instanceRoomUnknown = true;
      console.warn("[Core] An event's instance without an id: using the world's room; Admin Take Over is off.");
      return;
    }
    suffix = ` event:${id}`;
  }
  if (!suffix) return;
  core.instanceRoomJoined = true;
  // The world's own room, for what a viewer keeps across instances (saved lists).
  core.params['world-instance'] = core.params.instance;
  core.params.instance = (core.params.instance || '') + suffix;
  // Only the world's room copies a saved playlist from the code's old room; this one starts new.
  // The old code is kept apart for the lists a viewer saved under it (playlist-panel.js).
  core.params['world-legacy-instance'] = core.params['legacy-instance'];
  core.params['legacy-instance'] = '';
}
