// What a link is (a video, a list), and the saved lists.

import type { SavedListItem } from '../shared';
import type { CoreState } from './types';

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
      peertube: 'PeerTube video',
      owncast: 'Owncast stream',
      streamable: 'Streamable clip',
      beatsaver: 'BeatSaver song',
      soundcloud: 'SoundCloud song',
      amhook: 'am-hook / Fantastic song',
      audiomack: 'Audiomack song',
      mixcloud: 'Mixcloud show',
      audius: 'Audius song',
      hayasaka: 'Hayasaka song',
      monochrome: 'Monochrome song',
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
