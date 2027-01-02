// One row of the list, for each kind of item: its picture, text and buttons.

import {
  addVideo,
  addWaits,
  canAdd,
  isInQueue,
  isPreviewing,
  previewSong,
  send,
  setTab,
  singIt,
  stopPreview
} from './actions';
import { showEpisodes } from './browse';
import { setRowLines } from './build-views';
import { THUMB_VISIT } from './constants';
import { changed } from './elements';
import type { PlayerStateData, SavedListItem, SingerItem, VideoItem, WaitingVideoItem } from './external';
import { sourceName, timeCode } from './math';
import {
  appendList,
  readingHere,
  removeExtraList,
  removeList,
  replaceWithList,
  requestList,
  shareList,
  toggleList,
  unshareList
} from './saved-lists';
import { TIPS } from './tips';
import type { ListDataNone, ListEntry, PanelState, RowButtonDef, RowSlot } from './types';

// YouTube's search thumbnails (e.g. .../hq720.jpg?sqp=...&rs=...) are often WebP despite the
// .jpg name, and Unity can't decode WebP, so they fail to load. /vi/<id>/mqdefault.jpg is
// always a JPEG (320x180, the same shape as the thumbnail box).
// Tubi's pictures are often WebP too (its picture server sends WebP unless asked for a JPEG,
// and Unity can't ask), so they come through the server, which asks (/api/tubi-picture).
export function thumbUrl(panel: PanelState, url: string | null | undefined, link: string | null | undefined): string {
  const fromThumb = /^https?:\/\/i\d*\.ytimg\.com\/vi(?:_webp)?\/([a-zA-Z0-9_-]{11})\//.exec(String(url || ''));
  const id = (fromThumb && fromThumb[1]) || (link && panel.core.getId ? panel.core.getId(link) : null);
  let out = id ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : String(url || '');
  if (!id && /^https:\/\/canvas-lb\.tubitv\.com\//.test(out) && panel.core.hostUrl) {
    out = `${panel.core.getProtocol()}://${panel.core.hostUrl}/api/tubi-picture?u=${encodeURIComponent(out)}`;
  }
  if (!/^https?:\/\//.test(out)) return out;
  return `${out}${out.includes('?') ? '&' : '?'}fvp=${THUMB_VISIT}`;
}
export function setThumb(panel: PanelState, slot: RowSlot, url: string | null | undefined, link: string | null | undefined): void {
  const resolved = thumbUrl(panel, url, link);
  if (slot.thumbIcon) {
    // A row with no picture shows a glyph in its place.
    const icon = resolved ? '' : slot.isList ? 'bookmark' : 'videocam';
    if (icon && changed(panel, slot.thumbIcon, 'icon', icon)) slot.thumbIcon.icon = icon;
    panel.display(slot.thumbIcon, !!icon);
  }
  const safe = resolved ? String(resolved).replace(/["\\\n\r]/g, '') : '';
  const value = safe ? `url("${safe}")` : 'none';
  if (!changed(panel, slot.thumb, 'backgroundImage', value)) return;
  // Only ever the picture itself: 'none' and then the picture straight after can leave the row
  // blank.
  slot.thumb.SetStyles({ backgroundImage: value });
  reapplyThumbsSoon(panel); // also for 'none': a picture still loading from before can land later
}

// Unity downloads each picture and shows it when it arrives, even if the row has moved on to
// another page by then (UIElementBridge.SetBackgroundImage), so a late one from a page already
// left can replace the right one. Setting each row's picture again a little later puts the
// right one back (by then it's in Unity's cache, so it shows at once) and retries a failed one,
// a row at a time so they don't all load at once.
export function reapplyThumbsSoon(panel: PanelState): void {
  (panel.thumbTimers || []).forEach(t => clearTimeout(t));
  panel.thumbTimers = [];
  for (const delay of [1500, 5000]) {
    (panel.rows || []).forEach((slot, k) => {
      panel.thumbTimers!.push(
        setTimeout(() => {
          if (panel.destroyed) return;
          const r = panel.cache.get(slot.row);
          if (r && r.display === 'none') return; // a row not in use
          const c = panel.cache.get(slot.thumb);
          const value = c && c.backgroundImage;
          if (typeof value !== 'string' || !value) return;
          try {
            slot.thumb.SetStyles({ backgroundImage: value });
          } catch (e) {}
        }, delay + k * 150)
      );
    });
  }
}
export function setButtons(panel: PanelState, slot: RowSlot, defs: RowButtonDef[]): void {
  for (let b = 0; b < slot.buttons.length; b++) {
    const d = defs[b];
    const btn = slot.buttons[b];
    panel.display(btn, !!d);
    slot.actions[b] = d ? d.fn : null;
    slot.tips[b] = d ? d.tip : '';
    if (d) {
      panel.setText(btn, d.text);
      // A button with no colour of its own is outlined (see kitButton).
      panel.setStyle(btn, 'backgroundColor', d.color || '#455a64');
    }
  }
}
export function fillPlaylistRow(
  panel: PanelState,
  slot: RowSlot,
  v: VideoItem,
  i: number,
  player: PlayerStateData,
  host: boolean
): void {
  const isCurrent = player.currentTrack === i;
  const by = v.user && v.user.name ? v.user.name : panel.tr('Unknown');
  const showVotes = !!player.canVote && !isCurrent;
  // The votes are a count pill.
  panel.display(slot.votes, showVotes);
  const n = String(v.votes || 0);
  if (showVotes && changed(panel, slot.votes, 'count', n)) slot.votes.count = n;
  panel.setStyle(slot.row, 'backgroundColor', isCurrent ? '#3949ab' : i % 2 === 0 ? '#2a2a33' : '#31313c');
  panel.setText(slot.title, `${i + 1}. ${v.title || panel.tr('Untitled')}`, true);
  const dur = v.duration ? timeCode(v.duration / 1000) : '';
  setRowLines(panel, slot, [isCurrent ? panel.tr(player.repeat ? 'Now playing, on repeat' : 'Now playing') : '', panel.tr('Added by {name}', { name: by })], dur);
  setThumb(panel, slot, v.thumbnail, v.link);

  const defs: RowButtonDef[] = [];
  if (!isCurrent) {
    if (host) defs.push({ text: '▶', tip: TIPS.rowPlay, color: '#2e7d32', fn: () => { send(panel, Commands.SET_TRACK, { index: i, link: v.link }); } });
    if (player.canVote) {
      defs.push({ text: '▲', tip: TIPS.voteUp, fn: () => { send(panel, Commands.UP_VOTE, v.link); } });
      defs.push({ text: '▼', tip: TIPS.voteDown, fn: () => { send(panel, Commands.DOWN_VOTE, v.link); } });
    } else if (host) {
      const len = (player.playlist || []).length;
      const now = typeof player.currentTrack === 'number' ? player.currentTrack : 0;
      // Not on the one that's next already (the first, after the last one).
      if (i !== (now + 1) % len) {
        defs.push({
          text: '▶|',
          tip: TIPS.rowNext,
          fn: () => {
            if (send(panel, Commands.MOVE_PLAYLIST_ITEM, { url: v.link, next: true })) panel.setStatus(`"${v.title}" plays next`);
          }
        });
      }
      if (i > 0) defs.push({ text: '⬆', tip: TIPS.up, fn: () => { send(panel, Commands.MOVE_PLAYLIST_ITEM, { url: v.link, index: i - 1 }); } });
      if (i < len - 1) defs.push({ text: '⬇', tip: TIPS.down, fn: () => { send(panel, Commands.MOVE_PLAYLIST_ITEM, { url: v.link, index: i + 1 }); } });
    }
    // With voting on too: votes decide the order, but what's there at all is the host's.
    if (host) defs.push({ text: '✕', tip: TIPS.remove, color: '#c62828', fn: () => { send(panel, Commands.REMOVE_PLAYLIST_ITEM, { index: i, link: v.link }); } });
  }
  setButtons(panel, slot, defs);
}

// Playlist mode: a video added while the player was locked, waiting after the playlist until the
// host approves (✓, it goes to the end) or rejects it (✕). Whoever added it can take it back.
// `w` is { v: video, id, name, p }.
export function fillWaitingRow(panel: PanelState, slot: RowSlot, w: WaitingVideoItem, host: boolean): void {
  const v: Partial<VideoItem> = w.v || {};
  const me = !!(window.user && w.id === window.user.id);
  panel.setStyle(slot.row, 'backgroundColor', '#4a3f1e');
  panel.setText(slot.title, v.title || panel.tr('Untitled'), true);
  const dur = v.duration ? timeCode(v.duration / 1000) : '';
  setRowLines(
    panel,
    slot,
    [panel.tr('Waiting for the host to approve'), me ? panel.tr('added by you') : panel.tr('added by {name}', { name: w.name || panel.tr('someone') })],
    dur
  );
  setThumb(panel, slot, v.thumbnail, v.link);
  const defs: RowButtonDef[] = [];
  if (host) defs.push({ text: '✓', tip: TIPS.approve, color: '#2e7d32', fn: () => { send(panel, Commands.APPROVE_VIDEO, v.link); } });
  if (host || me) defs.push({ text: '✕', tip: host ? TIPS.reject : TIPS.takeBack, color: '#c62828', fn: () => { send(panel, Commands.REJECT_VIDEO, v.link); } });
  setButtons(panel, slot, defs);
}

// Karaoke: one singer in the queue. `s` is { id, name, v: video, a: approved }. A song added
// while the player was locked waits (a === false) until the host approves or rejects it.
export function fillSingerRow(
  panel: PanelState,
  slot: RowSlot,
  s: SingerItem,
  i: number,
  singers: SingerItem[],
  host: boolean
): void {
  const me = !!(window.user && s.id === window.user.id);
  const v: Partial<VideoItem> = s.v || {};
  const waiting = s.a === false;
  panel.setStyle(slot.row, 'backgroundColor', waiting ? '#4a3f1e' : me ? '#2e4a3a' : i % 2 === 0 ? '#2a2a33' : '#31313c');
  panel.setText(slot.title, `${i + 1}. ${s.name || panel.tr('Someone')}${me ? ` (${panel.tr('you')})` : ''}`, true);
  const dur = v.duration ? timeCode(v.duration / 1000) : '';
  setRowLines(
    panel,
    slot,
    [`${waiting ? panel.tr('Waiting for the host to approve') + ':  ' : panel.tr('will sing') + ' '}${v.title || panel.tr('a song')}`],
    dur
  );
  setThumb(panel, slot, v.thumbnail, v.link);

  const defs: RowButtonDef[] = [];
  if (waiting) {
    if (host) {
      defs.push({ text: '✓', tip: TIPS.approve, color: '#2e7d32', fn: () => { send(panel, Commands.APPROVE_SINGER, s.id); } });
      defs.push({ text: '✕', tip: TIPS.reject, color: '#c62828', fn: () => { send(panel, Commands.REMOVE_FROM_PLAYERS, s.id); } });
    } else if (me) {
      defs.push({ text: '✕ Leave', tip: TIPS.leave, color: '#c62828', fn: () => { send(panel, Commands.REMOVE_FROM_PLAYERS, s.id); } });
    }
  } else {
    // The host can start any singer. Otherwise, while unlocked, only the next singer can start
    // their own song, and only once nothing is playing, so nobody cuts into someone's song.
    const p = panel.core.player || {};
    const next = singers.find(x => x.a !== false);
    const playing = !!(p.playlist && p.playlist.length);
    if (host || (me && next === s && !p.locked && !playing)) {
      defs.push({
        text: '▶ Sing',
        tip: TIPS.startSong,
        color: '#2e7d32',
        fn: () => {
          stopPreview(panel, true);
          send(panel, Commands.PLAY_KARAOKE_TRACK, host && next !== s ? { userId: s.id } : null);
        }
      });
    }
    if (host || me) {
      defs.push({ text: me ? '✕ Leave' : '✕', tip: me ? TIPS.leave : TIPS.removeSinger, color: '#c62828', fn: () => { send(panel, Commands.REMOVE_FROM_PLAYERS, s.id); } });
    }
  }
  if (host) {
    if (i > 0) defs.push({ text: '⬆', tip: TIPS.up, fn: () => { send(panel, Commands.MOVE_SINGER, { userId: s.id, direction: 'up' }); } });
    if (i < singers.length - 1) defs.push({ text: '⬇', tip: TIPS.down, fn: () => { send(panel, Commands.MOVE_SINGER, { userId: s.id, direction: 'down' }); } });
  }
  setButtons(panel, slot, defs.slice(0, 4));
}
export function fillSearchRow(
  panel: PanelState,
  slot: RowSlot,
  v: VideoItem,
  host: boolean,
  inPlaylist: Set<string> | null
): void {
  const added = !panel.karaoke && !!inPlaylist && inPlaylist.has(v.link);
  const waits = !panel.karaoke && !added && !!panel.waitingLinks && panel.waitingLinks.has(v.link);
  const previewing = panel.karaoke && isPreviewing(panel, v);
  panel.setStyle(slot.row, 'backgroundColor', previewing ? '#1e3a5f' : added ? '#1b3a2a' : '#2a2a33');
  panel.setText(slot.title, v.title || panel.tr('Untitled'), true);
  const channel = v.channel && v.channel.name ? v.channel.name : '';
  const dur = typeof v.duration === 'number' && v.duration > 0 ? timeCode(v.duration / 1000) : '';
  setRowLines(
    panel,
    slot,
    [panel.tr(previewing ? 'Previewing on your screen' : added ? 'In the playlist' : waits ? 'Waiting for the host' : ''), channel],
    dur
  );
  setThumb(panel, slot, v.thumbnail, v.link);

  if (panel.karaoke) {
    const defs: RowButtonDef[] = [
      {
        text: previewing ? '■ Stop' : '▶ Preview',
        tip: previewing ? TIPS.previewStop : TIPS.preview,
        color: previewing ? '#c62828' : '#00838f',
        fn: () => previewSong(panel, v)
      }
    ];
    if (!isInQueue(panel)) defs.push({ text: '♪ Sing It', tip: TIPS.sing, color: '#2e7d32', fn: () => singIt(panel, v) });
    setButtons(panel, slot, defs);
    return;
  }
  // A Tubi series is a list of episodes: they open in Lists, to pick from.
  const media = window.MediaSources ? MediaSources.detect(v.link) : null;
  if (media && media.type === 'tubi' && media.kind === 'series') {
    setButtons(panel, slot, [{ text: '▼ Episodes', tip: TIPS.episodes, color: '#6a1b9a', fn: () => showEpisodes(panel, v.link) }]);
    return;
  }
  // Adding stays on the results, so several can be added from one search.
  // Play comes first, on the left, as in the playlist.
  const defs: RowButtonDef[] = [];
  if (host) {
    defs.push({
      text: '▶ Now',
      tip: TIPS.rowPlay,
      color: '#2e7d32',
      fn: () => {
        send(panel, Commands.ADD_AND_PLAY, v);
        setTab(panel, 'playlist');
      }
    });
  }
  if (!added && !waits && (canAdd(panel) || addWaits(panel))) defs.push({ text: '+ Add', tip: addWaits(panel) ? TIPS.rowAsk : TIPS.rowAdd, fn: () => addVideo(panel, v) });
  if (host) {
    defs.push({
      text: '▶| Next',
      tip: TIPS.rowNext,
      fn: () => {
        send(panel, Commands.ADD_AND_PLAY_NEXT, v);
        panel.setStatus(`"${v.title}" plays next`);
      }
    });
  }
  setButtons(panel, slot, defs);
}

// Lists tab: a saved list. Open shows its videos under it; Add All puts them all at the end of
// the playlist; Replace (host) makes it the playlist.
export function fillListRow(
  panel: PanelState,
  slot: RowSlot,
  list: SavedListItem,
  host: boolean,
  allowAdd: boolean
): void {
  const data = panel.listData.get(list.id) || ({ state: 'none' } as ListDataNone);
  const isOpen = panel.openListId === list.id;
  panel.setStyle(slot.row, 'backgroundColor', isOpen ? '#283593' : '#37474f');
  const name = (!list.room && data.state === 'ready' && data.title) || list.label;
  // Each in its own tr(), so scripts/translate-i18n.js finds them.
  const tagWord = list.isDefault ? panel.tr('default') : list.room ? panel.tr('temporary') : list.shared ? panel.tr('shared') : list.user ? panel.tr('mine') : '';
  // Open / Close beside it says whether it's open, so the name needs no marker.
  const tag = tagWord ? ` (${tagWord})` : '';
  panel.setText(slot.title, `${name}${tag}`, true);
  let sub: string;
  if (data.state === 'loading') sub = panel.tr('Loading...');
  else if (data.state === 'error') sub = data.error;
  else if (data.state === 'ready') {
    const n = data.items.length;
    sub = `${panel.tr(n === 1 ? '{count} video' : '{count} videos', { count: n })}${data.truncated ? ` (${panel.tr('the first ones')})` : ''}${data.skipped ? `, ${panel.tr('{count} skipped', { count: data.skipped })}` : ''}`;
    // Not all of it came. Read on this device, + All adds the episodes listed here; from the
    // server, + All reads it again, so it may add more (or other) episodes.
    if (data.partial) {
      sub += ` (${data.device ? panel.tr('incomplete: + All adds the ones listed') : panel.tr('incomplete: some episodes may be missing')})`;
    }
  } else {
    sub = panel.tr('Press Open to see what is in it');
  }
  // Nobody should count on one of these being here next time. Before the name, which may be cut short.
  if (list.room) sub += `  -  ${panel.tr('any host can remove it')}`;
  if (list.shared && list.by) sub += `  -  ${panel.tr('saved by {name}', { name: list.by })}`;
  setRowLines(panel, slot, [sub], '');
  const first = data.state === 'ready' && data.items[0];
  setThumb(panel, slot, first ? first.thumbnail : '', first ? first.link : '');

  const isDevice = data.state === 'ready' && !!data.device;
  const defs: RowButtonDef[] = [{ text: isOpen ? '▲ Close' : '▼ Open', tip: isOpen ? TIPS.listClose : TIPS.listOpen, color: '#455a64', fn: () => toggleList(panel, list.id) }];
  if (data.state === 'error') defs.push({ text: '↻ Retry', tip: TIPS.listRetry, fn: () => requestList(panel, list.id, true) });
  else {
    // While it's being read on this device, + All, Replace and Share wait for it.
    const reading = readingHere(panel, list.id);
    if (allowAdd && !reading) defs.push({ text: '+ All', tip: TIPS.listAppend, fn: () => appendList(panel, list.id) });
    // A viewer's own list has Share and Remove after these.
    // A list read on this device (a Tubi series) is one the server may not be able to load.
    if (host && !list.user && !isDevice && !reading) {
      defs.push({ text: '⇄ Replace', tip: TIPS.listReplace, color: '#2e7d32', fn: () => replaceWithList(panel, list.id) });
    }
  }
  // Shared lists can be taken out by whoever may add (the host, or anyone while unlocked); a
  // viewer's own list can be shared, or taken out again.
  if (list.shared) {
    if (list.room ? host : allowAdd) defs.push({ text: '✕', tip: TIPS.listRemoveAll, color: '#c62828', fn: () => unshareList(panel, list) });
  } else if (list.user) {
    if (allowAdd && data.state !== 'error' && !isDevice && !readingHere(panel, list.id)) {
      defs.push({ text: '★ Share', tip: TIPS.listShare, color: '#6a1b9a', fn: () => shareList(panel, list.id) });
    }
    defs.push({ text: '✕', tip: TIPS.listRemove, color: '#c62828', fn: () => removeList(panel, list.id) });
  } else if (panel.extraLists.some(l => l.id === list.id)) {
    // One opened for this visit (a pasted link, a Tubi series from Browse) can be closed too.
    defs.push({ text: '✕', tip: TIPS.listRemove, color: '#c62828', fn: () => removeExtraList(panel, list.id) });
  }
  // An incomplete list can be asked for again, beside Open, where the row has room.
  if (data.state === 'ready' && data.partial && defs.length < slot.buttons.length) {
    defs.splice(1, 0, { text: '↻ Retry', tip: TIPS.listRetry, fn: () => requestList(panel, list.id, true) });
  }
  setButtons(panel, slot, defs);
}

// Lists tab: one video of the open list.
export function fillListItemRow(
  panel: PanelState,
  slot: RowSlot,
  entry: Extract<ListEntry, { kind: 'item' }>,
  host: boolean,
  allowAdd: boolean,
  inPlaylist: Set<string> | null
): void {
  const v = entry.item;
  const added = !!inPlaylist && inPlaylist.has(v.link);
  const waits = !added && !!panel.waitingLinks && panel.waitingLinks.has(v.link);
  panel.setStyle(slot.row, 'backgroundColor', entry.index % 2 === 0 ? '#2a2a33' : '#31313c');
  panel.setText(slot.title, `    ${entry.index + 1}. ${v.title || panel.tr('Untitled')}`, true);
  const dur = v.duration ? timeCode(v.duration / 1000) : '';
  setRowLines(panel, slot, [panel.tr(added ? 'In the playlist' : waits ? 'Waiting for the host' : ''), panel.tr(sourceName(v.link))], dur);
  setThumb(panel, slot, v.thumbnail, v.link);

  const defs: RowButtonDef[] = [];
  if ((allowAdd || addWaits(panel)) && !added && !waits) defs.push({ text: '+ Add', tip: addWaits(panel) ? TIPS.rowAsk : TIPS.rowAdd, fn: () => addVideo(panel, v) });
  if (host && added) {
    // Already queued: play it where it is.
    defs.push({
      text: '▶',
      tip: TIPS.rowPlay,
      color: '#2e7d32',
      fn: () => {
        const p = panel.core.player;
        const i = p && p.playlist ? p.playlist.findIndex(x => x.link === v.link) : -1;
        if (i >= 0) send(panel, Commands.SET_TRACK, { index: i, link: v.link });
      }
    });
  } else if (host) {
    defs.push({
      text: '▶ Now',
      tip: TIPS.rowPlay,
      color: '#2e7d32',
      fn: () => {
        send(panel, Commands.ADD_AND_PLAY, v);
        panel.setStatus(`Playing "${v.title}"`);
      }
    });
    defs.push({
      text: '▶| Next',
      tip: TIPS.rowNext,
      fn: () => {
        send(panel, Commands.ADD_AND_PLAY_NEXT, v);
        panel.setStatus(`"${v.title}" plays next`);
      }
    });
  }
  setButtons(panel, slot, defs);
}
