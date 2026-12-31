// Tubi's series and categories, and the search through its categories' titles.

import { MediaSources } from './deps.js';
import type {
  TubiContentRecord,
  StreamingSearchItem,
  SeriesListResult,
  CategoryListResult,
  TubiCategoryEntry,
  TubiCatalogEntry,
  TubiCatalogCache
} from './types.js';
import { MAX_RESULTS, cache, clean } from './common.js';
import { PAGE_TTL_MS, fetchTubiPage, tubiPage, tubiItem, tubiEpisode } from './tubi-pages.js';

/** How long the titles in every Tubi category are kept for searching. */
const CATALOG_TTL_MS = 6 * 60 * 60 * 1000;
/** How long a catalogue missing a category that wouldn't load is kept before that category is tried again. */
const CATALOG_RETRY_MS = 5 * 60 * 1000;
/** Most episodes a Tubi series gives, and results a search gives. */
const MAX_EPISODES = 300;
/** Episode pages read at a time, for a series' seasons after the first. */
const EPISODES_AT_ONCE = 4;
/**
 * The longest a series' episode pages are read for (the panel waits LIST_REPLY_MS, 120 s, for the
 * list): episodes not read by then are listed by link, with their season and number for a title.
 * A list like that, or with an episode that wouldn't load, is kept only PARTIAL_TTL_MS.
 */
const SERIES_DEADLINE_MS = 60000;
const PARTIAL_TTL_MS = 60 * 1000;
/** Categories that depend on who's watching, or repeat others, aren't searched. */
const SKIP_CATEGORIES = new Set(['recommended_for_you', 'continue_watching', 'queue', 'weekly_watchlist']);

/**
 * A Tubi series' episodes, season 1 first and each season in order, or one season's
 * (`season`: its number, or 'first' for the lowest). Tubi's series page has the details of the
 * first season's episodes only; every season's episodes are listed by id (see parseTubiSeasons),
 * and the rest are read from their own pages, a few at a time. An episode's title says its season
 * and number ("S01:E03 - Name").
 */
export async function tubiSeries(id: string, season?: number | string | null, limit?: number): Promise<SeriesListResult> {
  // Season 0 (specials) is a season, not "every season".
  const key = `tubi:series:${id}:${season != null && season !== '' ? season : 'all'}${limit ? `:${limit}` : ''}`;
  const list = await cache.remember(key, PAGE_TTL_MS, () => readTubiSeries(id, season, limit)) as SeriesListResult;
  // Missing some episodes' details: asked for again soon (the ones read are kept on their own).
  if (list.partial && !list.shortened) { list.shortened = true; cache.set(key, list, PARTIAL_TTL_MS); }
  return list;
}

/** readTubiSeries: `limit`, when given, is the most episodes listed (and read), from the first. */
async function readTubiSeries(id: string, season?: number | string | null, limit?: number): Promise<SeriesListResult> {
  const data = await tubiPage(`series/${id}`);
  const byId = (data.video && data.video.byId) || {};
  const series = byId[`0${id}`] || byId[id];
  if (!series) throw new Error("That Tubi series isn't available.");
  // A series for adults has every episode for adults, whatever an episode's own rating.
  const seriesMature = MediaSources.tubiMature(series.ratings);
  // A missing number (null, which Number() makes 0) takes the fallback.
  const num = (v: unknown, fallback: number): number =>
    (v != null && Number.isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : fallback);
  // [{n, eps: [{id, num}]}]: the full list where the page has it, else the site data's, which has
  // the first season only (and 20 of its episodes at most). That list counts as partial, and the
  // page is read again next time.
  const fallback = !(data.fvpSeasons && data.fvpSeasons.length);
  if (fallback) cache.delete(`tubi:series/${id}`);
  const listed = (fallback ? series.seasons || [] : data.fvpSeasons!).map((s, i) => ({
    n: num(s.number, 1000 + i),
    eps: (s.episodes || []).map((ep, k) => ({
      id: String(ep.id || ''),
      num: num(
        ep.num != null
          ? ep.num
          : ep.episode_number != null
            ? ep.episode_number
            : (byId[String(ep.id)] || {}).episode_number,
        1000 + k
      )
    }))
      .filter(ep => /^\d{1,12}$/.test(ep.id))
  })).sort((a, b) => a.n - b.n);
  let seasons = listed;
  const one = season != null && season !== ''; // one season asked for (0 is the specials)
  if (season === 'first') seasons = listed.slice(0, 1);
  else if (one) seasons = listed.filter(s => s.n === Number(season));
  if (one && !seasons.length) throw new Error(`That Tubi series has no season ${season} here.`);
  const wanted: Array<{ season: number; ep: { id: string; num: number } }> = [];
  // More episodes than are listed (past MAX_EPISODES or `limit`): the list is cut short.
  let truncated = false;
  for (const s of seasons) {
    for (const ep of s.eps.slice().sort((a, b) => a.num - b.num)) {
      if (wanted.length < Math.min(MAX_EPISODES, limit || MAX_EPISODES)) wanted.push({ season: s.n, ep });
      else truncated = true;
    }
  }
  const items: StreamingSearchItem[] = new Array(wanted.length);
  let partial = fallback;
  // An episode with its season and number in its title. Without details (not read in time, or
  // its page wouldn't load) it's still listed, so it can be played: its title and picture come
  // when it's looked up.
  const entry = (k: number, rawItem: StreamingSearchItem | null): StreamingSearchItem => {
    const { season: n, ep } = wanted[k];
    const item: StreamingSearchItem = Object.assign(
      {},
      rawItem || { title: '', thumbnail: '', duration: 0, link: `https://tubitv.com/tv-shows/${ep.id}` }
    );
    // A series for adults marks every episode. Otherwise an episode keeps its own rating, and one
    // without its details has none, so it's checked on its own when it's listed or added where the
    // world doesn't allow titles for adults (see media.screenMature).
    if (seriesMature) item.mature = true;
    else if (typeof item.mature !== 'boolean') delete item.mature;
    // Most titles already say "S01:E03 - ..."; one that doesn't gets it.
    if (!/^S\d+\s*:?\s*E\d+/i.test(item.title) && n < 1000 && ep.num < 1000) {
      item.title = clean(`S${String(n).padStart(2, '0')}:E${String(ep.num).padStart(2, '0')}${item.title ? ` - ${item.title}` : ''}`);
    }
    if (!item.title) item.title = 'Tubi episode';
    return item;
  };
  let next = 0;
  let late = false;
  const worker = async (): Promise<void> => {
    while (next < wanted.length && !late) {
      const k = next++;
      const { ep } = wanted[k];
      let item: StreamingSearchItem | null = null;
      if (byId[ep.id]) item = tubiItem(byId[ep.id], 'episode');
      else {
        try { item = await tubiEpisode(ep.id); } catch (e) { partial = true; }
      }
      if (!late) items[k] = entry(k, item);
    }
  };
  let timer: ReturnType<typeof setTimeout> | undefined;
  await Promise.race([
    Promise.all(Array.from({ length: EPISODES_AT_ONCE }, worker)),
    new Promise<void>(resolve => { timer = setTimeout(resolve, SERIES_DEADLINE_MS); })
  ]);
  clearTimeout(timer);
  late = true;
  for (let k = 0; k < items.length; k++) {
    if (items[k]) continue;
    // Not reached in time: the series page's own details of it, where it has them.
    const known = byId[wanted[k].ep.id];
    items[k] = entry(k, known ? tubiItem(known, 'episode') : null);
    if (!known) partial = true;
  }
  if (fallback) console.warn(`[TUBI] series/${id}: the page had no list of every season, so only the first season's episodes are listed.`);
  else if (partial) console.warn(`[TUBI] series/${id}: some episodes are listed without their details.`);
  const title = clean(series.title, 120) || 'Tubi series';
  return { title: one && season !== 'first' ? clean(`${title}, Season ${season}`, 120) : title, items, partial, truncated, mature: seriesMature };
}

/** The titles in a Tubi category (up to 50, as its page shows). Only these are cached, not the page. */
export function tubiCategory(slug: string): Promise<CategoryListResult> {
  return cache.remember(`tubi:category:${slug}`, PAGE_TTL_MS, async () => {
    const data = await fetchTubiPage(`category/${slug}`);
    const container = data.container || {};
    const ids = (container.containerChildrenIdMap || {})[slug] || [];
    const byId = (data.video && data.video.byId) || {};
    const info = (container.containerIdMap || {})[slug] || {};
    const items = ids
      .map(id => byId[String(id)] || byId[String(id).replace(/^0/, '')])
      .filter((c): c is TubiContentRecord => Boolean(c))
      .map(c => tubiItem(c));
    return { title: clean(info.title ? `Tubi: ${info.title}` : `Tubi: ${slug}`, 120), items };
  }) as Promise<CategoryListResult>;
}

/** Every Tubi category page lists all the categories; these are tried in turn for that list. */
const MENU_PAGES = ['featured', 'most_popular', 'action'];

/** Tubi's categories: [{slug, title}]. */
export function tubiCategories(): Promise<TubiCategoryEntry[]> {
  return cache.remember('tubi:categories', CATALOG_TTL_MS, async () => {
    let lastError: unknown;
    for (const page of MENU_PAGES) {
      try {
        const container = (await fetchTubiPage(`category/${page}`)).container || {};
        const map = container.containerIdMap || {};
        const list = (container.containerMenuList || Object.keys(map))
          .filter(slug => /^[a-z0-9_-]{1,80}$/.test(slug) && !SKIP_CATEGORIES.has(slug))
          .map(slug => ({ slug, title: clean((map[slug] && map[slug].title) || slug, 80) }));
        if (!list.length) throw new Error("Tubi's list of categories was empty.");
        return list;
      } catch (e) {
        console.warn(`[TUBI] No category list from category/${page}: ${(e as { message?: string }).message}`);
        lastError = e;
      }
    }
    throw lastError;
  }) as Promise<TubiCategoryEntry[]>;
}

/**
 * Every title in Tubi's categories, for searching. Loaded a few categories at a time. If a category
 * won't load, the rest are kept for a few minutes, then a search tries it again.
 */
async function tubiCatalog(): Promise<TubiCatalogEntry[]> {
  const { entries, partial } = await cache.remember('tubi:catalog', CATALOG_TTL_MS, async () => {
    const categories = await tubiCategories();
    const seen = new Map<string, TubiCatalogEntry>();
    let partial = false;
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < categories.length) {
        const { slug, title } = categories[next++];
        try {
          const list = await tubiCategory(slug);
          for (const item of list.items) {
            const known = seen.get(item.link);
            if (known) known.categories.push(title);
            else seen.set(item.link, { item, categories: [title] });
          }
        } catch (e) { partial = true; /* left out of this search */ }
      }
    };
    await Promise.all(Array.from({ length: 4 }, worker));
    if (!seen.size) throw new Error("Couldn't load Tubi's titles. Try again in a moment.");
    return { entries: [...seen.values()], partial };
  }) as TubiCatalogCache;
  if (partial) cache.set('tubi:catalog', { entries, partial }, CATALOG_RETRY_MS);
  return entries;
}

/** Searches Tubi's titles (and category names) for every word of the search. */
export async function searchTubi(term: unknown): Promise<StreamingSearchItem[]> {
  const words = clean(term, 100).toLowerCase().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const catalog = await tubiCatalog();
  const score = ({ item, categories }: TubiCatalogEntry): number => {
    const title = item.title.toLowerCase();
    if (!words.every(w => title.includes(w) || categories.some(c => c.toLowerCase().includes(w)))) return -1;
    return (words.every(w => title.includes(w)) ? 2 : 0) + (title.startsWith(words[0]) ? 1 : 0);
  };
  return catalog.map(e => ({ e, s: score(e) })).filter(x => x.s >= 0)
    .sort((a, b) => b.s - a.s).slice(0, MAX_RESULTS).map(x => x.e.item);
}
