// URL parsing, media source classification, display-name fallback, and YouTube ID extraction.

import { parseAmHookSong } from './am-hook';
import type { DetectedMedia } from '../shared';
import { FILE_EXT, IMAGE_EXT, MUSIC_LISTS, MUSIC_PAGES, SOMAFM_PAGES, STREAMABLE_PAGES, TWITCH_PAGES } from './constants';

/**
 * Safely parses a string into an HTTP/HTTPS URL instance.
 */
export function parseUrl(link: string): URL | null {
  try {
    const u = new URL(String(link || '').trim());
    return /^https?:$/.test(u.protocol) ? u : null;
  } catch (e) {
    return null;
  }
}

/**
 * Analyzes an input URL and detects the media provider and stream metadata.
 */
export function detect(link: string): DetectedMedia | null {
  // VRCDN's PC link (rtspt://stream.vrcdn.live/live/<name>) is RTSP, which no browser plays, but
  // the same stream is also at https://.../live/<name>.live.ts, its Quest link.
  const rtsp = /^rtspt?:\/\/((?:[a-z0-9-]+\.)*vrcdn\.(?:live|video|cloud))(?::\d+)?\/live\/([A-Za-z0-9_-]{1,100})\/?$/i.exec(String(link || '').trim());
  if (rtsp) return { type: 'mpegts', live: true, url: `https://${rtsp[1].toLowerCase()}/live/${rtsp[2]}.live.ts` };
  const u = parseUrl(link);
  if (!u) return null;
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
  const parts = u.pathname.split('/').filter(Boolean);

  if (host === 'youtu.be' || host === 'youtube.com' || host.endsWith('.youtube.com') || host === 'youtube-nocookie.com') {
    return { type: 'youtube' };
  }

  // Clips: twitch.tv/<channel>/clip/<slug>, clips.twitch.tv/<slug>, clips.twitch.tv/embed?clip=<slug>
  const CLIP = /^[A-Za-z0-9_-]{3,100}$/;
  if (host === 'clips.twitch.tv') {
    const slug = parts[0] === 'embed' ? (u.searchParams.get('clip') || '') : (parts[0] || '');
    return CLIP.test(slug) ? { type: 'twitchclip', clip: slug, channel: '' } : null;
  }
  if (host === 'twitch.tv' && parts[1] === 'clip' && CLIP.test(parts[2] || '') && /^[a-zA-Z0-9_]{2,25}$/.test(parts[0])) {
    return { type: 'twitchclip', clip: parts[2], channel: parts[0].toLowerCase() };
  }
  if (host === 'twitch.tv' && parts[0] === 'clip' && CLIP.test(parts[1] || '')) {
    return { type: 'twitchclip', clip: parts[1], channel: '' };
  }

  if (host === 'twitch.tv' || host === 'player.twitch.tv') {
    if (host === 'player.twitch.tv') {
      const video = (u.searchParams.get('video') || '').replace(/^v/, '');
      if (/^\d+$/.test(video)) return { type: 'twitch', video };
      const channel = u.searchParams.get('channel') || '';
      return /^[a-zA-Z0-9_]{2,25}$/.test(channel) ? { type: 'twitch', channel: channel.toLowerCase() } : null;
    }
    if (parts[0] === 'videos' && /^\d+$/.test(parts[1] || '')) return { type: 'twitch', video: parts[1] };
    // twitch.tv/<channel>, but not a clip (twitch.tv/<channel>/clip/...) or a site page.
    if (parts.length === 1 && /^[a-zA-Z0-9_]{2,25}$/.test(parts[0]) && !TWITCH_PAGES.has(parts[0].toLowerCase())) {
      return { type: 'twitch', channel: parts[0].toLowerCase() };
    }
    return null;
  }

  if (host === 'vimeo.com' || host === 'player.vimeo.com') {
    // vimeo.com/123, vimeo.com/123/abcdef (unlisted), vimeo.com/channels/x/123, player.vimeo.com/video/123?h=abcdef
    const i = parts.findIndex(p => /^\d+$/.test(p));
    if (i === -1) return null;
    const next = parts[i + 1] || '';
    const hash = u.searchParams.get('h') || (/^[0-9a-f]{6,}$/i.test(next) ? next : '');
    return { type: 'vimeo', id: parts[i], hash };
  }

  // biliplayer.91vrchat.com/player/?url=<a Bilibili video's link>: a service (made for VRChat)
  // that answers with a redirect to the video's .mp4 on Bilibili's servers, fresh each time. It
  // plays as a file from another site (untrusted-links), on the world's video player in a world.
  if (host === 'biliplayer.91vrchat.com' && /^\/player\/?$/.test(u.pathname)) {
    const inner = detect(u.searchParams.get('url') || '');
    if (!inner || inner.type !== 'bilibili') return null;
    const page = `https://www.bilibili.com/video/${inner.id}/${(inner.part || 1) > 1 ? `?p=${inner.part}` : ''}`;
    return { type: 'file', url: `https://biliplayer.91vrchat.com/player/?url=${encodeURIComponent(page)}`, bilibili: page };
  }
  // btv.rspark.cn: another service like it, by a video's BV (or av) id (btv.rspark.cn/<id>) or
  // its link (btv.rspark.cn/?url=<link>). Played the same way.
  if (host === 'btv.rspark.cn') {
    const inner = parts.length === 1 && /^(BV[0-9A-Za-z]{10}|av\d{1,12})$/i.test(parts[0])
      ? detect(`https://www.bilibili.com/video/${parts[0]}/`)
      : (!parts.length ? detect(u.searchParams.get('url') || '') : null);
    if (!inner || inner.type !== 'bilibili') return null;
    const page = `https://www.bilibili.com/video/${inner.id}/${(inner.part || 1) > 1 ? `?p=${inner.part}` : ''}`;
    return { type: 'file', url: `https://btv.rspark.cn/?url=${encodeURIComponent(page)}`, bilibili: page };
  }

  // Bilibili: bilibili.com/video/<BV id or av id>/ (also /en/video/..., /zh-Hans/video/... and the like, ?p=<part>),
  // and its embed player, player.bilibili.com/player.html?bvid=<BV id> (or aid=<number>)&p=<part>.
  if (host === 'bilibili.com' || host === 'player.bilibili.com') {
    const part = Math.max(1, Math.min(999, parseInt(u.searchParams.get('p') || u.searchParams.get('page') || '1', 10) || 1));
    let id = '';
    if (host === 'player.bilibili.com') {
      const aid = u.searchParams.get('aid') || '';
      id = u.searchParams.get('bvid') || (/^\d{1,12}$/.test(aid) ? `av${aid}` : '');
    } else {
      const i = parts.indexOf('video');
      if (i === 0 || (i === 1 && /^[a-z]{2,3}(-[a-z0-9]{2,8}){0,2}$/i.test(parts[0]))) id = parts[i + 1] || '';
    }
    if (/^BV[0-9A-Za-z]{10}$/.test(id)) return { type: 'bilibili', id, part };
    if (/^av\d{1,12}$/i.test(id)) return { type: 'bilibili', id: id.toLowerCase(), part };
    return null;
  }

  // VDO.Ninja: vdo.ninja/?view=<stream id> (or ?room=<room>&scene for a whole room), also obs.ninja.
  if (/(^|\.)(vdo|obs)\.ninja$/.test(host)) {
    // Only links that watch: a room link without "scene" would join the room and ask for a camera.
    const q = (k: string): string => u.searchParams.get(k) || '';
    const scene = u.searchParams.has('scene') || u.searchParams.has('s');
    const name = q('view') || q('v') || (scene ? q('room') || q('r') : '');
    return name ? { type: 'vdoninja', name: name.slice(0, 100) } : null;
  }

  // A screen shared through screen.sdq.st (a mediasoup server): its watch link
  // (screen.sdq.st:8443/?room=<room>), or its publish link, which names the same room. The
  // player joins the room as a watcher itself, so the publish page is never opened.
  if (host === 'screen.sdq.st' && u.protocol === 'https:') {
    const room = (u.searchParams.get('room') || '').trim();
    return room ? { type: 'sdq', room: room.slice(0, 100), origin: u.origin } : null;
  }

  // Internet Archive: archive.org/details/<id>, archive.org/embed/<id>, archive.org/download/<id>[/<file>],
  // and its storage servers' .../items/<id>/<file>. A playable file is a file (from the Archive);
  // anything else is an item the server picks a video file from.
  if (host === 'archive.org' || /\.archive\.org$/.test(host)) {
    const ID = /^[A-Za-z0-9._-]{1,200}$/;
    let i = -1;
    if (host === 'archive.org' && ['details', 'embed', 'download'].includes(parts[0])) i = 1;
    else if (host !== 'archive.org' && parts.indexOf('items') !== -1) i = parts.indexOf('items') + 1;
    const id = i > 0 ? parts[i] || '' : '';
    if (!ID.test(id)) return null;
    let file = '';
    try { file = parts.slice(i + 1).map(decodeURIComponent).join('/'); } catch (e) {}
    if (!FILE_EXT.test(file)) file = '';
    if (parts[0] !== 'details' && file) return { type: 'file', archive: id, file };
    return { type: 'archive', id, file };
  }
  // publicdomainmovie.net plays Internet Archive items: movie.php?id=<id> sends you to the file,
  // and a movie page names its item in a movie.php link (the server reads it).
  if (host === 'publicdomainmovie.net') {
    const id = parts[0] === 'movie.php' ? (u.searchParams.get('id') || '') : '';
    if (id) return /^[A-Za-z0-9._-]{1,200}$/.test(id) ? { type: 'archive', id, file: '' } : null;
    if (parts[0] === 'movie' && parts[1]) return { type: 'archive', page: `https://publicdomainmovie.net/movie/${encodeURIComponent(parts[1])}` };
    return null;
  }
  // Always open a single song, even when the pasted link selected it on an album.
  if (host === 'music.zhaarey.cn' || host === 'music.1412520.xyz') {
    const song = parseAmHookSong(link);
    if (!song) return null;
    const { host: site, storefront, id } = song;
    return { type: 'amhook', id, site, storefront,
      url: `https://${site}/https://music.apple.com/${storefront}/song/_/${id}` };
  }
  // BeatSaver: a map's page (beatsaver.com/maps/<id>, or the old /beatmap/<id>), played as its song.
  if (host === 'beatsaver.com') {
    const id = /^(maps|beatmap)$/.test(parts[0] || '') && parts.length === 2 ? parts[1].toLowerCase() : '';
    return /^[0-9a-f]{1,8}$/.test(id) ? { type: 'beatsaver', id, stream: true } : null;
  }
  // Songs on music sites, by their pages. SoundCloud, Audiomack and Mixcloud play in their own
  // players, and Audius's sound is looked up by the server.
  if (['soundcloud.com', 'm.soundcloud.com', 'audiomack.com', 'mixcloud.com', 'audius.co'].includes(host)) {
    const NAME = /^[\p{L}\p{N}._%~()'!*-]{1,200}$/u;
    // audiomack.com/<artist>/song/<song>, or its player's /embed/<artist>/song/<song>. An older
    // form has "song" first.
    let names = parts;
    if (host === 'audiomack.com') {
      const p = parts[0] === 'embed' ? parts.slice(1) : parts;
      names = p.length !== 3 ? [] : p[1] === 'song' ? [p[0], p[2]] : p[0] === 'song' ? [p[1], p[2]] : [];
    }
    // A private SoundCloud song's link ends in its key (/s-...).
    const secret = host.endsWith('soundcloud.com') && names.length === 3 && /^s-[A-Za-z0-9]{4,40}$/.test(names[2]);
    if (!(names.length === 2 || secret) || !names.every(n => NAME.test(n))) return null;
    if (MUSIC_PAGES.has(names[0].toLowerCase()) || MUSIC_LISTS.has(names[1].toLowerCase())) return null;
    const id = names.join('/');
    if (host === 'audius.co') return { type: 'audius', id, stream: true };
    return { type: host === 'audiomack.com' ? 'audiomack' : host === 'mixcloud.com' ? 'mixcloud' : 'soundcloud', id };
  }
  // JioSaavn, through hayasaka.8man.in: a song's page (www.jiosaavn.com/song/<slug>/<id>, or the
  // older /song/<id>), whose sound the server looks up (server/music.js). The site itself has no
  // song pages, so this is the song's link everywhere.
  if (host === 'jiosaavn.com' && parts[0] === 'song' && (parts.length === 2 || parts.length === 3)) {
    const id = parts[parts.length - 1];
    return /^[A-Za-z0-9_,-]{6,20}$/.test(id) ? { type: 'hayasaka', id, stream: true } : null;
  }
  // Monochrome (monochrome.st): a track's page (/track/<snowflake id>), whose sound the server
  // points at (server/music.js).
  if ((host === 'monochrome.st' || host === 'monochrome.tf') && parts[0] === 'track' && parts.length === 2) {
    const id = parts[1];
    return /^\d{17,20}$/.test(id) ? { type: 'monochrome', id, stream: true } : null;
  }
  // Library of Congress films: an item page (loc.gov/item/<id>/ or lccn.loc.gov/<id>), a film's
  // handle (hdl.loc.gov/loc.mbrsmi/<collection>.<number>) or resource page
  // (loc.gov/resource/mbrsmi.<collection>.<number>/), which the server turns into the film's
  // tile.loc.gov video file. A file there is played as it is.
  if (host === 'loc.gov' || host === 'lccn.loc.gov' || host === 'hdl.loc.gov') {
    const ID = /^[A-Za-z]{0,8}\d{6,14}$/;
    if (host === 'loc.gov' && parts[0] === 'item' && ID.test(parts[1] || '')) return { type: 'loc', id: parts[1] };
    if (host === 'lccn.loc.gov' && parts.length === 1 && ID.test(parts[0])) return { type: 'loc', id: parts[0] };
    const handle = host === 'hdl.loc.gov' && parts[0] === 'loc.mbrsmi' ? parts[1]
      : (host === 'loc.gov' && parts[0] === 'resource' && /^mbrsmi\./.test(parts[1] || '') ? parts[1].slice(7) : '');
    const m = /^([a-z]{2,20})\.(\d{1,12})$/.exec(handle || '');
    if (m) return { type: 'loc', collection: m[1], number: m[2] };
  }
  if (host === 'tile.loc.gov' && FILE_EXT.test(u.pathname)) return { type: 'file', loc: true };
  // Tubi: tubitv.com/movies/<id>, /tv-shows/<id> (an episode) and /series/<id> (a list of
  // episodes). A season's page, /series/<id>/<name>/season-<n> (or /series/<id>/season-<n>), is
  // that season's episodes.
  if (host === 'tubitv.com') {
    const kinds: Record<string, 'movie' | 'episode' | 'series' | undefined> = {
      movies: 'movie',
      'tv-shows': 'episode',
      series: 'series'
    };
    const kind = kinds[parts[0]];
    const id = parts[1] || '';
    if (!kind || !/^\d{1,12}$/.test(id)) return null;
    if (kind !== 'series') return { type: 'tubi', kind, id, stream: true };
    const season = /^season-(\d{1,3})$/.exec(parts[3] || parts[2] || '');
    return season ? { type: 'tubi', kind, id, season: Number(season[1]) } : { type: 'tubi', kind, id };
  }
  // ESO and ESA/Hubble videos: www.eso.org/public/videos/<id>/ (or /public/<country>/videos/<id>/)
  // and esahubble.org/videos/<id>/. Their archive pages (a category, a search) are lists.
  if (host === 'eso.org' || host === 'esahubble.org') {
    const at = host === 'eso.org' ? (parts[0] === 'public' ? parts.indexOf('videos') : -1) : (parts[0] === 'videos' ? 0 : -1);
    const rest = at >= 0 && at <= 2 ? parts.slice(at + 1) : [];
    const id = rest.length === 1 ? rest[0] : '';
    if (/^[A-Za-z0-9_.-]{1,120}$/.test(id) && !/^(archive|search|feed|list|category|viewall)$/.test(id)) {
      return { type: 'eso', site: host === 'eso.org' ? 'eso' : 'hubble', id };
    }
    return null;
  }
  if ((host === 'cdn.eso.org' || host === 'cdn.esahubble.org') && FILE_EXT.test(u.pathname)) return { type: 'file', eso: true };
  // NASA+: plus.nasa.gov/video/<name>/
  if (host === 'plus.nasa.gov') {
    const slug = parts[0] === 'video' ? parts[1] || '' : '';
    return /^[a-z0-9-]{1,200}$/.test(slug) ? { type: 'nasa', slug, stream: true } : null;
  }
  // PeerTube, on any of its sites: a video's page (/w/<id>, or the older /videos/watch/<id>) or its
  // embedded player (/videos/embed/<id>). The server checks the site is one of PeerTube's.
  const tube = /^\/(?:w|videos\/(?:watch|embed))\/([1-9A-HJ-NP-Za-km-z]{22}|[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})\/?$/.exec(u.pathname);
  if (tube && u.protocol === 'https:' && !u.port && host.includes('.')) {
    return { type: 'peertube', site: u.hostname.toLowerCase(), id: tube[1], stream: true };
  }
  // An Owncast stream: its site's address, marked by the server (#owncast) once it has found the site
  // in Owncast's directory, as nothing else tells the address from any other (server/owncast.js).
  if (u.hash === '#owncast') {
    return u.protocol === 'https:' && !u.port && !parts.length && !u.search && host.includes('.')
      ? { type: 'owncast', site: u.hostname.toLowerCase(), live: true, stream: true } : null;
  }
  // A Streamable clip: streamable.com/<code>, or its embedded player (/e/<code> or /o/<code>).
  if (host === 'streamable.com') {
    const code = (/^[eos]$/.test(parts[0] || '') ? parts[1] : parts.length === 1 ? parts[0] : '') || '';
    return /^[a-z0-9]{3,12}$/.test(code) && !STREAMABLE_PAGES.has(code) ? { type: 'streamable', id: code } : null;
  }
  // A Google Drive file shared with anyone who has the link: played from its download address.
  // confirm=t skips the page Drive shows instead of a big file ("can't scan for viruses").
  if (host === 'drive.google.com') {
    const id = (parts[0] === 'file' && parts[1] === 'd') ? parts[2] : (/^(open|uc)$/.test(parts[0] || '') ? u.searchParams.get('id') : '');
    return id && /^[A-Za-z0-9_-]{10,}$/.test(id) ? { type: 'file', drive: true, url: `https://drive.usercontent.google.com/download?id=${id}&export=download&confirm=t` } : null;
  }
  if (host === 'drive.usercontent.google.com') {
    const id = u.searchParams.get('id') || '';
    return parts[0] === 'download' && /^[A-Za-z0-9_-]{10,}$/.test(id) ? { type: 'file', drive: true } : null;
  }
  // A Dropbox share link opens Dropbox's page about the file; raw=1 gives the file itself.
  if (host === 'dropbox.com' && FILE_EXT.test(u.pathname)) {
    const url = new URL(u.href);
    url.searchParams.delete('dl');
    url.searchParams.set('raw', '1');
    return { type: 'file', url: url.href };
  }

  // Internet radio: a Shoutcast station's tune-in link (sbin/tunein-station.m3u, .pls or .xspf
  // with ?id=), a .pls or .xspf playlist, or a link the server marked as a station (#radio). An
  // .m3u is usually a list of videos (server/lists.js), so only the server, reading it, can tell
  // it's a station.
  if (/^(directory|yp)\.shoutcast\.com$/.test(host) && /^\/sbin\/tunein-station\.(m3u|pls|xspf)$/i.test(u.pathname)) {
    const id = u.searchParams.get('id') || '';
    return /^\d{1,12}$/.test(id) ? { type: 'radio', site: 'shoutcast', id, stream: true } : null;
  }
  // A Radio Browser station's page (www.radio-browser.info/history/<uuid>), and a SomaFM channel
  // (somafm.com/<channel>/, or its api.somafm.com/<channel>.pls playlist).
  if (host === 'radio-browser.info' && parts[0] === 'history') {
    const id = (parts[1] || '').toLowerCase();
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(id) ? { type: 'radio', site: 'radiobrowser', id, stream: true } : null;
  }
  if (host === 'somafm.com' && parts.length === 1 && /^[a-z0-9]{2,40}$/.test(parts[0]) && !SOMAFM_PAGES.has(parts[0])) {
    return { type: 'radio', site: 'somafm', id: parts[0], stream: true };
  }
  // A station internet-radio.com only lists (it has no page there): its stream's address, marked.
  // Trusted like the directory's other stations, as a station only ever plays as sound (its
  // picture, if it has one, isn't shown: see media-players.js).
  if (u.hash === '#internet-radio' && /^https?:$/.test(u.protocol)) {
    const id = u.href.replace(/#.*$/, '');
    return id.length <= 500 ? { type: 'radio', site: 'internetradio', id, listed: true, stream: true } : null;
  }
  // An internet-radio.com station's page (www.internet-radio.com/station/<name>/).
  if (host === 'internet-radio.com' && parts[0] === 'station' && parts.length === 2 && /^[a-z0-9][a-z0-9._-]{0,79}$/i.test(parts[1])) {
    return { type: 'radio', site: 'internetradio', id: parts[1].toLowerCase(), stream: true };
  }
  // An rcast.net station's page (www.rcast.net/dir/<number>/<name>): its stream is stream.rcast.net/<number>.
  if (host === 'rcast.net' && parts[0] === 'dir' && /^\d{1,9}$/.test(parts[1] || '') && parts.length <= 3) {
    return { type: 'radio', site: 'rcast', id: parts[1], stream: true };
  }
  // A Radio Monte Carlo station's page: a web radio's (www.radiomontecarlo.net/web-radio/<name>/),
  // a playlist's (playlist/<name>/) or the main station's live page (radio-onair/). The server
  // reads the page for the stream its player plays.
  if (host === 'radiomontecarlo.net' && ((['web-radio', 'playlist'].includes(parts[0]) && parts.length === 2 && /^[a-z0-9][a-z0-9-]{0,119}$/.test(parts[1]))
    || (parts[0] === 'radio-onair' && parts.length === 1))) {
    return { type: 'radio', site: 'rmc', id: parts.join('/'), stream: true };
  }
  // An OndaCast station's page (ondacast.com/station/<name>, or under a language: /fr/station/<name>),
  // or the page it plays on (/listen/station/<name>).
  // The server asks OndaCast's station data for its stream.
  if (host === 'ondacast.com') {
    const p = /^[a-z]{2}$/.test(parts[0] || '') ? parts.slice(1) : parts.slice();
    if (p[0] === 'listen') p.shift();
    if (p[0] === 'station' && p.length === 2 && /^[a-z0-9][a-z0-9-]{0,119}$/.test(p[1])) return { type: 'radio', site: 'ondacast', id: p[1], stream: true };
  }
  // Its .pls names may end in a quality (groovesalad130.pls); a channel's own digits (7soul, sf1033) stay.
  const pls = host === 'api.somafm.com' && parts.length === 1 ? /^([a-z0-9]{2,40}?)(?:32|64|128|130|256|320)?\.pls$/i.exec(parts[0]) : null;
  if (pls) return { type: 'radio', site: 'somafm', id: pls[1].toLowerCase(), stream: true };
  if (u.hash === '#radio' || /\.(pls|xspf)$/i.test(u.pathname)) return { type: 'radio', stream: true };

  if (/\.m3u8$/i.test(u.pathname)) return { type: 'hls' };
  // A DASH stream; browsers need dash.js to play it.
  if (/\.mpd$/i.test(u.pathname)) return { type: 'dash' };
  // An MPEG-TS stream over HTTP (VRCDN's .live.ts links); browsers need mpegts.js to play it.
  if (/\.ts$/i.test(u.pathname)) return { type: 'mpegts', live: /\.live\.ts$/i.test(u.pathname) };
  if (FILE_EXT.test(u.pathname)) return { type: 'file' };
  if (IMAGE_EXT.test(u.pathname)) return { type: 'image' };
  return null;
}

/**
 * Generates a readable display title for a direct media file or stream URL when no title is provided.
 */
export function nameFromLink(link: string): string {
  const m = detect(link);
  if (m && m.drive) return 'Google Drive video';
  const u = parseUrl((m && m.url) || link);
  if (!u) return 'Video';
  const file = u.pathname.split('/').filter(Boolean).pop() || '';
  let name = file;
  try { name = decodeURIComponent(file); } catch (e) {}
  name = name.replace(/(\.live)?\.[a-z0-9]{2,5}$/i, '').replace(/[_+]+/g, ' ').trim();
  // Streams are often called index.m3u8 or playlist.m3u8, so say where they're from instead.
  if (!name || /^(index|playlist|master|live|stream|chunklist|manifest|dash)$/i.test(name)) name = `Stream from ${u.hostname}`;
  return name.slice(0, 120);
}

/**
 * The 11-character id of a YouTube video, from a bare id or a YouTube link (with or without
 * https://), or false. Only YouTube's own hosts count: a pattern like "v/<11 letters>" turns up
 * in other links too (twitch.tv/quarterjade is "tv/" and an 11-letter name).
 */
export function youtubeId(link: string): string | false {
  const s = String(link || '').trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
  const full = /^[a-z][a-z0-9+.-]*:\/\//i.test(s) ? s : `https://${s}`;
  const media = detect(full);
  if (!media || media.type !== 'youtube') return false;
  // Only the link's own path and query: a URL nested in another parameter doesn't count.
  const u = parseUrl(full);
  if (!u) return false;
  const parts = u.pathname.split('/').filter(Boolean);
  const host = u.hostname.toLowerCase().replace(/^(www|m)\./, ''); // as detect() does
  let id = '';
  if (host === 'youtu.be') id = parts[0] || '';
  else if (['embed', 'shorts', 'live', 'v', 'e'].includes(parts[0])) id = parts[1] || '';
  else id = u.searchParams.get('v') || '';
  return /^[A-Za-z0-9_-]{11}$/.test(id) ? id : false;
}
