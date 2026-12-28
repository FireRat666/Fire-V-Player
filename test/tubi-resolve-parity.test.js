'use strict';
// Side-by-side behavioral parity tests for public/tubi-resolve.js: runs the ORIGINAL
// script (test/fixtures/tubi-resolve.orig.txt) and the TypeScript build (public/tubi-resolve.js)
// against identical deterministic fakes for search iframes/tiles, fetch, window.O,
// AbortController, timers, and Date.now.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const ROOT = path.resolve(__dirname, '..');
const ORIG_SRC = fs.readFileSync(path.join(ROOT, 'test', 'fixtures', 'tubi-resolve.orig.txt'), 'utf8');
const BUILT_SRC = fs.readFileSync(
  process.env.FVP_TEST_TUBI_RESOLVE_PATH || path.join(ROOT, 'public', 'tubi-resolve.js'),
  'utf8'
);

function makeTile({ href, title, year, duration, tags, rating, ratingAlt, imgSrc, currentSrc, titleClass = true }) {
  return {
    querySelector(sel) {
      if (sel === 'a.web-content-tile__title') {
        return titleClass ? { getAttribute: k => (k === 'href' ? href : null), textContent: title } : null;
      }
      if (sel === 'a[href]') {
        return { getAttribute: k => (k === 'href' ? href : null), textContent: title };
      }
      if (sel === 'img') {
        return (imgSrc !== undefined || currentSrc !== undefined) ? { src: imgSrc || '', currentSrc: currentSrc || '' } : null;
      }
      if (sel === '.web-content-tile__year') return year !== undefined ? { textContent: year } : null;
      if (sel === '.web-content-tile__duration') return duration !== undefined ? { textContent: duration } : null;
      if (sel === '.web-content-tile__tags') return tags !== undefined ? { textContent: tags } : null;
      if (sel === '.web-content-tile__rating .web-rating') return rating !== undefined ? { textContent: rating } : null;
      if (sel === '.web-rating') return ratingAlt !== undefined ? { textContent: ratingAlt } : null;
      return null;
    }
  };
}

function wrapDataHtml(dataObj, rqObj) {
  let html = `<html><script>window.__data=${JSON.stringify(dataObj)};</script>`;
  if (rqObj !== undefined) {
    html += `<script>window.__REACT_QUERY_STATE__=${JSON.stringify(rqObj)};</script>`;
  }
  return html + '</html>';
}

function createHarness(src, opts = {}) {
  let now = opts.startTime !== undefined ? opts.startTime : 1_700_000_000_000;
  let nextTimerId = 1;
  const timers = new Map();
  const fetches = [];
  const rawSent = [];
  const sent = [];
  const consoleLogs = [];
  const frames = [];
  const listeners = {};

  function FakeDate(...args) {
    if (!(this instanceof FakeDate)) return new Date(now).toString();
    if (args.length === 0) return new Date(now);
    return new Date(...args);
  }
  FakeDate.now = () => now;

  function fakeSetTimeout(fn, ms = 0) {
    const id = nextTimerId++;
    const delay = Math.max(0, Number(ms) || 0);
    timers.set(id, { id, fn, at: now + delay });
    return id;
  }
  function fakeClearTimeout(id) {
    timers.delete(id);
  }
  async function flush(rounds = 15) {
    for (let i = 0; i < rounds; i++) await new Promise(r => setImmediate(r));
  }
  async function advance(ms) {
    const target = now + ms;
    for (let g = 0; g < 3000; g++) {
      await flush(8);
      let earliest = null;
      for (const t of timers.values()) {
        if (t.at <= target && (!earliest || t.at < earliest.at || (t.at === earliest.at && t.id < earliest.id))) {
          earliest = t;
        }
      }
      if (!earliest) break;
      timers.delete(earliest.id);
      now = earliest.at;
      earliest.fn();
    }
    now = target;
    await flush(10);
  }

  const win = {
    addEventListener(type, fn) {
      (listeners[type] = listeners[type] || []).push(fn);
    }
  };
  if (!opts.noBridgeAtStart) {
    win.O = {
      sendMessage(ch, json) {
        rawSent.push({ ch, json });
        sent.push(JSON.parse(json));
      }
    };
  }

  const doc = {
    createElement(tag) {
      const el = {
        tagName: tag.toUpperCase(),
        style: { cssText: '' },
        src: '',
        removed: false,
        contentDocument: null,
        remove() { el.removed = true; }
      };
      return el;
    },
    body: {
      appendChild(el) {
        frames.push(el);
        if (opts.onFrame) opts.onFrame(el, frames.length - 1, { now: () => now });
        return el;
      }
    }
  };

  const fakeFetch = (url, init = {}) => {
    const rec = {
      url,
      credentials: init.credentials,
      hasSignal: !!init.signal,
      aborted: false
    };
    fetches.push(rec);
    if (init.signal) {
      if (init.signal.aborted) rec.aborted = true;
      else init.signal.addEventListener('abort', () => { rec.aborted = true; });
    }
    return opts.fetch(url, init, { now: () => now, advanceTime: dt => { now += dt; }, setTimeout: fakeSetTimeout, clearTimeout: fakeClearTimeout, rec });
  };

  const sandbox = {
    window: win,
    document: doc,
    console: { log(m) { consoleLogs.push(String(m)); } },
    setTimeout: fakeSetTimeout,
    clearTimeout: fakeClearTimeout,
    Date: FakeDate,
    fetch: fakeFetch,
    AbortController,
    encodeURIComponent,
    isFinite,
    Number,
    String,
    Object,
    Array,
    Math,
    JSON,
    Promise,
    Error,
    RegExp
  };
  vm.createContext(sandbox);
  vm.runInContext(src, sandbox, { filename: 'tubi-resolve.js' });

  function post(detail) {
    (listeners.bsmessage || []).forEach(fn => fn({ detail }));
  }

  return {
    win,
    frames,
    fetches,
    rawSent,
    sent,
    consoleLogs,
    timers,
    post,
    emitError: ev => (listeners.error || []).forEach(fn => fn(ev)),
    emitRejection: ev => (listeners.unhandledrejection || []).forEach(fn => fn(ev)),
    attachBridge() {
      win.O = {
        sendMessage(ch, json) {
          rawSent.push({ ch, json });
          sent.push(JSON.parse(json));
        }
      };
    },
    advance,
    flush,
    getNow: () => now,
    snapshot() {
      return {
        fetches,
        rawSent,
        sent,
        consoleLogs,
        frames: frames.map(f => ({ src: f.src, cssText: f.style.cssText, removed: f.removed })),
        pendingTimers: timers.size
      };
    }
  };
}

async function runBoth(makeOpts, scenario) {
  const orig = createHarness(ORIG_SRC, makeOpts('orig'));
  const built = createHarness(BUILT_SRC, makeOpts('built'));
  await scenario(orig);
  await scenario(built);
  assert.deepStrictEqual(built.snapshot(), orig.snapshot());
  assert.strictEqual(built.timers.size, 0, 'no timers leaked');
  return { orig, built };
}

test('parity: startup bridge retry, 20-error cap, and bsmessage input validation', async () => {
  await runBoth(
    () => ({
      noBridgeAtStart: true,
      fetch: () => Promise.reject(new Error('unexpected'))
    }),
    async env => {
      await env.advance(100);
      env.attachBridge();
      await env.advance(100);
      for (let i = 1; i <= 12; i++) {
        env.emitError({ message: i === 1 ? '' : 'e' + i, filename: 'https://tubitv.com/a.js?x=1', lineno: i });
      }
      for (let i = 1; i <= 10; i++) {
        env.emitRejection({ reason: i === 1 ? new Error('r1') : 'str' + i });
      }
      // Ignored messages: invalid JSON, missing numeric n, invalid stream/series id
      env.post({ message: '{bad' });
      env.post({ message: JSON.stringify({ type: 'stream', n: '1', id: '123' }) });
      env.post({ message: JSON.stringify({ type: 'stream', n: 1, id: 'abc' }) });
      env.post({ message: JSON.stringify({ type: 'series', n: 2, id: '1234567890123' }) });
      await env.flush();
    }
  );
});

test('parity: search iframe polling, dedup, 40-item cap, no-results, timeout, and search replacement', async () => {
  // 1) Normal search with growing tiles -> stabilizes after 3 polls with pictures; also dedup & MAX_RESULTS=40 & fallback rating/link
  await runBoth(
    () => ({
      onFrame: (frame, idx) => {
        if (idx === 0) {
          // 45 tiles (with 2 dupes + 1 non-matching href -> capped at 40)
          const tiles = [
            makeTile({ href: '/movies/101/matrix', title: 'The\nMatrix\x00', year: '1999', duration: '2h 16m', tags: 'Sci-Fi', rating: 'R', currentSrc: 'https://img/101.jpg' }),
            makeTile({ href: '/movies/101/dup', title: 'Dup', year: '1999', duration: '1h', tags: 'Dup', rating: 'R', imgSrc: 'https://img/dup.jpg' }),
            makeTile({ href: '/tv-shows/202/ep', title: 'Pilot', year: '2020', duration: '45m', tags: 'Drama', ratingAlt: 'TV-14', imgSrc: 'https://img/202.jpg', titleClass: false }),
            makeTile({ href: '/series/303/show', title: 'Big Show', year: '2021', duration: 'bad', tags: 'Comedy', rating: 'TV-PG', imgSrc: 'https://img/303.jpg' }),
            makeTile({ href: '/about', title: 'Not a title', imgSrc: 'https://img/skip.jpg' })
          ];
          for (let i = 0; i < 40; i++) {
            tiles.push(makeTile({ href: `/movies/${1000 + i}`, title: 'M' + i, year: '2022', duration: '1h 5m', tags: 'Tag', rating: 'PG', imgSrc: `https://img/${i}.jpg` }));
          }
          frame.contentDocument = { body: { innerText: 'Results' }, querySelectorAll: () => tiles };
        } else if (idx === 1) {
          // Pictures missing -> waits until stable >= 6
          const tiles = [makeTile({ href: '/movies/505', title: 'NoPic', year: '2023', duration: '30m', tags: '', rating: '' })];
          frame.contentDocument = { body: { innerText: 'Results' }, querySelectorAll: () => tiles };
        } else if (idx === 2) {
          // Empty "No results" -> triggers after > 8000ms
          frame.contentDocument = { body: { innerText: 'Sorry, no results found.' }, querySelectorAll: () => [] };
        } else if (idx === 3) {
          // Replaced by idx === 4
          frame.contentDocument = { body: { innerText: 'Loading...' }, querySelectorAll: () => [] };
        } else if (idx === 4) {
          // Times out at > 20000ms with zero items -> timeout error
          frame.contentDocument = { body: { innerText: 'Still loading...' }, querySelectorAll: () => [] };
        }
      },
      fetch: () => Promise.reject(new Error('unexpected'))
    }),
    async env => {
      // Test direct object detail & string detail & { message } detail
      env.post({ message: JSON.stringify({ type: 'search', n: 1, term: 'matrix' }) });
      await env.advance(3000);
      env.post(JSON.stringify({ type: 'search', n: 2, term: 'nopic' }));
      await env.advance(4000);
      env.post({ type: 'search', n: 3, term: 'empty' });
      await env.advance(10000);
      // Search 4 replaced immediately by search 5 which times out after 20s
      env.post({ type: 'search', n: 4, term: 'replaced' });
      await env.advance(1000);
      env.post({ type: 'search', n: 5, term: 'slow' });
      await env.advance(21000);
    }
  );

  // 2) Search timeout at 20s WITH growing tiles (never stabilized) -> returns last read items as ok:true!
  await runBoth(
    () => ({
      onFrame: frame => {
        let count = 1;
        frame.contentDocument = {
          body: { innerText: 'Growing' },
          querySelectorAll: () => Array.from({ length: count++ }, (_, i) =>
            makeTile({ href: `/movies/${7000 + i}`, title: 'Grow ' + i, year: '2024', duration: '1h', tags: '', rating: 'PG' })
          )
        };
      },
      fetch: () => Promise.reject(new Error('unexpected'))
    }),
    async env => {
      env.post({ type: 'search', n: 1, term: 'growing' });
      await env.advance(21000);
    }
  );
});

test('parity: stream selection (H.264 vs HEVC vs DRM vs needs_login), :undefined sanitization, ratings, and seriesRatings', async () => {
  await runBoth(
    () => ({
      fetch: (url, init) => {
        if (url === '/movies/100') {
          // Raw HTML with :undefined to test regex replacement + codec preference (H.264 over HEVC, skip DRM)
          const raw = '<html><script>window.__data={"extra":undefined,"video":{"byId":{"100":{"title":"Action\\tMovie","duration":5432.6,"landscape_images":["//cdn.tubi/pic.jpg"],"ratings":[{"value":"PG-13"},{"code":""}],"video_resources":[{"type":"hls_widevine","codec":"H264","manifest":{"url":"https://drm.m3u8"}},{"type":"hls","codec":"H265","manifest":{"url":"https://hevc.m3u8"}},{"type":"hls","codec":"AVC1","manifest":{"url":"https://avc.m3u8"}}]}}}}; </script></html>';
          return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(raw) });
        }
        if (url === '/tv-shows/200') {
          return Promise.resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml({
              video: {
                byId: {
                  '200': {
                    title: 'Ep 1', duration: 1800, posterarts: ['https://cdn.tubi/ep1.jpg'],
                    ratings: [{ value: 'TV-14' }], series_id: '0999',
                    video_resources: [{ type: 'hls', codec: 'UNKNOWN', manifest: { url: 'https://ep.m3u8' } }]
                  }
                }
              }
            }))
          });
        }
        if (url === '/series/999') {
          return Promise.resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml({
              video: { byId: { '0999': { title: 'Parent', ratings: [{ code: 'TV-MA' }] } } }
            }))
          });
        }
        if (url === '/tv-shows/201') {
          // Episode with no series_id -> seriesRatings: null
          return Promise.resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml({
              video: {
                byId: {
                  '201': {
                    title: 'Orphan Ep', duration: 600, thumbnails: ['https://cdn.tubi/ep2.jpg'],
                    ratings: [{ value: 'TV-G' }],
                    video_resources: [{ type: 'hls', codec: 'HEVC', manifest: { url: 'https://hevc-only.m3u8' } }]
                  }
                }
              }
            }))
          });
        }
        if (url === '/movies/301') {
          return Promise.resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml({ video: { byId: { '301': { title: 'DRM', video_resources: [{ type: 'hls', license_server: 'https://lic', manifest: { url: 'https://x.m3u8' } }] } } } }))
          });
        }
        if (url === '/movies/302') {
          return Promise.resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml({ video: { byId: { '302': { title: 'Login', needs_login: true, video_resources: [] } } } }))
          });
        }
        if (url === '/movies/404') return Promise.resolve({ ok: false, status: 404 });
        if (url === '/movies/500') return Promise.resolve({ ok: false, status: 500 });
        if (url === '/movies/999') return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve('<html>no data</html>') });
        if (url === '/movies/777') {
          return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
        }
        return Promise.reject(new Error('unexpected ' + url));
      }
    }),
    async env => {
      env.post({ type: 'stream', n: 1, kind: 'movie', id: '100' });
      env.post({ type: 'stream', n: 2, kind: 'episode', id: '200' });
      env.post({ type: 'stream', n: 3, kind: 'episode', id: '201' });
      env.post({ type: 'stream', n: 4, kind: 'movie', id: '301' });
      env.post({ type: 'stream', n: 5, kind: 'movie', id: '302' });
      env.post({ type: 'stream', n: 6, kind: 'movie', id: '404' });
      env.post({ type: 'stream', n: 7, kind: 'movie', id: '500' });
      env.post({ type: 'stream', n: 8, kind: 'movie', id: '999' });
      env.post({ type: 'stream', n: 9, kind: 'movie', id: '777' });
      await env.advance(14999);
      assert.ok(!env.sent.some(m => m.type === 'result' && m.n === 9), 'still pending at 14999ms');
      await env.advance(1);
      assert.ok(env.sent.some(m => m.type === 'result' && m.n === 9 && m.ok === false), 'timed out at exact 15000ms PAGE_TIMEOUT_MS');
    }
  );
});

test('parity: series (multi-season, season 0, missing season, partial fallback, episode cache, 300 truncation, and 60s deadline)', async () => {
  // 1) Multi-season with __REACT_QUERY_STATE__, episode cache hit across calls, failed ep -> partial, season filter & missing season
  await runBoth(
    () => ({
      fetch: url => {
        if (url === '/series/500') {
          const data = {
            video: {
              byId: {
                '0500': { title: 'Cool Series', ratings: [{ value: 'TV-14' }] },
                '1001': { title: 'Pilot', duration: 1200, thumbnails: ['//img/e1.jpg'], ratings: [{ value: 'TV-PG' }] },
                '1002': { title: 'S01:E02 - Already Named', duration: 1300, thumbnails: ['https://img/e2.jpg'], ratings: [{ value: 'TV-14' }] }
              }
            }
          };
          const rq = '<html><script>window.__data=' + JSON.stringify(data) + ';</script>'
            + '<script>window.__REACT_QUERY_STATE__={"queries":[undefined,{"queryKey":["seriesPaginationInfo","500"],"state":{"data":{"seasons":['
            + '{"number":2,"episodes":[{"id":"2002","num":2},{"id":"2001","num":1}]},'
            + '{"number":0,"episodes":[{"id":"9001","num":1}]},'
            + '{"number":1,"episodes":[{"id":"1002","num":2},{"id":"1001","num":1}]}'
            + ']}}}]};</script></html>';
          return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(rq) });
        }
        if (url === '/tv-shows/2001') {
          return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(wrapDataHtml({ video: { byId: { '2001': { title: 'S2 First', duration: 1500, ratings: [{ value: 'TV-14' }] } } } })) });
        }
        if (url === '/tv-shows/2002') {
          return Promise.resolve({ ok: false, status: 500 }); // fails -> partial: true, not cached
        }
        if (url === '/tv-shows/9001') {
          return Promise.resolve({ ok: true, status: 200, text: () => Promise.resolve(wrapDataHtml({ video: { byId: { '9001': { title: 'Special', duration: 900, ratings: [] } } } })) });
        }
        if (url === '/series/501') {
          // No __REACT_QUERY_STATE__ -> fallback to s.seasons, partial: true
          return Promise.resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml({
              video: {
                byId: {
                  '501': { title: 'Fallback Show', ratings: [], seasons: [{ number: 1, episodes: [{ id: '1001', episode_number: 1 }] }] },
                  '1001': { title: 'Only Ep', duration: 600, ratings: [] }
                }
              }
            }))
          });
        }
        return Promise.reject(new Error('unexpected ' + url));
      }
    }),
    async env => {
      env.post({ type: 'series', n: 1, id: '500' }); // all seasons (0, 1, 2)
      await env.advance(100);
      env.post({ type: 'series', n: 2, id: '500', season: 0 }); // season 0 specials (9001 hit from episode cache!)
      await env.advance(100);
      env.post({ type: 'series', n: 3, id: '500', season: 9 }); // missing season
      await env.advance(100);
      env.post({ type: 'series', n: 4, id: '501' }); // fallback partial: true
      await env.advance(100);
    }
  );

  // 2) Truncation past MAX_EPISODES (300) AND 60s SERIES_DEADLINE_MS cutoff with hanging episodes
  const manyEps = Array.from({ length: 305 }, (_, i) => ({ id: String(5000 + i), num: i + 1 }));
  const knownById = { '0600': { title: 'Huge Show', ratings: [{ value: 'TV-PG' }] } };
  // Give the last 295 episodes inline details so only 5 need fetching and hang -> tests deadline + known slot fill!
  for (let i = 5; i < 300; i++) knownById[String(5000 + i)] = { title: 'Inline ' + i, duration: 100, ratings: [] };
  const { built } = await runBoth(
    () => ({
      fetch: (url, init) => {
        if (url === '/series/600') {
          return Promise.resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml(
              { video: { byId: knownById } },
              { queries: [{ queryKey: ['seriesPaginationInfo', '600'], state: { data: { seasons: [{ number: 1, episodes: manyEps }] } } }] }
            ))
          });
        }
        // Episodes 5000..5004 hang until page timeout / series deadline
        return new Promise((_, reject) => init.signal.addEventListener('abort', () => reject(new Error('aborted'))));
      }
    }),
    async env => {
      env.post({ type: 'series', n: 1, id: '600' });
      await env.advance(65000);
    }
  );
  const res = built.sent.find(m => m.type === 'result' && m.n === 1);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(res.items.length, 300);
  assert.strictEqual(res.truncated, true);
  assert.strictEqual(res.partial, true);

  // 3) True SERIES_DEADLINE_MS (60s) race: 40 slow episodes (10s each, 4 at once -> 100s needed) stop at 60s!
  const slowEps = Array.from({ length: 40 }, (_, i) => ({ id: String(8000 + i), num: i + 1 }));
  const slowById = { '0700': { title: 'Slow Show', ratings: [{ value: 'TV-14' }] } };
  // Put episode 39 in byId so unreached-slot inline lookup is exercised too!
  slowById['8039'] = { title: 'Finale Inline', duration: 2400, ratings: [{ value: 'TV-14' }] };
  const { built: deadlineBuilt } = await runBoth(
    () => ({
      fetch: (url, init, ctx) => {
        if (url === '/series/700') {
          return Promise.resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml(
              { video: { byId: slowById } },
              { queries: [{ queryKey: ['seriesPaginationInfo', '700'], state: { data: { seasons: [{ number: 1, episodes: slowEps }] } } }] }
            ))
          });
        }
        // Each episode resolves after 10s on the fake clock (less than 15s PAGE_TIMEOUT_MS, so workers keep advancing until 60s SERIES_DEADLINE_MS)
        const epId = url.split('/').pop();
        return new Promise((resolve, reject) => {
          const timer = ctx.setTimeout(() => resolve({
            ok: true, status: 200,
            text: () => Promise.resolve(wrapDataHtml({ video: { byId: { [epId]: { title: 'Ep ' + epId, duration: 1000, ratings: [] } } } }))
          }), 10000);
          if (init.signal) init.signal.addEventListener('abort', () => { ctx.clearTimeout(timer); reject(new Error('aborted')); });
        });
      }
    }),
    async env => {
      env.post({ type: 'series', n: 1, id: '700' });
      await env.advance(60000); // exact SERIES_DEADLINE_MS fires and stops workers!
      await env.advance(20000); // drain any in-flight fake episode timers cleanly
    }
  );
  const dRes = deadlineBuilt.sent.find(m => m.type === 'result' && m.n === 1);
  assert.strictEqual(dRes.ok, true);
  assert.strictEqual(dRes.partial, true);
  assert.strictEqual(dRes.items[39].title, 'S01:E40 - Finale Inline');
});
