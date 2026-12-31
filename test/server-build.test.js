'use strict';
// Umbrella build verification test for all TypeScript-built files under server/.
// Ensures every non-declaration .ts file in src/server/ is listed in SERVER_TARGETS,
// every committed server/*.js matches a fresh build byte-for-byte, keeps exact strict
// directive presence/absence, has no synthetic __esModule marker, and src/server/ uses
// no forbidden TypeScript escapes (@ts-nocheck, @ts-ignore, any, as unknown as).

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { SERVER_TARGETS, buildServerTarget } = require('../scripts/build.js');
const { ROOT } = require('./server-harness.js');

function walk(dir, out = []) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(p, out);
    else out.push(p);
  }
  return out;
}

test('every src/server/**/*.ts source is in SERVER_TARGETS and matches its fresh build', async () => {
  const srcRoot = path.join(ROOT, 'src', 'server');
  const tsFiles = walk(srcRoot)
    .filter(f => f.endsWith('.ts') && !f.endsWith('.d.ts'))
    .map(f => path.relative(srcRoot, f).replace(/\\/g, '/').replace(/\.ts$/, ''))
    .sort();

  const targetNames = SERVER_TARGETS.map(t => t.name).sort();
  // The parts of a large file are in a folder of its name, and are built into it.
  const isPart = f => targetNames.some(name => f.startsWith(`${name}/`));
  assert.deepStrictEqual(targetNames, tsFiles.filter(f => !isPart(f)), 'SERVER_TARGETS must match src/server/**/*.ts files');

  for (const target of SERVER_TARGETS) {
    const fresh = await buildServerTarget(target, { write: false });
    const committed = fs.readFileSync(path.join(ROOT, target.outFile), 'utf8');
    assert.strictEqual(committed, fresh, `${target.outFile} is out of date; run \`npm run build\``);
    assert.ok(
      committed.startsWith(`// Generated from ${target.entry} by \`npm run build\`. Do not edit directly.`),
      `${target.outFile} must carry generated banner`
    );
    assert.ok(!committed.includes('__esModule'), `${target.outFile} must not emit __esModule`);

    // Strict directive prologue must match the original fixture.
    // (Files made since the conversion have none.)
    const fixture = path.join(ROOT, 'test', 'fixtures', 'server', `${target.name}.orig.txt`);
    if (!fs.existsSync(fixture)) continue;
    const orig = fs.readFileSync(fixture, 'utf8');
    const hasStrict = s => /^(?:\/\*[\s\S]*?\*\/\s*|\/\/[^\n]*\n\s*)*['"]use strict['"]/.test(s);
    assert.strictEqual(hasStrict(committed), hasStrict(orig), `${target.outFile} strict mode mismatch`);
  }
});

test('src/server/**/*.ts sources contain no @ts-nocheck, @ts-ignore, any, or as unknown as', () => {
  const srcRoot = path.join(ROOT, 'src', 'server');
  const tsFiles = walk(srcRoot).filter(f => f.endsWith('.ts'));

  for (const file of tsFiles) {
    const raw = fs.readFileSync(file, 'utf8');
    assert.ok(!/@ts-nocheck/.test(raw), `${file}: @ts-nocheck is forbidden`);
    assert.ok(!/@ts-ignore/.test(raw), `${file}: @ts-ignore is forbidden`);
    assert.ok(!/@ts-expect-error/.test(raw), `${file}: @ts-expect-error is forbidden`);

    const codeOnly = raw
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/[^\n]*/g, '')
      .replace(/'(?:\\.|[^'\\])*'|"(?:\\.|[^"\\])*"|`(?:\\.|[^`\\])*`/g, '""');
    assert.ok(!/\bas\s+unknown\s+as\b/.test(codeOnly), `${file}: as unknown as is forbidden`);
    assert.ok(!/(?::\s*any\b|<any\b|\bas\s+any\b|\bany\[\])/.test(codeOnly), `${file}: any type is forbidden`);
  }
});
