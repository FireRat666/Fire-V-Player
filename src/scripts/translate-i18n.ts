#!/usr/bin/env node
// Makes public/i18n/<code>.js, the playlist panel's translations, with LibreTranslate.
//
//   node scripts/translate-i18n.js                 # ja, zh, fr, de, es and pt, from http://127.0.0.1:5000
//   node scripts/translate-i18n.js --lang ja       # one language
//   node scripts/translate-i18n.js --force         # translate everything again
//   node scripts/translate-i18n.js --list          # just print the strings it found
//   node scripts/translate-i18n.js --check         # look over the existing translations, change nothing
//   LIBRETRANSLATE_URL=https://... LIBRETRANSLATE_KEY=... node scripts/translate-i18n.js
//   LIBRETRANSLATE_DOCKER=libretranslate node scripts/translate-i18n.js
//       # asks the server inside that Docker container (docker exec), for when its port isn't
//       # reachable from the host
//
// It reads the English text out of the panel's scripts (FILES): each quoted string that reads as
// words, with a symbol in front ("+ Add") left off, as setText looks it up without one. Strings
// already in a language's file are kept, so a translation corrected by hand stays; one the panel
// no longer has is dropped. {words} in a string are kept out of the translation and put back.
//
// scripts/i18n-fixes.json holds corrections by hand. They are put over the output every run, even
// with --force, so a run can't undo them. New machine translations that look doubtful (one word,
// which the translator gets with no context, or text that came back unchanged) are listed at the
// end to be checked; a wrong one gets its correction added to that file.
'use strict';
import fs = require('fs');
import path = require('path');

type TranslationDict = Record<string, string>;
type FixesMap = Record<string, Record<string, unknown>>;

interface CliArgs {
  force: boolean;
  langs: string[];
}

interface ProtectedText {
  out: string;
  vars: string[];
}

interface TranslateRequest {
  q: string[];
  source: string;
  target: string;
  format: string;
  api_key?: string;
}

interface TranslateResponse {
  translatedText?: unknown;
}

const ROOT = path.join(__dirname, '..');
const FILES = ['public/playlist-panel.js'];
const OUT_DIR = path.join(ROOT, 'public', 'i18n');
const URL_BASE = (process.env.LIBRETRANSLATE_URL || 'http://127.0.0.1:5000').replace(/\/$/, '');
const API_KEY = process.env.LIBRETRANSLATE_KEY || '';
const LANGS = ['ja', 'zh', 'fr', 'de', 'es', 'pt'];
// LibreTranslate's own codes where they differ from the panel's: zh is Simplified Chinese.
const LT_CODES: Record<string, string> = { zh: 'zh-Hans' };
const BATCH = 40;
const FIXES_FILE = path.join(__dirname, 'i18n-fixes.json');

function readFixes(): FixesMap {
  if (!fs.existsSync(FIXES_FILE)) return {};
  return JSON.parse(fs.readFileSync(FIXES_FILE, 'utf8'));
}

// Why a new machine translation may be wrong, or null.
function doubt(en: string, out: string): string | null {
  if (!/\s/.test(en.replace(/\.+$/, '').trim())) return 'one word, translated with no context';
  if (out.trim().toLowerCase() === en.trim().toLowerCase()) return 'came back unchanged';
  // A symbol the panel shows as an icon (✕ ★ ☆ ♛), lost or changed into another.
  const symbols = (t: string): string => (t.match(/[\u2190-\u2BFF]/g) || []).sort().join('');
  if (symbols(en) !== symbols(out)) return `a symbol changed (${symbols(en)} -> ${symbols(out) || 'none'})`;
  return null;
}

// Strings that are names, not words to translate.
const KEEP = new Set<string>(['Fire-V-Player', 'Fire-V-Player Karaoke', 'YouTube', 'Archive Films', 'Tubi', 'NASA+', 'ESO', 'ESO Fulldome', 'Shoutcast', 'Radio Browser', 'SomaFM', 'internet-radio.com',
  'Screen Share', 'Go Live', 'LIVE', 'CC', 'FireRat', 'English', 'Français', 'Deutsch', 'Español', 'Português', '日本語', '简体中文',
  'Dropbox', 'Twitch', 'Vimeo', 'VDO.Ninja', 'Google Drive', 'Bilibili', 'PeerTube', 'Owncast', 'Streamable',
  // Not shown in the panel: log lines, timeout names, words added to a search, a key name.
  'Panel destroyed during build', 'Loading the panel language', 'This app has no UI Kit', 'Using the UI Kit', 'No UI Kit in this app, using the plain look',
  '(scrolling list)', 'zoom karaoke', 'edkara', 'Enter']);
// Not shown either: what a Unity call that timed out was doing, object and shader names.
const SKIP = /^(Adding|Creating|Making|Moving|Naming) the |_|\w\/\w/;

function args(): CliArgs {
  const a = process.argv.slice(2);
  const out: CliArgs = { force: a.includes('--force'), langs: LANGS };
  const i = a.indexOf('--lang');
  if (i >= 0 && a[i + 1]) out.langs = a[i + 1].split(',');
  return out;
}

// The panel's English strings: every string passed to tr(), which is one by definition, and the
// other literals that read as words.
function extract(): string[] {
  const found = new Set<string>();
  for (const file of FILES) {
    const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
    for (const text of trKeys(src)) found.add(text);
    for (let text of literals(src)) {
      text = text.replace(/^[^\p{L}\p{N}{]+?\s/u, '').trim();
      if (isWords(text)) found.add(text);
    }
  }
  return [...found].sort();
}

// The quoted strings in a tr(...) call's first argument: tr('x'), tr(a ? 'x' : 'y'). The second
// argument is the {words}' values, not keys. Template literals with ${} aren't keys either.
function trKeys(src: string): string[] {
  const out: string[] = [];
  const re = /\btr\(/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    let i = m.index + m[0].length, depth = 1;
    while (i < src.length && depth > 0) {
      if (src[i] === ',' && depth === 1) break; // the end of the first argument
      const c = src[i];
      if (c === "'" || c === '"' || c === '`') {
        let j = i + 1, text = '', plain = true;
        while (j < src.length && src[j] !== c) {
          if (src[j] === '\\') { text += src[j + 1] === 'n' ? '\n' : src[j + 1]; j += 2; continue; }
          if (c === '`' && src[j] === '$' && src[j + 1] === '{') plain = false;
          text += src[j++];
        }
        // Not the arguments of a call inside it.
        if (plain && depth === 1 && text.trim() && /\p{L}/u.test(text)) out.push(text);
        i = j + 1; continue;
      }
      if (c === '(') depth++;
      else if (c === ')') depth--;
      i++;
    }
  }
  return out;
}

// The string literals in a script, and template literals without ${}, skipping comments and
// regular expressions; the strings inside a template's ${} are read too.
function literals(src: string): string[] {
  const out: string[] = [];
  let i = 0;
  let prev = ''; // the last thing that wasn't space, to tell a regex from a division
  const unescape = (raw: string): string => raw.replace(/\\(u\{?[0-9a-fA-F]+\}?|.)/g, (_m: string, c: string) => {
    if (c[0] === 'u') return String.fromCodePoint(parseInt(c.replace(/[u{}]/g, ''), 16));
    return ({ n: '\n', t: '\t', r: '' } as Record<string, string>)[c] ?? c;
  });
  // Reads from i to the closing `}` of a ${ (depth 0 at the end of the file).
  function code(stopAtBrace: boolean): void {
    let depth = 0;
    while (i < src.length) {
      const c = src[i];
      if (c === '/' && src[i + 1] === '/') { i = src.indexOf('\n', i); if (i < 0) i = src.length; continue; }
      if (c === '/' && src[i + 1] === '*') {
        const end = src.indexOf('*/', i + 2);
        if (end < 0) throw new Error(`A /* comment at character ${i} is never closed.`);
        i = end + 2; continue;
      }
      if (c === "'" || c === '"') {
        let j = i + 1;
        while (j < src.length && src[j] !== c && src[j] !== '\n') j += src[j] === '\\' ? 2 : 1;
        out.push(unescape(src.slice(i + 1, j)));
        i = j + 1; prev = 'x'; continue;
      }
      if (c === '`') { i++; template(); prev = 'x'; continue; }
      if (c === '/' && (/[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || prev === '' || /\breturn$/.test(src.slice(Math.max(0, i - 8), i).trim()))) {
        // A regular expression: to its closing / (not one in a [class]).
        let j = i + 1, cls = false;
        while (j < src.length && src[j] !== '\n') {
          if (src[j] === '\\') { j += 2; continue; }
          if (src[j] === '[') cls = true; else if (src[j] === ']') cls = false; else if (src[j] === '/' && !cls) break;
          j++;
        }
        i = j + 1; prev = 'x'; continue;
      }
      if (c === '{') depth++;
      if (c === '}') {
        if (stopAtBrace && depth === 0) { i++; return; }
        depth--;
      }
      if (!/\s/.test(c)) prev = c;
      i++;
    }
  }
  function template(): void {
    let text = '', plain = true;
    while (i < src.length && src[i] !== '`') {
      if (src[i] === '\\') { text += src.slice(i, i + 2); i += 2; continue; }
      if (src[i] === '$' && src[i + 1] === '{') { plain = false; i += 2; code(true); continue; }
      text += src[i++];
    }
    i++;
    if (plain) out.push(unescape(text));
  }
  code(false);
  return out;
}

function isWords(t: string): boolean {
  if (!t || t.length < 2 || KEEP.has(t) || SKIP.test(t)) return false;
  if (!/\p{L}{2}/u.test(t)) return false;
  if (/^\[|^#|^\.|^\/|^@|^fvp|https?:|rgba?\(|\d+px|%$|\.(png|js|json|txt)\b|=>|\(\)|^[\w-]+:[\w-]/.test(t)) return false;
  if (/^[a-z][\w-]*$/.test(t)) return false;            // identifiers, keys, lower-case words (search words)
  if (/^[a-z]+(?:[A-Z][a-z0-9]*)+$/.test(t)) return false; // camelCase
  if (/^[A-Z_]+$/.test(t)) return false;                // CONSTANTS
  if (/^(flex|row|column|center|bold|nowrap|hidden|scroll|normal|absolute|none|auto)/.test(t) && !/\s/.test(t)) return false;
  return /\s/.test(t) || /^\p{Lu}/u.test(t);
}

// {words} out of the way of the translator, and back.
function protect(text: string): ProtectedText {
  const vars: string[] = [];
  const out = text.replace(/\{(\w+)\}/g, (m) => { vars.push(m); return `[${vars.length - 1}]`; });
  return { out, vars };
}
function restore(text: string, vars: string[]): string | null {
  let ok = true;
  const out = vars.reduce((t, v, i) => {
    // Exactly once, in any order: a marker lost or doubled means a broken translation.
    const re = new RegExp(`\\[\\s*${i}\\s*\\]`, 'g');
    if ((t.match(re) || []).length !== 1) { ok = false; return t; }
    return t.replace(re, v);
  }, text);
  return ok ? out : null;
}

// Posts to the server from inside its container, with the container's own Python.
const DOCKER_PY = 'import sys,urllib.request;r=urllib.request.Request("http://127.0.0.1:5000/translate",data=sys.stdin.buffer.read(),headers={"Content-Type":"application/json"});sys.stdout.buffer.write(urllib.request.urlopen(r,timeout=600).read())';

async function translate(texts: string[], target: string): Promise<unknown[]> {
  const body: TranslateRequest = { q: texts, source: 'en', target: LT_CODES[target] || target, format: 'text' };
  if (API_KEY) body.api_key = API_KEY;
  if (process.env.LIBRETRANSLATE_DOCKER) {
    const { execFileSync } = require('child_process') as typeof import('child_process');
    const raw = execFileSync('docker', ['exec', '-i', process.env.LIBRETRANSLATE_DOCKER, 'python3', '-c', DOCKER_PY],
      { input: JSON.stringify(body), maxBuffer: 16 * 1024 * 1024 });
    const parsed = JSON.parse(raw.toString('utf8')) as TranslateResponse;
    const out = parsed.translatedText;
    return Array.isArray(out) ? out : [out];
  }
  const res = await fetch(`${URL_BASE}/translate`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error(`LibreTranslate said ${res.status}: ${await res.text()}`);
  const json = await res.json() as TranslateResponse;
  const out = json.translatedText;
  return Array.isArray(out) ? out : [out];
}

function readExisting(code: string): TranslationDict {
  const file = path.join(OUT_DIR, `${code}.js`);
  if (!fs.existsSync(file)) return {};
  const src = fs.readFileSync(file, 'utf8');
  // The object after FVP_STRINGS["code"] = (the line before it has a {} of its own).
  const start = src.indexOf('{', src.indexOf(`FVP_STRINGS["${code}"]`));
  const json = src.slice(start, src.lastIndexOf('}') + 1);
  try { return JSON.parse(json); } catch (e) { console.warn(`${code}.js isn't readable, starting again:`, (e as { message?: unknown }).message); return {}; }
}

function write(code: string, dict: TranslationDict): void {
  const sorted = Object.fromEntries(Object.keys(dict).sort().map(k => [k, dict[k]]));
  const src = `// The playlist panel in ${code}: English -> translation. Made by scripts/translate-i18n.js with\n`
    + `// LibreTranslate (machine translation); corrections by hand are kept when it runs again.\n`
    + `var FVP_STRINGS = typeof FVP_STRINGS === 'undefined' ? {} : FVP_STRINGS;\n`
    + `FVP_STRINGS[${JSON.stringify(code)}] = ${JSON.stringify(sorted, null, 2)};\n`;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, `${code}.js`), src);
}

async function main(): Promise<void> {
  const { force, langs } = args();
  const strings = extract();
  const fixes = readFixes();
  const toCheck: string[] = [];
  if (process.argv.includes('--list')) return console.log(strings.join('\n'));
  // --check: the doubt checks over every language file as it is, translating nothing.
  if (process.argv.includes('--check')) {
    const fixes = readFixes();
    for (const code of langs) {
      const dict = readExisting(code);
      for (const s of strings) {
        if (!dict[s]) { console.log(`  ${code}: "${s}" has no translation`); continue; }
        if (fixes[code] && fixes[code][s]) continue;
        const why = doubt(s, dict[s]);
        if (why && !why.startsWith('one word')) console.log(`  ${code}: "${s}" -> "${dict[s]}" (${why})`);
      }
    }
    return;
  }
  console.log(`${strings.length} strings in the panel.`);
  for (const code of langs) {
    const old: TranslationDict = force ? {} : readExisting(code);
    const dict: TranslationDict = {};
    for (const s of strings) if (old[s]) dict[s] = old[s];
    const todo = strings.filter(s => !dict[s]);
    console.log(`${code}: ${todo.length} to translate, ${strings.length - todo.length} kept.`);
    for (let i = 0; i < todo.length; i += BATCH) {
      const chunk = todo.slice(i, i + BATCH);
      const prepared = chunk.map(protect);
      const out = await translate(prepared.map(p => p.out), code);
      chunk.forEach((s, k) => {
        const back = out[k] != null ? restore(String(out[k]), prepared[k].vars) : null;
        if (back) {
          dict[s] = back;
          const why = doubt(s, back);
          if (why) toCheck.push(`  ${code}: "${s}" -> "${back}" (${why})`);
        }
        else console.warn(`  ${code}: lost a {word} in "${s}" -> "${out[k]}", left in English`);
      });
      process.stdout.write(`  ${Math.min(i + BATCH, todo.length)}/${todo.length}\r`);
    }
    // Corrections by hand win, for strings the panel still has.
    const own = fixes[code] || {};
    for (const s of strings) if (typeof own[s] === 'string' && own[s]) dict[s] = own[s];
    for (const s of Object.keys(own)) if (!strings.includes(s)) console.warn(`  ${code}: the fix for "${s}" isn't a panel string any more`);
    write(code, dict);
    console.log(`\n${code}: wrote public/i18n/${code}.js (${Object.keys(dict).length} strings).`);
  }
  // Only the ones still machine-made: a doubtful string with a fix is already corrected.
  const open = toCheck.filter(line => {
    const m = /^ {2}(\w+): "([\s\S]*)" -> /.exec(line);
    return !(m && fixes[m[1]] && fixes[m[1]][m[2]]);
  });
  if (open.length) {
    console.log(`\nCheck these new machine translations; put a correction for any that are wrong in scripts/i18n-fixes.json:`);
    console.log(open.join('\n'));
  }
}

main().catch((e: unknown) => { console.error((e as { message?: unknown }).message || e); process.exit(1); });
