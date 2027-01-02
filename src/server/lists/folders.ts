// archive.org items and Google Drive folders.

import { MediaSources, archive } from './deps.js';
import type {
  DriveFolderFile,
  ParsedDriveFolder,
  ListPlaylistItem,
  LoadedListResult,
  ArchiveFileRaw,
  ArchiveMetadataRaw
} from './types.js';
import { LIST_TTL, listCache, ListError, decodeEntities, clean, stripExtension } from './common.js';
import { fetchPublic, fetchJson } from './public-fetch.js';

/**
 * Drive's embedded folder view (drive.google.com/embeddedfolderview?id=...): one `flip-entry`
 * per file, with the file's MIME type in its list icon's address.
 * @param {string} html
 * @returns {{title: string, files: {id: string, name: string, mimeType: string}[]}}
 */
export function parseDriveFolderPage(html: unknown): ParsedDriveFolder {
  const title = decodeEntities((/<title>([^<]*)<\/title>/i.exec(String(html || '')) || [])[1] || '').trim();
  const files: DriveFolderFile[] = [];
  for (const part of String(html || '').split('<div class="flip-entry" id="entry-').slice(1)) {
    const id = part.slice(0, part.indexOf('"'));
    const name = decodeEntities((/<div class="flip-entry-title">([^<]*)</.exec(part) || [])[1] || '').trim();
    const mimeType = (/\/type\/([a-z]+\/[a-z0-9.+-]+)"/i.exec(part) || [])[1] || (/aria-label="Folder"/.test(part) ? 'application/vnd.google-apps.folder' : '');
    if (id && name) files.push({ id, name, mimeType });
  }
  return { title, files };
}
const ARCHIVE_EXT = /\.(mp4|m4v|webm|ogv|mp3|ogg|m4a|flac|wav|opus)$/i;

/** The video (or audio) files of an archive.org item, best format of each, at most `max`. */
export function archiveItem(id: string, max: number): Promise<LoadedListResult> {
  return listCache.remember(`ia:${max}:${id}`, LIST_TTL, async () => {
    if (!/^[A-Za-z0-9._-]{1,100}$/.test(id)) throw new ListError('That is not an archive.org item.');
    const meta = (await fetchJson(`https://archive.org/metadata/${encodeURIComponent(id)}`)) as ArchiveMetadataRaw | null;
    const files: ArchiveFileRaw[] = meta && Array.isArray(meta.files) ? meta.files : [];
    const playable = files.filter((f): f is ArchiveFileRaw & { name: string } =>
      Boolean(f && typeof f.name === 'string' && ARCHIVE_EXT.test(f.name) && !/\/?__ia_thumb|\.ia\.mp4$/i.test(f.name)));
    // An item often has each video several times (the upload plus .mp4 / .ogv copies made from
    // it), so keep one file per video: an .mp4 when there is one, else a .webm, then anything.
    const rank = (n: string): number => (/\.mp4$/i.test(n) ? 0 : /\.webm$/i.test(n) ? 1 : /\.(m4v|ogv)$/i.test(n) ? 2 : 3);
    const byVideo = new Map<string, ArchiveFileRaw & { name: string }>();
    for (const f of playable) {
      const key = String(f.original || f.name).replace(/\.[a-z0-9]{2,5}$/i, '').replace(/(_512kb|\.ia)$/i, '');
      const had = byVideo.get(key);
      if (!had || rank(f.name) < rank(had.name)) byVideo.set(key, f);
    }
    const chosen = [...byVideo.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
    if (!chosen.length) throw new ListError('That archive.org item has no video or audio files.');
    const rawMetaTitle = meta && meta.metadata ? meta.metadata.title : undefined;
    const itemTitle = clean((Array.isArray(rawMetaTitle) ? rawMetaTitle[0] : rawMetaTitle) || id);
    // An item for adults (see archive.isMatureMeta) is left out where the world doesn't allow them.
    const mature = archive.isMatureMeta(meta && meta.metadata);
    const items: ListPlaylistItem[] = chosen.slice(0, max).map(f => ({
      title: clean(chosen.length === 1 ? itemTitle : (f.title || stripExtension(f.name.split('/').pop()))) || itemTitle,
      thumbnail: `https://archive.org/services/img/${encodeURIComponent(id)}`,
      // Seconds ("370.3"), or sometimes "m:ss" / "h:mm:ss".
      duration: Math.round(String(f.length || '').split(':').reduce((acc, n) => acc * 60 + Number(n), 0) * 1000) || 0,
      link: `https://archive.org/download/${encodeURIComponent(id)}/${f.name.split('/').map(encodeURIComponent).join('/')}`,
      mature
    }));
    return { title: itemTitle, items, truncated: chosen.length > max };
  });
}

/** The videos directly inside a shared Google Drive folder, sorted by name. */
export async function driveFolder(id: string, max: number): Promise<LoadedListResult> {
  const res = await fetchPublic(`https://drive.google.com/embeddedfolderview?id=${encodeURIComponent(id)}`);
  const html = await res.text();
  if (res.status === 404) throw new ListError('Drive folder not found, or not shared with anyone who has the link.');
  if (!res.ok) throw new ListError(`Google Drive answered ${res.status}.`);
  const listing = parseDriveFolderPage(html);
  const videos = listing.files
    .filter(f => /^(video|audio)\//i.test(f.mimeType))
    .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' }));
  if (!videos.length) throw new ListError('That Drive folder has no videos in it (or is not shared publicly).');
  const items: ListPlaylistItem[] = [];
  for (const f of videos.slice(0, max)) {
    const link = `https://drive.google.com/file/d/${f.id}/view`;
    const m = MediaSources.detect(link);
    items.push({ title: clean(stripExtension(f.name)) || 'Google Drive video', thumbnail: '', duration: 0, link: (m && m.url) || link });
  }
  return { title: clean(listing.title) || 'Google Drive folder', items, truncated: videos.length > max };
}
