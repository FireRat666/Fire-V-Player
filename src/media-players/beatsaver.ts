// BeatSaver songs: takes the song out of a map's .zip, and the card shown while it plays.

import type { MediaSourceOptions } from './types';

/** Bigger maps than this aren't loaded (a song is 3 to 10 MB). */
const MAX_ZIP_BYTES = 80 * 1024 * 1024;

interface ZipEntry {
  name: string;
  method: number;
  size: number;
  at: number;
}

/** The files in a .zip, from the list at its end. */
export function zipEntries(zip: ArrayBuffer): ZipEntry[] {
  const v = new DataView(zip);
  const bad = new Error('Not a .zip file.');
  // The end record is the last 22 bytes, or earlier when a comment follows it.
  let end = zip.byteLength - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad;
  const list: ZipEntry[] = [];
  let p = v.getUint32(end + 16, true);
  for (let n = v.getUint16(end + 10, true); n > 0; n--) {
    if (v.getUint32(p, true) !== 0x02014b50) throw bad;
    const nameLength = v.getUint16(p + 28, true);
    list.push({
      name: new TextDecoder().decode(new Uint8Array(zip, p + 46, nameLength)),
      method: v.getUint16(p + 10, true),
      size: v.getUint32(p + 20, true),
      at: v.getUint32(p + 42, true)
    });
    p += 46 + nameLength + v.getUint16(p + 30, true) + v.getUint16(p + 32, true);
  }
  return list;
}

/** One file out of a .zip. */
export function unzip(zip: ArrayBuffer, entry: ZipEntry): Promise<ArrayBuffer> {
  const v = new DataView(zip);
  // Its data follows its own header, whose name and extra field can differ in length from the list's.
  const from = entry.at + 30 + v.getUint16(entry.at + 26, true) + v.getUint16(entry.at + 28, true);
  const data = zip.slice(from, from + entry.size);
  if (entry.method === 0) return Promise.resolve(data);
  if (entry.method !== 8) return Promise.reject(new Error(`Unknown .zip method ${entry.method}.`));
  return new Response(new Blob([data]).stream().pipeThrough(new DecompressionStream('deflate-raw'))).arrayBuffer();
}

/** The song in a map's .zip, which its Info.dat names. */
export async function beatSaverSong(url: string, signal?: AbortSignal): Promise<Blob> {
  const res = await fetch(url, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  if (Number(res.headers.get('content-length')) > MAX_ZIP_BYTES) throw new Error('The map is too big.');
  const zip = await res.arrayBuffer();
  const files = zipEntries(zip);
  const named = (name: string): ZipEntry | undefined => files.find(f => f.name.toLowerCase() === name.toLowerCase());
  let song: ZipEntry | undefined;
  const info = named('info.dat');
  if (info) {
    try {
      const text = new TextDecoder().decode(await unzip(zip, info)).replace(/^\uFEFF/, '');
      const map = JSON.parse(text) as { _songFilename?: string; audio?: { songFilename?: string } };
      song = named(String(map._songFilename || (map.audio && map.audio.songFilename) || ''));
    } catch (e) {
      console.warn("[MediaSwitch] Couldn't read the map's Info.dat:", e);
    }
  }
  song = song || files.filter(f => /\.(egg|ogg|wav)$/i.test(f.name)).sort((a, b) => b.size - a.size)[0];
  if (!song) throw new Error('No song in the map.');
  // .egg is Beat Saber's name for .ogg.
  return new Blob([await unzip(zip, song)], { type: /\.wav$/i.test(song.name) ? 'audio/wav' : 'audio/ogg' });
}

/** The song's cover and name, over the black screen a song without a picture leaves. */
export function makeSongCard(opts: MediaSourceOptions): HTMLElement {
  const card = document.createElement('div');
  Object.assign(card.style, {
    position: 'absolute',
    inset: '0',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    // Lyrics take the bottom half (see src/player/lyrics.ts).
    justifyContent: 'flex-start',
    paddingTop: '5vh',
    boxSizing: 'border-box',
    textAlign: 'center',
    color: '#fff',
    background: 'radial-gradient(circle at 50% 30%, #3a1466 0%, #160a2e 55%, #000 100%)'
  });
  if (/^https:\/\//.test(opts.thumbnail || '')) {
    const img = document.createElement('img');
    img.src = opts.thumbnail;
    Object.assign(img.style, { height: '34vh', borderRadius: '2vh', objectFit: 'contain' });
    img.onerror = () => img.remove();
    card.appendChild(img);
  }
  const title = document.createElement('div');
  title.textContent = opts.title || 'BeatSaver song';
  Object.assign(title.style, {
    font: 'bold 5vh sans-serif',
    marginTop: '2vh',
    maxWidth: '90vw',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });
  card.appendChild(title);
  opts.container.appendChild(card);
  return card;
}
