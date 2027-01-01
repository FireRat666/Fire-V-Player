'use strict';
// Build verification and side-by-side behavioral parity tests for server/build-stamp.js.

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const http = require('node:http');
const os = require('node:os');
const path = require('node:path');
const express = require('express');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const {
  ROOT,
  readServerSources,
  loadCjsModule,
  assertExportParity
} = require('./server-harness.js');

const REL = 'build-stamp';

test('committed server/build-stamp.js matches a fresh build and preserves exact export shape', async () => {
  const target = SERVER_TARGETS.find(t => t.name === REL);
  assert.ok(target, 'build-stamp target should be configured in scripts/build.js');
  const fresh = await buildServerTarget(target, { write: false });
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BUILD_STAMP_PATH');
  if (!process.env.FVP_TEST_BUILD_STAMP_PATH) {
    assert.strictEqual(built, fresh, 'server/build-stamp.js is out of date; run `npm run build`');
  }
  assert.ok(built.startsWith('// Generated from src/server/build-stamp.ts by `npm run build`.'));

  const origMod = loadCjsModule(orig, { filename: virtualFilename });
  const builtMod = loadCjsModule(built, { filename: virtualFilename });
  assert.strictEqual(typeof builtMod.exports.cacheControl, 'function'); // (loading.test.js)
  delete builtMod.exports.cacheControl;
  assertExportParity(builtMod, origMod, 'server/build-stamp.js');
  assert.strictEqual(builtMod.exports.BUILD_TOKEN, '__FVP_BUILD__');
});

test('parity: buildLabel and stamp across safe, unsafe, empty, and multi-token inputs', () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BUILD_STAMP_PATH');
  const o = loadCjsModule(orig, { filename: virtualFilename }).exports;
  const b = loadCjsModule(built, { filename: virtualFilename }).exports;

  const versions = [
    '2026-12-20 (675dd93)',
    "2026-12-20 (ab'c\"\\<>;\n\r)",
    '!!!@@@###',
    '',
    null,
    undefined,
    12345,
    'v1.2.3-rc_1 (abc)'
  ];
  for (const v of versions) {
    assert.strictEqual(b.buildLabel(v), o.buildLabel(v));
    assert.strictEqual(
      b.stamp("a='__FVP_BUILD__';b='__FVP_BUILD__';", v),
      o.stamp("a='__FVP_BUILD__';b='__FVP_BUILD__';", v)
    );
  }
});

test('parity: middleware guards, path traversal, cache hit/invalidation (mtime & size), and error fallbacks', async () => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BUILD_STAMP_PATH');

  async function runMiddlewareSuite(source) {
    const root = '/virtual/public';
    const files = new Map([
      ['/virtual/public/marked.js', { isFile: true, mtimeMs: 100, size: 30, text: "a='__FVP_BUILD__';b='__FVP_BUILD__';" }],
      ['/virtual/public/UPPER.JS', { isFile: true, mtimeMs: 100, size: 20, text: "u='__FVP_BUILD__'" }],
      ['/virtual/public/plain.js', { isFile: true, mtimeMs: 100, size: 10, text: 'var x = 1;' }],
      ['/virtual/public/dir.js', { isFile: false, mtimeMs: 100, size: 0, text: '' }],
      ['/virtual/public2/evil.js', { isFile: true, mtimeMs: 100, size: 20, text: "'__FVP_BUILD__'" }],
      ['/virtual/secret.js', { isFile: true, mtimeMs: 100, size: 20, text: "'__FVP_BUILD__'" }]
    ]);
    const fsOps = [];
    const fakeFs = {
      promises: {
        async stat(p) {
          fsOps.push(['stat', p]);
          const entry = files.get(p);
          if (!entry) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
          return { isFile: () => entry.isFile, mtimeMs: entry.mtimeMs, size: entry.size };
        },
        async readFile(p, enc) {
          fsOps.push(['readFile', p, enc]);
          const entry = files.get(p);
          if (!entry || entry.readErr) throw new Error('EACCES');
          return entry.text;
        }
      }
    };
    const { exports: mod } = loadCjsModule(source, {
      filename: virtualFilename,
      mocks: { fs: fakeFs }
    });
    const mw = mod.middleware(root, '2026-12-28 (abc1234)');

    async function invoke(method, reqPath) {
      const headers = {};
      let contentType = null;
      let sent = null;
      let nextCalls = 0;
      const req = { method, path: reqPath };
      const res = {
        set(k, v) { headers[k] = v; },
        type(t) { contentType = t; },
        send(body) { sent = body; }
      };
      await mw(req, res, () => { nextCalls++; });
      return { headers, contentType, sent, nextCalls };
    }

    const results = [];
    // Methods & extensions
    results.push(['POST', await invoke('POST', '/marked.js')]);
    results.push(['non-js', await invoke('GET', '/index.html')]);
    results.push(['bad-uri', await invoke('GET', '/%E0%A4%A.js')]);
    // Traversal & sibling-prefix defense
    results.push(['traversal', await invoke('GET', '/../secret.js')]);
    results.push(['encoded-traversal', await invoke('GET', '/..%2fsecret.js')]);
    results.push(['sibling-prefix', await invoke('GET', '/../public2/evil.js')]);
    // Directory & missing
    results.push(['dir', await invoke('GET', '/dir.js')]);
    results.push(['missing', await invoke('GET', '/nope.js')]);
    // Unmarked file cached as null -> second call skips readFile
    results.push(['plain-1', await invoke('GET', '/plain.js')]);
    results.push(['plain-2', await invoke('GET', '/plain.js')]);
    // Marked file GET, HEAD, uppercase .JS, cache hit, mtime change, size change
    results.push(['marked-1', await invoke('GET', '/marked.js')]);
    results.push(['marked-2-cached', await invoke('GET', '/marked.js')]);
    results.push(['marked-head', await invoke('HEAD', '/marked.js')]);
    results.push(['upper-js', await invoke('GET', '/UPPER.JS')]);
    // Change mtime only -> re-reads
    files.get('/virtual/public/marked.js').mtimeMs = 200;
    files.get('/virtual/public/marked.js').text = "v2='__FVP_BUILD__'";
    results.push(['marked-mtime-change', await invoke('GET', '/marked.js')]);
    // Change size only -> re-reads
    files.get('/virtual/public/marked.js').size = 99;
    files.get('/virtual/public/marked.js').text = "v3='__FVP_BUILD__'";
    results.push(['marked-size-change', await invoke('GET', '/marked.js')]);
    // Read error -> calls next()
    files.get('/virtual/public/marked.js').size = 100;
    files.get('/virtual/public/marked.js').readErr = true;
    results.push(['marked-read-err', await invoke('GET', '/marked.js')]);

    return { results, fsOps };
  }

  const b = await runMiddlewareSuite(built);
  const o = await runMiddlewareSuite(orig);
  assert.deepStrictEqual(b, o);
});

test('parity: middleware HTTP replies (headers, ETag, 304, HEAD, static fallback) against Express', async t => {
  const { orig, built, virtualFilename } = readServerSources(REL, 'FVP_TEST_BUILD_STAMP_PATH');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fvp-bs-parity-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.writeFileSync(path.join(dir, 'app.js'), "const b = '__FVP_BUILD__';");
  fs.writeFileSync(path.join(dir, 'plain.js'), 'const p = 1;');

  async function exerciseHttp(source) {
    const mod = loadCjsModule(source, { filename: virtualFilename }).exports;
    const app = express();
    app.use(mod.middleware(dir, '2026-12-28 (1234567)'));
    app.use(express.static(dir));
    const server = await new Promise(resolve => {
      const s = app.listen(0, '127.0.0.1', () => resolve(s));
    });
    try {
      const port = server.address().port;
      const req = (method, urlPath, headers = {}) => new Promise((resolve, reject) => {
        http.request({ host: '127.0.0.1', port, method, path: urlPath, headers }, res => {
          let body = '';
          res.on('data', d => { body += d; });
          res.on('end', () => resolve({
            status: res.statusCode,
            cacheControl: res.headers['cache-control'],
            contentType: res.headers['content-type'],
            etag: res.headers.etag,
            body
          }));
        }).on('error', reject).end();
      });
      const r1 = await req('GET', '/app.js');
      const r304 = await req('GET', '/app.js', { 'If-None-Match': r1.etag });
      const rHead = await req('HEAD', '/app.js');
      const rPlain = await req('GET', '/plain.js');
      return { r1, r304, rHead, rPlain };
    } finally {
      server.closeAllConnections();
      await new Promise(r => server.close(r));
    }
  }

  assert.deepStrictEqual(await exerciseHttp(built), await exerciseHttp(orig));
});
