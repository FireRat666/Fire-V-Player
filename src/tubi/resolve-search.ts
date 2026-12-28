// Same-origin hidden iframe search for public/tubi-resolve.js: loads /search/<term>
// shrunk to a corner dot so thumbnails load, polls tiles until stable, and cancels any
// superseded search.

import type {
  TubiErrorResultMessage,
  TubiRawSearchItem,
  TubiResolveOutMessage,
  TubiSearchResultMessage
} from './messages';
import { MAX_RESULTS, SEARCH_TIMEOUT_MS, clean, parseLength } from './resolve-constants';

interface ActiveSearch {
  n: number;
  cancel: (reason: string) => void;
}

export function createSearcher(send: (msg: TubiResolveOutMessage) => void): (n: number, term: string) => void {
  // Only one search runs at a time; a newer one replaces it.
  var searching: ActiveSearch | null = null;

  return function search(n: number, term: string): void {
    if (searching) searching.cancel('A newer search replaced it.');
    var frame = document.createElement('iframe');
    // Big enough for its results, then shrunk to a dot in the corner: on screen, so its pictures load.
    frame.style.cssText = 'position:fixed;left:0;top:0;width:1280px;height:12000px;border:0;transform:scale(0.01);transform-origin:0 0;opacity:0.01;pointer-events:none;';
    frame.src = '/search/' + encodeURIComponent(term);
    var done = false;
    var timer: ReturnType<typeof setTimeout> | 0 = 0;
    var started = Date.now();
    var prev = -1;
    var stable = 0;

    function finish(msg: TubiSearchResultMessage | TubiErrorResultMessage): void {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (searching && searching.n === n) searching = null;
      try { frame.remove(); } catch (e) {}
      msg.type = 'result';
      msg.n = n;
      send(msg);
    }

    searching = { n: n, cancel: function (reason: string) { finish({ ok: false, reason: reason }); } };

    function read(doc: Document): { tiles: number; items: TubiRawSearchItem[] } {
      var tiles = doc.querySelectorAll('[data-test-id="web-ui-content-tile"]');
      var out: TubiRawSearchItem[] = [];
      var seen: Record<string, boolean> = {};
      for (var i = 0; i < tiles.length && out.length < MAX_RESULTS; i++) {
        var t = tiles[i];
        var a = t.querySelector('a.web-content-tile__title') || t.querySelector('a[href]');
        var href = a ? a.getAttribute('href') || '' : '';
        var m = /^\/(movies|tv-shows|series)\/(\d{1,12})(?:\/|$)/.exec(href);
        if (!m || seen[m[2]]) continue;
        seen[m[2]] = true;
        var img = t.querySelector('img') as HTMLImageElement | null;
        var year = t.querySelector('.web-content-tile__year');
        var length = t.querySelector('.web-content-tile__duration');
        var tags = t.querySelector('.web-content-tile__tags');
        // Its rating's badge ("TV-MA"), for leaving titles for adults out (see MediaSources.tubiMature).
        var rating = t.querySelector('.web-content-tile__rating .web-rating') || t.querySelector('.web-rating');
        out.push({
          kind: m[1] === 'series' ? 'series' : m[1] === 'tv-shows' ? 'episode' : 'movie',
          id: m[2],
          title: clean(a && a.textContent, 150),
          year: clean(year && year.textContent, 4),
          duration: parseLength(length && length.textContent),
          tags: clean(tags && tags.textContent, 120),
          rating: clean(rating && rating.textContent, 20),
          thumbnail: img ? String(img.currentSrc || img.src || '') : ''
        });
      }
      return { tiles: tiles.length, items: out };
    }

    function poll(): void {
      if (done) return;
      var doc: Document | null = null;
      try { doc = frame.contentDocument; } catch (e) {}
      if (doc && doc.body) {
        var got = read(doc);
        // "No results" (Tubi shows a message and no tiles) once the page has had time to answer.
        var empty = !got.tiles && Date.now() - started > 8000 && /no results|couldn.t find|try searching/i.test(doc.body.innerText || '');
        if (empty) { finish({ ok: true, items: [] }); return; }
        if (got.tiles && got.tiles === prev) stable++; else stable = 0;
        prev = got.tiles;
        // The list has stopped growing, and its pictures have had a moment to load.
        var pictures = got.items.filter(function (x) { return !!x.thumbnail; }).length;
        if (got.tiles && stable >= 3 && (pictures >= got.items.length || stable >= 6)) {
          finish({ ok: true, items: got.items });
          return;
        }
      }
      if (Date.now() - started > SEARCH_TIMEOUT_MS) {
        var last = doc && doc.body ? read(doc) : null;
        if (last && last.items.length) finish({ ok: true, items: last.items });
        else finish({ ok: false, reason: "Tubi's search page didn't answer in time." });
        return;
      }
      timer = setTimeout(poll, 400);
    }

    document.body.appendChild(frame);
    timer = setTimeout(poll, 800);
  };
}
