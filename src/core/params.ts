// Settings parsing, room & private/event instance room joining, URL/ID/list parsers,
// saved list formatting, log redaction, and live-stream window helpers.

import type { BSRoomInfo, CoreParams, LiveRange, SavedListItem } from '../shared';
import {
  DEFAULT_KARAOKE_SEARCH_OPTIONS,
  INSTANCE_ROOM_WAIT_MS,
  LIVE_NEAR_S,
  LIVE_WINDOW_S
} from './constants';
import type { CoreState, CurrentScriptLike, IntervalHandle, TimerHandle } from './types';
import { volumeShare } from './world';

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

export function parseParams(core: CoreState, currentScript: CurrentScriptLike): void {
  core.currentScript = currentScript;
  core.params = {} as CoreParams;
  if (core.currentScript) {
    core.createdElements.push(core.currentScript);
  }
  core.setOrDefault('position', '0 0 0');
  core.setOrDefault('rotation', '0 0 0');
  core.setOrDefault('scale', '1 1 1');
  const yScale = Number(String(core.params.scale).split(' ')[1]);
  core.setOrDefault('singer-button-position', `0 ${-yScale * 0.335} 3`);
  core.setOrDefault('singer-button-rotation', '-30 180 0');
  // "world": the singer button's position and rotation are world values (set by snippet.js),
  // not offsets from the buttons.
  core.setOrDefault('singer-button-space', '');
  // Where karaoke's Singers button opens the panel, in the world; empty: just above the button.
  core.setOrDefault('singer-panel-position', '');
  core.setOrDefault('singer-panel-rotation', '');
  core.setOrDefault('button-position', '0 0 0');
  core.setOrDefault('button-rotation', '0 0 0');
  core.setOrDefault('button-scale', '1 1 1');
  // Whether a row has the Playlist (Singers) button: button-playlist for the first row,
  // button-2-playlist and so on for the others, each on its own. Without it there's a gap where
  // it was, so the rows' other buttons stay in the same places.
  core.setOrDefault('button-playlist', 'true');
  // More copies of the button row: button-2-position (and -rotation, -scale), button-3-..., by
  // consecutive numbers. A row is made when its position is set (empty or "0 0 0" is not set,
  // as Unity shows an unset one as 0 0 0); the numbers stop at the first one that isn't.
  core.extraButtonRowNumbers = [];
  for (let n = 2; n < 100; n++) {
    core.setOrDefault(`button-${n}-position`, '');
    const pos = String(core.params[`button-${n}-position`] || '').trim();
    const v = core.vec3(pos, null);
    if (!v || (v.every(x => x === 0) && !core.positionIsSet(`button-${n}-position`))) {
      delete core.params[`button-${n}-position`];
      break;
    }
    core.setOrDefault(`button-${n}-rotation`, '0 0 0');
    core.setOrDefault(`button-${n}-scale`, '1 1 1');
    core.setOrDefault(`button-${n}-playlist`, 'true');
    // Where this row's Playlist button opens the panel (see PlaylistPanel.fixedPlace); empty:
    // where the first row's does.
    core.setOrDefault(`playlist-panel-${n}-position`, '');
    core.setOrDefault(`playlist-panel-${n}-rotation`, '');
    core.extraButtonRowNumbers.push(n);
  }
  core.setOrDefault('box-trigger-enter-enabled', 'false');
  core.setOrDefault('box-trigger-exit-enabled', 'false');
  core.setOrDefault('box-trigger-position', '0 0 0');
  core.setOrDefault('box-trigger-rotation', '0 0 0');
  core.setOrDefault('box-trigger-scale', '1 1 1');
  core.setOrDefault('resolution', core.currentScript && core.currentScript.snippet ? '1280' : '1600');
  // Altspace: "auto" draws the screen from the space page's own browser where the client allows
  // it (see claimSpaceSurface), "false" always opens a browser for it.
  core.setOrDefault('space-screen', 'auto');
  // The world video player's size for files (native-video.js); empty matches the browser.
  core.setOrDefault('native-screen-size', '');
  // YouTube on the world's video player (youtube-native.js) instead of the browser: on by default
  // in snippets (snippet.js), off by default on the old script tag.
  core.setOrDefault('youtube-native', core.currentScript && core.currentScript.snippet ? 'true' : 'false');
  // "false": no PO-token try after YouTube's bot check in YouTube lookups (yt-resolve.js potRetry).
  core.setOrDefault('youtube-po-token', 'true');
  // "true": after YouTube's bot check, the log says which ways of asking YouTube it refuses
  // (youtube-native.js testBlock). Off: it's more asks from a connection YouTube already distrusts.
  core.setOrDefault('youtube-block-test', 'false');
  core.setOrDefault('one-for-each-instance', 'false');
  // The longest a new playlist track waits for every screen to load it, in seconds (0: no wait).
  core.setOrDefault('ready-delay', '8');
  // How long in-world changes to the playlist last once nobody is in the room, in hours (or
  // "30m", "1d"); empty: as long as the server keeps rooms (a week). See server/app.js resetAfterMs.
  core.setOrDefault('playlist-reset-after', '');
  // The room. Pages the player opens get the finished room in their address (?instance=). Only
  // those pages (on the player's own server) take it from there: a space's own address can have
  // ?instance= too (a private copy of the space), and that's already part of the room.
  const ownPage = !!core.hostUrl && location.host === core.hostUrl;
  const roomFromAddress = ownPage && !core.currentScript.getAttribute('instance') && core.urlParams.has('instance');
  core.roomFromAddress = roomFromAddress;
  if (ownPage) core.setOrDefault('instance', '');
  else core.params.instance = core.currentScript.getAttribute('instance') || '';
  if (!roomFromAddress) core.setRoom(core.params.instance || '');
  // A page the player opens gets the room's old code too, so whichever page joins first copies it.
  else {
    core.params['legacy-instance'] = core.urlParams.get('legacy-instance') || '';
    // The world's room without the instance's part (joinInstanceRoom), for saved lists.
    // The space page sends it (worldRoomQuery); without it (an older page), the instance's part
    // is the room's ending, which joinInstanceRoom adds last.
    core.params['world-instance'] = core.urlParams.has('world-instance')
      ? core.urlParams.get('world-instance') || ''
      : String(core.params.instance || '').replace(/ (?:private|event):\S+$/, '');
    // And its old code, which a private instance's page isn't sent: what follows " room:" in the
    // world's room, as the server reads it (server/app.js createVideoPlayer). Not in Unity play
    // mode, whose rooms (" snippet:") have no old code.
    const world = core.params['world-instance'] || '';
    const at = world.indexOf(' room:');
    core.params['world-legacy-instance'] =
      core.params['legacy-instance'] ||
      core.urlParams.get('world-legacy-instance') ||
      (at !== -1 && world.indexOf(' snippet:') === -1 ? world.slice(at + 6) : '');
  }
  core.setOrDefault('playlist', '');
  core.setOrDefault('volume', '40');
  core.setOrDefault('mute', 'false');
  core.setOrDefault('captions', 'true');
  // Shows the screen page's size, zoom and pixel ratio on the screen, for checking its fit.
  core.setOrDefault('screen-debug', 'false');
  core.setOrDefault('untrusted-links', 'false');
  core.setOrDefault('mature-links', 'false');
  core.setOrDefault('is3d', 'false');
  core.setOrDefault('announce', 'true');
  core.setOrDefault('announce-four-twenty', 'false');
  // Optional buttons in the row under the screen: Reload (this viewer's screen) and Play/Pause
  // (only the host sees it). "false" leaves the row as it was before them.
  core.setOrDefault('reload-button', 'true');
  core.setOrDefault('play-pause-button', 'true');
  core.setOrDefault('hand-controls', 'false');
  // Where the hand buttons start: auto (left wrist in VR, big view corner on desktop), left, right,
  // view, big-corner, corner, front or off. Each viewer can choose another in the panel (HAND_PLACES).
  // The wrists are for VR and the corners for desktop: a place the viewer can't see is auto for them.
  core.setOrDefault('hand-controls-place', 'auto');
  // Fine-tunes where the hand buttons sit on the wrist, in the left hand's own Unity axes
  // (mirrored for the right): "x y z" metres and "x y z" degrees. Empty uses the built-in layout.
  core.setOrDefault('hand-controls-position', '');
  core.setOrDefault('hand-controls-rotation', '');
  // Whether the hand controls have the Playlist (Singers) button.
  core.setOrDefault('hand-controls-playlist', 'true');
  core.setOrDefault('playlist-panel-front-height', '1.4');
  core.setOrDefault('mip-maps', '1');
  core.setOrDefault('spatial', 'true');
  core.setOrDefault('geometry', 'false');
  core.setOrDefault('spatial-min-distance', '5');
  core.setOrDefault('spatial-max-distance', '40');
  // "false" hides the "(spatial) vol" notices as the volume fades with distance (see player.js setVolume).
  core.setOrDefault('spatial-toasts', 'true');
  // true = 3D sound from the screen, false = 2D in both ears, and where the sound comes from ("x y z", empty: the screen).
  core.setOrDefault('audio-3d', 'true');
  core.setOrDefault('audio-position', '');
  core.setOrDefault('audio-position-left', '');
  core.setOrDefault('audio-position-right', '');
  core.setOrDefault('youtube', 'https://www.youtube.com/watch?v=GiwStUzx8fg');
  core.setOrDefault('start', '0');
  // In-world playlist panel (new SDK), in the same A-Frame units as "position"/"rotation".
  // playlist-panel-position places it in the world, and playlist-panel-rotation is then a world
  // rotation (empty = the screen's). Otherwise offset/rotation are relative to the screen, and an
  // empty offset puts it just right of the screen.
  core.setOrDefault('playlist-ui', 'auto');
  core.setOrDefault('playlist-panel-position', '');
  core.setOrDefault('playlist-panel-offset', '');
  core.setOrDefault('playlist-panel-rotation', '');
  core.setOrDefault('playlist-panel-scale', '1');

  // Saved playlists for the Lists view: comma separated YouTube playlists and list links.
  core.setOrDefault('playlists', '');
  // The quick options under karaoke's search, comma separated: words each adds to the search,
  // and "silence", which searches for a silent track. Empty: the default list; "none": no options.
  core.setOrDefault('karaoke-search-options', '');
  core.karaokeSearchOptions = core.parseSearchOptions(core.params['karaoke-search-options']);

  if (core.params.playlist) {
    // A YouTube playlist, or a link to a list of links (a .txt or .m3u file, a Google Doc, a
    // Drive folder, an archive.org item), which the server reads.
    const extractedId = core.getPlaylistId(core.params.playlist) || core.getListLink(core.params.playlist);
    if (!extractedId) {
      console.warn(
        `Could not extract a valid playlist ID or list link from provided playlist parameter: "${core.params.playlist}". It will be ignored.`
      );
    }
    core.params.playlist = extractedId || '';
  }

  core.params.volume = Number(core.params.volume);
  core.params['mip-maps'] = Number(core.params['mip-maps']);
  core.tempVolume = Math.round(core.params.volume * volumeShare().scale);
  core.params.mute = core.params.mute === 'true' ? 'true' : 'false';
  // Closed captions, for this viewer only. The setting is the default; loadCaptionsPref() and
  // setCaptions() change it.
  core.captions = String(core.params.captions).toLowerCase() !== 'false';
  // Lyrics too are for this viewer, by themselves in karaoke until they choose (see setLyrics).
  core.lyrics = 'auto';
  // Links from any site (video files, streams) besides YouTube, Twitch and Vimeo. Off unless the
  // world's owner turns it on, as those links aren't moderated.
  core.allowUntrusted = String(core.params['untrusted-links']).toLowerCase() === 'true';
  // Titles for adults from Tubi (R, TV-MA, not rated) and the Internet Archive (its adult films).
  // Off unless the world's owner turns it on, as neither site asks for a viewer's age. Links from
  // any site turn it on too: a file from anywhere has no rating to check, so they'd get round it.
  core.allowMature = String(core.params['mature-links']).toLowerCase() === 'true' || core.allowUntrusted === true;
  if (core.params['one-for-each-instance'] === 'true' && window.user && window.user.instance) {
    core.params.instance = (core.params.instance || '') + window.user.instance;
    // The old room had the same ending (it was the code and this), so the server can match it.
    if (core.params['legacy-instance']) core.params['legacy-instance'] += window.user.instance;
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

// karaoke-search-options as a list (see parseParams): each entry trimmed, repeats left out.
export function parseSearchOptions(value: unknown): string[] {
  const text = String(value == null ? '' : value).trim();
  if (!text) return DEFAULT_KARAOKE_SEARCH_OPTIONS.slice();
  if (text.toLowerCase() === 'none') return [];
  const seen = new Set<string>();
  return text
    .split(',')
    .map(s => s.trim().replace(/\s+/g, ' '))
    .filter(s => {
      const key = s.toLowerCase();
      if (!s || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

// Whether a "0 0 0" button position was set on purpose: snippet.js says so when an offset from
// the screen (controls-follow-screen) lands exactly at the world's origin.
export function positionIsSet(core: CoreState, attr: string): boolean {
  const src = core.currentScript;
  try {
    return !!(src && typeof src.getAttribute === 'function' && src.getAttribute(`${attr}-is-set`) === 'true');
  } catch (e) {
    return false;
  }
}

export function setOrDefault(core: CoreState, attr: string, defaultValue: string): void {
  const value = core.currentScript ? core.currentScript.getAttribute(attr) : null;
  // A true/false setting from a snippet checkbox may come as "True"/"False", or empty when it's
  // unticked. Empty must mean false here, not the default, or unticking a box that's on by
  // default (spatial) would do nothing.
  if (defaultValue === 'true' || defaultValue === 'false') {
    const v = String(value == null ? '' : value).trim().toLowerCase();
    if (v === 'true' || v === 'false') {
      core.params[attr] = v;
      return;
    }
    if (value != null && v === '') {
      core.params[attr] = 'false';
      return;
    }
  }
  core.params[attr] = value || (core.urlParams.has(attr) ? core.urlParams.get(attr) : defaultValue);
}

/**
 * Where the current track's live point is, in its own time, when it's a live video whose live
 * point is known: what the progress bar runs to and seeks can reach. 0 otherwise.
 */
export function liveEnd(core: CoreState, serverNow: number): number {
  const p = core.player;
  const v = p && p.playlist && p.currentTrack !== undefined ? p.playlist[p.currentTrack] : undefined;
  return v && v.live && v.liveStart ? Math.max(0, serverNow - v.liveStart) : 0;
}

/**
 * The part of the current live video a seek can reach: from LIVE_WINDOW_S before its live point
 * (or its start) to the live point. Null when it isn't a live video whose live point is known.
 */
export function liveRange(core: CoreState, serverNow: number): LiveRange | null {
  const end = core.liveEnd(serverNow);
  return end > 0 ? { start: Math.max(0, end - LIVE_WINDOW_S), end } : null;
}

/**
 * A live video's time as how far behind its live point it is: "LIVE" at the live point, else
 * "-1:23:45 / LIVE" (in the caller's timeCode). Months into a stream, its own time means nothing.
 */
export function liveTimeText(t: number, range: LiveRange, timeCode: (s: number) => string): string {
  const behind = range.end - t;
  return behind < LIVE_NEAR_S ? 'LIVE' : `-${timeCode(behind)} / LIVE`;
}

/** Whether a live video's time is at its live point (see liveTimeText). */
export function atLivePoint(t: number, range: LiveRange | null): boolean {
  return !!range && range.end - t < LIVE_NEAR_S;
}

// A YouTube video id from a bare id or a YouTube link, or false (see MediaSources.youtubeId).
export function getId(url: string): string | false {
  if (!url) return false;
  url = url.trim();
  if (url.length === 11 && /^[a-zA-Z0-9_-]{11}$/.test(url)) {
    return url;
  }
  if (window.MediaSources && MediaSources.youtubeId) return MediaSources.youtubeId(url);
  // Before media-sources.js has loaded: the same rule, only YouTube's own hosts.
  if (!/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)(?:[\/?#:]|$)/i.test(url)) {
    return false;
  }
  const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|shorts\/|live\/|watch\?v=|\&v=)([^#\&\?\/]*).*/;
  const match = url.match(regExp);
  return match && match[2].length === 11 ? match[2] : false;
}

// A YouTube playlist id from a bare id or any link with list= in it (a playlist page, or a
// video in a playlist), or null. The same kinds as the server takes (server/lists.js): playlists
// (PL), albums (OLAK5uy_), a channel's uploads (UU) and favourites (FL); not mixes (RD).
export function getPlaylistId(urlOrId: string): string | null {
  const s = String(urlOrId || '').trim();
  const kind = /^(PL|OLAK5uy_|UU|FL)[A-Za-z0-9_-]{10,}$/;
  if (kind.test(s)) return s;
  // Only YouTube's own links, as on the server: a list file's link may have list= in it too.
  if (!/^(?:[a-z][a-z0-9+.-]*:\/\/)?(?:[a-z0-9-]+\.)*(?:youtube\.com|youtube-nocookie\.com|youtu\.be)(?:[\/?#:]|$)/i.test(s)) {
    return null;
  }
  const match = /[?&]list=([^#&?]+)/.exec(s);
  return match && kind.test(match[1]) ? match[1] : null;
}

// A link that may be a list of links (a .txt or .m3u file, a Google Doc, a Drive folder, an
// archive.org item), or null. Only the server can tell for sure, as it reads the file; this
// only rules out what can't be one (YouTube links, single videos and streams, non-links).
export function getListLink(input: string): string | null {
  const s = String(input || '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(s) || s.length > 2000) return null;
  const media = window.MediaSources ? MediaSources.detect(s) : null;
  // Drive file links play as videos, but as a playlist setting they are text files of links. A
  // Tubi series is a list of its episodes, and an archive.org item page (not one of its files) a
  // list of its videos (the server reads both as lists).
  const archiveItem = media && media.type === 'archive' && !media.file && /^\/details\//i.test(new URL(s).pathname);
  if (media && !media.drive && !(media.type === 'tubi' && media.kind === 'series') && !archiveItem) return null;
  return s;
}

// A single video or stream link (YouTube, Twitch, a .m3u8 or VRCDN stream...), or null. In the
// playlists setting one shows in Lists as a list of just that video.
export function getSingleLink(input: string): string | null {
  const s = String(input || '').trim();
  if (!/^https?:\/\/[^\s]+$/i.test(s) || s.length > 2000 || !window.MediaSources) return null;
  return MediaSources.detect(s) ? s : null;
}

// The saved playlists for the Lists view: the default playlist (the playlist setting), then the
// playlists setting's comma separated YouTube playlists, list links and single video or stream
// links, at most 10.
export function getSavedLists(core: CoreState): SavedListItem[] {
  const out: SavedListItem[] = [];
  const seen = new Set<string>();
  const add = (raw: string | undefined, isDefault: boolean): void => {
    const s = String(raw || '').trim().replace(/[\s,]+$/, ''); // a stray comma at the end
    const id = s && (core.getPlaylistId(s) || core.getListLink(s) || (!isDefault && core.getSingleLink(s)));
    if (!id || seen.has(id) || out.length >= 10) return;
    seen.add(id);
    out.push({ id, label: core.listLabel(id), isDefault: !!isDefault });
  };
  add(core.params && core.params.playlist, true);
  String((core.params && core.params.playlists) || '')
    .split(/\s*,\s*(?=https?:\/\/|PL|OLAK5uy_|UU|FL)|\s*\n\s*/)
    .forEach(s => add(s, false));
  return out;
}

// A name for a saved list until the server says what it's called.
export function listLabel(core: CoreState, id: string): string {
  if (core.getPlaylistId(id)) return 'YouTube playlist';
  const single = core.getSingleLink(id) && MediaSources.detect(id);
  if (single && single.type !== 'archive') {
    const names: Record<string, string> = {
      youtube: 'YouTube video',
      twitch: single.channel ? `Twitch: ${single.channel}` : 'Twitch video',
      twitchclip: 'Twitch clip',
      vimeo: 'Vimeo video',
      vdoninja: 'VDO.Ninja stream',
      sdq: `Screen share: ${single.room}`,
      hls: 'Stream',
      mpegts: single.live ? 'Live stream' : 'Video',
      file: 'Video file',
      tubi: single.kind === 'series' ? 'Tubi series' : 'Tubi video',
      nasa: 'NASA+ video',
      eso: 'ESO video',
      radio: 'Radio station',
      bilibili: 'Bilibili video',
      beatsaver: 'BeatSaver song',
      soundcloud: 'SoundCloud song',
      audiomack: 'Audiomack song',
      mixcloud: 'Mixcloud show',
      audius: 'Audius song',
      hayasaka: 'Hayasaka song',
      image: 'Image'
    };
    return names[single.type] || 'Video';
  }
  try {
    const u = new URL(id);
    if (/docs\.google\.com$/i.test(u.hostname)) return 'Google Doc';
    if (/drive\.google\.com$/i.test(u.hostname)) {
      return /folders|embeddedfolderview/.test(u.pathname) ? 'Google Drive folder' : 'Google Drive file';
    }
    if (/archive\.org$/i.test(u.hostname)) return `archive.org: ${u.pathname.split('/').filter(Boolean)[1] || 'item'}`;
    if (/tubitv\.com$/i.test(u.hostname)) {
      return `Tubi: ${(u.pathname.split('/').filter(Boolean)[1] || 'category').replace(/_/g, ' ')}`;
    }
    if (/plus\.nasa\.gov$/i.test(u.hostname)) return 'NASA+ series';
    if (/(^|\.)eso\.org$/i.test(u.hostname)) return 'ESO videos';
    if (/(^|\.)esahubble\.org$/i.test(u.hostname)) return 'ESA/Hubble videos';
    let name = u.pathname.split('/').filter(Boolean).pop() || u.hostname;
    try {
      name = decodeURIComponent(name);
    } catch (e) {}
    return name.replace(/\.(txt|m3u)$/i, '') || u.hostname;
  } catch (e) {
    return 'Playlist';
  }
}
