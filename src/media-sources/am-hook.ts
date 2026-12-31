/** Catalog coordinates shared by the two song-page players. */
export interface AmHookSong {
  host: 'music.zhaarey.cn' | 'music.1412520.xyz';
  storefront: string;
  id: string;
}

const SONG = /^song\/[^/]+\/([1-9]\d{0,19})\/?$/;
const ALBUM = /^album\/(?:[^/]+\/)?[1-9]\d{0,19}\/?$/;

/** Both routers repair an embedded https:/ URL when a proxy collapses the double slash. */
export function parseAmHookSong(link: string): AmHookSong | null {
  let url: URL;
  try {
    url = new URL(link);
  } catch {
    return null;
  }
  const host = url.hostname;
  if (host !== 'music.zhaarey.cn' && host !== 'music.1412520.xyz') return null;
  if (url.protocol !== 'https:' || url.port || url.username || url.password) return null;

  const page = /^\/https:\/{1,2}music\.apple\.com\/([a-z]{2})\/(.+)$/.exec(url.pathname);
  if (!page) return null;
  const [, storefront, path] = page;
  const song = SONG.exec(path);
  if (song) return { host, storefront, id: song[1] };

  // On album pages only the selected track identifies a song.
  const tracks = url.searchParams.getAll('i');
  if (!ALBUM.test(path) || tracks.length !== 1 || !/^[1-9]\d{0,19}$/.test(tracks[0])) return null;
  return { host, storefront, id: tracks[0] };
}
