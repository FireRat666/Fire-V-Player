// Reading the snippet's settings.

import type { CoreParams } from '../shared';
import { DEFAULT_KARAOKE_SEARCH_OPTIONS } from './constants';
import type { CoreState, CurrentScriptLike } from './types';
import { volumeShare } from './world';

export function parseParams(core: CoreState, currentScript: CurrentScriptLike): void {
  core.currentScript = currentScript;
  core.params = {} as CoreParams;
  if (core.currentScript) {
    core.createdElements.push(core.currentScript);
  }
  core.setOrDefault('position', '0 0 0');
  core.setOrDefault('rotation', '0 0 0');
  core.setOrDefault('scale', '1 1 1');
  const yScale = core.vec3(core.params.scale, [1, 1, 1])[1];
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

  // Started again by an update (update.ts): as this viewer had it, not the world's defaults.
  const keep = (window.FireVPlayer || {}).keep;
  if (keep) {
    core.params.volume = keep.volume;
    core.params.mute = String(keep.mute);
    core.params.captions = String(keep.captions);
    core.autoSync = keep.autoSync;
    core.connectedOnce = true; // the same visit (see websocket-connection.ts)
  }

  core.params.volume = Number(core.params.volume);
  core.params['mip-maps'] = Number(core.params['mip-maps']);
  core.tempVolume = Math.round(core.params.volume * volumeShare().scale);
  core.params.mute = core.params.mute === 'true' ? 'true' : 'false';
  // Closed captions, for this viewer only. The setting is the default; loadCaptionsPref() and
  // setCaptions() change it.
  core.captions = String(core.params.captions).toLowerCase() !== 'false';
  // Lyrics too are for this viewer, by themselves in karaoke until they choose (see setLyrics).
  core.lyrics = (keep && keep.lyrics) || 'auto';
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
