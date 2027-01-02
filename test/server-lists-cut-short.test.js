'use strict';
// A YouTube playlist says it was cut short whenever there was more to read than was read.

const test = require('node:test');
const assert = require('node:assert/strict');
const { readServerSources, loadCjsModule } = require('./server-harness.js');

// A playlist given in pages of these sizes, read up to `max` videos.
async function read(pages, max) {
  const { built, virtualFilename } = readServerSources('lists', 'FVP_TEST_LISTS_PATH');
  let n = 0;
  const page = k => ({
    info: { title: { text: 'List' } },
    items: Array.from({ length: pages[k] }, () => ({ id: String(++n).padStart(11, '0'), title: 'V' })),
    has_continuation: k + 1 < pages.length,
    getContinuation: async () => page(k + 1)
  });
  const mod = loadCjsModule(built, {
    filename: virtualFilename,
    mocks: { './youtube/youtubeiService.js': { getInnertube: async () => ({ getPlaylist: async () => page(0) }) } }
  });
  const list = await mod.exports.loadAny('PL1234567890ab', max);
  return [list.items.length, list.truncated];
}

test('a playlist longer than what is read says so, even when the pages end exactly there', async () => {
  assert.deepEqual(await read([2, 2, 1], 4), [4, true]);
  assert.deepEqual(await read([3, 3], 4), [4, true]);
});

test('a playlist read to its end is not cut short', async () => {
  assert.deepEqual(await read([2, 2], 4), [4, false]);
  assert.deepEqual(await read([2, 1], 4), [3, false]);
  assert.deepEqual(await read([2, 0, 5], 4), [2, false]);
});
