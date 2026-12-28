// Tubi page scraping (window.__data & window.__REACT_QUERY_STATE__), stream selection,
// ratings/artwork extraction, episode caching, and bounded multi-season series lookups.

import type {
  TubiRawSeriesItem,
  TubiResolveOutMessage,
  TubiStreamResultMessage
} from './messages';
import {
  EPISODES_AT_ONCE,
  MAX_EPISODES,
  PAGE_TIMEOUT_MS,
  SERIES_BUDGET_MS,
  SERIES_DEADLINE_MS,
  clean,
  errorText,
  httpsUrl
} from './resolve-constants';
import type {
  TubiContentRaw,
  TubiPageData,
  TubiReactQueryState,
  TubiSeasonRaw
} from './resolve-types';

// Every season of a series page, from its query state (as server/streaming.js reads it):
// [{number, episodes: [{id, num}]}], or null. The site data has the first season's episodes only.
export function seasonsOf(html: string): TubiSeasonRaw[] | null {
  var start = html.indexOf('window.__REACT_QUERY_STATE__=');
  if (start < 0) return null;
  var end = html.indexOf('</script>', start);
  try {
    var body = html.slice(start + 'window.__REACT_QUERY_STATE__='.length, end).trim().replace(/;\s*$/, '')
      .replace(/([:[,])undefined(?=[,}\]])/g, '$1null');
    var parsed = JSON.parse(body) as TubiReactQueryState;
    var queries = parsed.queries || [];
    for (var i = 0; i < queries.length; i++) {
      var q = queries[i];
      if (q && q.queryKey && q.queryKey[0] === 'seriesPaginationInfo') {
        var seasons = q.state && q.state.data && q.state.data.seasons;
        return Array.isArray(seasons) ? seasons : null;
      }
    }
  } catch (e) {}
  return null;
}

// A page's site data. The read is given up (and aborted) after timeoutMs, headers and body both.
export function pageData(path: string, timeoutMs?: number): Promise<TubiPageData> {
  var ctrl = typeof AbortController === 'function' ? new AbortController() : null;
  var timer: ReturnType<typeof setTimeout> | 0 = 0;
  var expired = new Promise<TubiPageData>(function (_resolve, reject) {
    timer = setTimeout(function () {
      try { if (ctrl) ctrl.abort(); } catch (e) {}
      reject(new Error("Tubi didn't answer in time."));
    }, Math.max(1, timeoutMs || PAGE_TIMEOUT_MS));
  });
  var read: Promise<TubiPageData> = fetch('/' + path, { credentials: 'omit', signal: ctrl ? ctrl.signal : undefined }).then(function (res) {
    if (res.status === 404) throw new Error("That Tubi page doesn't exist (or isn't available here).");
    if (!res.ok) throw new Error('Tubi answered ' + res.status + '.');
    return res.text();
  }).then(function (html) {
    var start = html.indexOf('window.__data=');
    if (start < 0) throw new Error("Couldn't read that Tubi page here.");
    var end = html.indexOf('</script>', start);
    var body = html.slice(start + 'window.__data='.length, end).trim().replace(/;\s*$/, '').replace(/:undefined(?=[,}\]])/g, ':null');
    var data = JSON.parse(body) as TubiPageData;
    if (/^series\//.test(path)) data.fvpSeasons = seasonsOf(html);
    return data;
  });
  return Promise.race([read, expired]).then(
    function (data) { clearTimeout(timer); return data; },
    function (e) { clearTimeout(timer); throw e; }
  );
}

// A title's ratings' values (["TV-MA"]), as its page data has them.
export function ratings(c: TubiContentRaw | null | undefined): string[] {
  return ((c && c.ratings) || []).map(function (r) { return clean(r && (r.value || r.code), 20); }).filter(Boolean);
}

export function picture(c: TubiContentRaw | null | undefined): string {
  var list = (c && (c.thumbnails || c.landscape_images || c.posterarts)) || [];
  return httpsUrl(list[0] || '');
}

// The playable stream of a movie or episode: a plain HLS one, H.264 if there is one (as the server picks).
export function lookupStream(
  send: (msg: TubiResolveOutMessage) => void,
  n: number,
  kind: 'movie' | 'episode',
  id: string
): void {
  pageData((kind === 'episode' ? 'tv-shows/' : 'movies/') + id).then(function (data) {
    var c = data.video && data.video.byId && data.video.byId[id];
    if (!c) throw new Error("That Tubi video isn't available here.");
    var content: TubiContentRaw = c;
    var plain = (content.video_resources || []).filter(function (r) {
      return !!(r && r.manifest && r.manifest.url && /^hls/i.test(r.type || '') && !/widevine|playready|fairplay|drm/i.test(r.type || '') && !r.license_server);
    });
    var pick = plain.filter(function (r) { return /264|avc/i.test(r.codec || ''); })[0]
      || plain.filter(function (r) { return !/265|hevc/i.test(r.codec || ''); })[0] || plain[0];
    if (!pick) throw new Error(content.needs_login ? 'Tubi only plays this one for signed-in viewers.' : "Tubi only offers this one with copy protection, which can't play here.");
    var pickUrl = String((pick.manifest && pick.manifest.url) || '');
    // An episode's series' ratings too (a series for adults makes each episode so, as the server
    // rules); null when its page couldn't be read or an episode has no usable series id (so it
    // counts as unknown), left out for a movie (no series).
    var sid = String(content.series_id || '').replace(/^0/, '');
    var series: Promise<string[] | null | undefined> = /^\d{1,12}$/.test(sid) ? pageData('series/' + sid).then(function (d) {
      var b = (d.video && d.video.byId) || {};
      var s = b['0' + sid] || b[sid];
      return s ? ratings(s) : null;
    }, function () { return null; }) : Promise.resolve(kind === 'episode' ? null : undefined);
    return series.then(function (seriesRatings) {
      var msg: TubiStreamResultMessage = {
        type: 'result',
        n: n,
        ok: true,
        url: pickUrl,
        title: clean(content.title, 200),
        duration: Math.round(Number(content.duration) || 0) * 1000,
        thumbnail: picture(content),
        ratings: ratings(content)
      };
      if (seriesRatings !== undefined) msg.seriesRatings = seriesRatings;
      send(msg);
    });
  }).catch(function (e: unknown) {
    send({ type: 'result', n: n, ok: false, reason: errorText(e) });
  });
}

interface WantedEpisode {
  season: number;
  ep: { id: string; num: number };
}

export function createSeriesLookup(
  send: (msg: TubiResolveOutMessage) => void
): (n: number, id: string, season: number | null) => void {
  // An episode the series page has no details of (a season after the first), from its own page.
  var episodes: Record<string, Promise<TubiContentRaw>> = {};
  function episode(id: string): Promise<TubiContentRaw> {
    if (!episodes[id]) {
      episodes[id] = pageData('tv-shows/' + id).then(function (data) {
        var c = data.video && data.video.byId && data.video.byId[id];
        if (!c) throw new Error("That Tubi episode isn't available here.");
        return c;
      });
      episodes[id].catch(function () { delete episodes[id]; });
    }
    return episodes[id];
  }

  // A series' episodes, season 1 first and each in order, or one season's (`season`: its number).
  // The series page has the details of its first season's episodes only (at most 20); every
  // season's are listed by id, and the rest are read from their own pages, a few at a time.
  return function series(n: number, id: string, season: number | null): void {
    var started = Date.now();
    function left(): number { return started + SERIES_BUDGET_MS - Date.now(); }
    pageData('series/' + id, Math.min(PAGE_TIMEOUT_MS, left())).then(function (data) {
      var byId = (data.video && data.video.byId) || {};
      var s = byId['0' + id] || byId[id];
      if (!s) throw new Error("That Tubi series isn't available here.");
      function num(v: unknown, fallback: number): number {
        return v != null && isFinite(Number(v)) && String(v).trim() !== '' ? Number(v) : fallback;
      }
      // Without the page's list of every season, the series data's (the first season only) is all
      // there is: the list is partial then, not the whole series.
      var fallback = !(data.fvpSeasons && data.fvpSeasons.length);
      var sourceSeasons = fallback ? (s.seasons || []) : (data.fvpSeasons || []);
      var listed = sourceSeasons.map(function (x, i) {
        return {
          n: num(x.number, 1000 + i),
          eps: (x.episodes || []).map(function (ep, k) {
            var known = byId[String(ep.id || '')] || {};
            return {
              id: String(ep.id || ''),
              num: num(ep.num != null ? ep.num : ep.episode_number != null ? ep.episode_number : known.episode_number, 1000 + k)
            };
          }).filter(function (ep) { return /^\d{1,12}$/.test(ep.id); })
        };
      }).sort(function (a, b) { return a.n - b.n; });
      var seasons = season != null ? listed.filter(function (x) { return x.n === season; }) : listed;
      if (season != null && !seasons.length) throw new Error('That Tubi series has no season ' + season + ' here.');
      var wanted: WantedEpisode[] = [];
      var truncated = false;
      seasons.forEach(function (x) {
        x.eps.slice().sort(function (a, b) { return a.num - b.num; }).forEach(function (ep) {
          if (wanted.length < MAX_EPISODES) wanted.push({ season: x.n, ep: ep });
          else truncated = true; // more than MAX_EPISODES: the first ones
        });
      });
      var items: Array<TubiRawSeriesItem | undefined> = new Array(wanted.length);
      var partial = fallback;
      var late = false;
      var next = 0;
      // An episode with its season and number in its title; c is null without its details (not
      // read in time, or its page wouldn't load), and it's still listed, so it can be played.
      function entry(k: number, c: TubiContentRaw | null): TubiRawSeriesItem {
        var w = wanted[k];
        var title = c ? clean(c.title, 150) : '';
        if (!/^S\d+\s*:?\s*E\d+/i.test(title) && w.season < 1000 && w.ep.num < 1000) {
          title = 'S' + String(w.season).padStart(2, '0') + ':E' + String(w.ep.num).padStart(2, '0') + (title ? ' - ' + title : '');
        }
        return {
          title: title || 'Tubi episode',
          thumbnail: c ? picture(c) : '',
          duration: c ? Math.max(0, Math.round(Number(c.duration) || 0)) * 1000 : 0,
          link: 'https://tubitv.com/tv-shows/' + w.ep.id,
          // Without its details, the series' own rating stands for it.
          ratings: c ? ratings(c) : null
        };
      }
      function worker(): Promise<void> {
        if (late || next >= wanted.length) return Promise.resolve();
        var k = next++;
        var known = byId[wanted[k].ep.id];
        return (known ? Promise.resolve<TubiContentRaw | null>(known) : episode(wanted[k].ep.id)).then(
          function (c) { return c; },
          function () { partial = true; return null; }
        ).then(function (c) {
          if (!late) items[k] = entry(k, c);
          return worker();
        });
      }
      var workers: Array<Promise<void>> = [];
      for (var i = 0; i < EPISODES_AT_ONCE; i++) workers.push(worker());
      var timer: ReturnType<typeof setTimeout>;
      return Promise.race([
        Promise.all(workers),
        new Promise<void>(function (resolve) { timer = setTimeout(resolve, Math.max(0, Math.min(SERIES_DEADLINE_MS, left()))); })
      ]).then(function () {
        clearTimeout(timer);
        late = true;
        // A slot not reached in time still gets the series page's details where it has them.
        var finalItems: TubiRawSeriesItem[] = [];
        for (var k = 0; k < items.length; k++) {
          var existing = items[k];
          if (existing) {
            finalItems.push(existing);
            continue;
          }
          var known = byId[wanted[k].ep.id];
          finalItems.push(entry(k, known || null));
          if (!known) partial = true;
        }
        var name = clean(s.title, 120) || 'Tubi series';
        send({
          type: 'result',
          n: n,
          ok: true,
          title: season != null ? clean(name + ', Season ' + season, 120) : name,
          items: finalItems,
          partial: partial,
          truncated: truncated,
          ratings: ratings(s)
        });
      });
    }).catch(function (e: unknown) {
      send({ type: 'result', n: n, ok: false, reason: errorText(e) });
    });
  };
}
