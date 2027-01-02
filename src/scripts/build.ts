#!/usr/bin/env node
'use strict';

import fs = require('node:fs');
import path = require('node:path');
import vm = require('node:vm');
import esbuild = require('esbuild');

interface BrowserTarget {
  name: string;
  sourceDir: string;
  entry: string;
  outFile: string;
  globalName?: string;
  footer?: string;
  prelude?: string;
  unwrapGlobal?: string;
  unwrapGlobals?: string[];
  umdGlobal?: string;
  noBuildMark?: boolean;
  esTarget?: string[];
  iifeGuard?: string;
}

interface NodeTarget {
  name: string;
  entry: string;
  outFile: string;
}

interface BuildOptions {
  write?: boolean;
}

interface PendingWrite {
  outFile: string;
  output: string;
  mkdir?: boolean;
}

const ROOT = path.resolve(__dirname, '..');

// Each entry builds one plain classic browser script under public/ from its TypeScript sources.
const TARGETS: BrowserTarget[] = [
  {
    name: 'playlist-panel',
    sourceDir: 'src/playlist-panel/',
    entry: 'src/playlist-panel/index.ts',
    outFile: 'public/playlist-panel.js',
    globalName: '__fvpPlaylistPanel',
    footer: [
      'var ACCENTS = __fvpPlaylistPanel.ACCENTS;',
      'var FirePlaylistPanel = __fvpPlaylistPanel.FirePlaylistPanel;',
      "if (typeof window !== 'undefined') window.FirePlaylistPanel = FirePlaylistPanel;"
    ].join('\n')
  },
  {
    name: 'core',
    sourceDir: 'src/core/',
    entry: 'src/core/index.ts',
    outFile: 'public/core.js',
    globalName: '__fvpCore',
    footer: [
      'var LAYER_UI = __fvpCore.LAYER_UI;',
      'var SCREEN_PIXELS_PER_M = __fvpCore.SCREEN_PIXELS_PER_M;',
      'var SCREEN_WIDTH_M = __fvpCore.SCREEN_WIDTH_M;',
      'var FireLog = __fvpCore.fireLog;',
      'var Core = __fvpCore.Core;',
      'window.videoPlayerCore = new Core();',
      'window.cleanupVideoPlayer = () => {',
      '  if (window.videoPlayerCore) {',
      '    window.videoPlayerCore.destroy();',
      '  }',
      '};'
    ].join('\n')
  },
  {
    name: 'player',
    sourceDir: 'src/player/',
    entry: 'src/player/index.ts',
    outFile: 'public/player.js',
    globalName: '__fvpPlayer',
    footer: [
      '__fvpPlayer.bootstrapPlayer(function (Player) {',
      '  window.playerInstance = new Player();',
      '});'
    ].join('\n')
  },
  {
    name: 'native-video',
    sourceDir: 'src/native-video/',
    entry: 'src/native-video/index.ts',
    outFile: 'public/native-video.js',
    globalName: '__fvpNativeVideo',
    unwrapGlobal: 'FireNativeScreen'
  },
  {
    name: 'media-players',
    sourceDir: 'src/media-players/',
    entry: 'src/media-players/index.ts',
    outFile: 'public/media-players.js',
    noBuildMark: true
  },
  {
    name: 'yt-resolve',
    sourceDir: 'src/youtube/',
    entry: 'src/youtube/yt-resolve.ts',
    outFile: 'public/yt-resolve.js',
    noBuildMark: true,
    esTarget: ['es5'],
    iifeGuard: 'if (window.__fvpYtResolve) return;'
  },
  {
    name: 'yt-potoken',
    sourceDir: 'src/youtube/',
    entry: 'src/youtube/yt-potoken.ts',
    outFile: 'public/yt-potoken.js',
    noBuildMark: true,
    esTarget: ['es5'],
    globalName: '__fvpPoTokens',
    umdGlobal: 'FvpPoTokens'
  },
  {
    name: 'youtube-native',
    sourceDir: 'src/youtube/',
    entry: 'src/youtube/youtube-native.ts',
    outFile: 'public/youtube-native.js',
    globalName: '__fvpYouTubeNative',
    unwrapGlobal: 'FireYouTubeResolver'
  },
  {
    name: 'tubi-resolve',
    sourceDir: 'src/tubi/',
    entry: 'src/tubi/tubi-resolve.ts',
    outFile: 'public/tubi-resolve.js',
    noBuildMark: true,
    esTarget: ['es5'],
    iifeGuard: 'if (window.__fvpTubiResolve) return;'
  },
  {
    name: 'tubi-native',
    sourceDir: 'src/tubi/',
    entry: 'src/tubi/tubi-native.ts',
    outFile: 'public/tubi-native.js',
    globalName: '__fvpTubiNative',
    unwrapGlobal: 'FireTubiResolver',
    footer: "if (typeof window !== 'undefined') window.FireTubiResolver = FireTubiResolver;"
  },
  {
    name: 'media-sources',
    sourceDir: 'src/media-sources/',
    entry: 'src/media-sources/index.ts',
    outFile: 'public/media-sources.js',
    globalName: '__fvpMediaSources',
    unwrapGlobal: 'MediaSources',
    footer: [
      "if ((typeof process !== 'undefined') && process.release && process.release.name.search(/node|io.js/) !== -1) {",
      '  module.exports = MediaSources;',
      '}'
    ].join('\n')
  },
  {
    name: 'commands',
    sourceDir: 'src/commands/',
    entry: 'src/commands/index.ts',
    outFile: 'public/commands.js',
    esTarget: ['es5'],
    globalName: '__fvpCommands',
    unwrapGlobal: 'Commands',
    footer: [
      "if ((typeof process !== 'undefined') &&",
      '(process.release.name.search(/node|io.js/) !== -1)) {',
      '  module.exports = Commands;',
      '}'
    ].join('\n')
  },
  {
    name: 'site-browser',
    sourceDir: 'src/site-browser/',
    entry: 'src/site-browser/index.ts',
    outFile: 'public/site-browser.js',
    globalName: '__fvpSiteBrowser',
    unwrapGlobal: 'FireSiteBrowser',
    footer: 'window.FireSiteBrowser = FireSiteBrowser;'
  },
  {
    name: 'playlist-player',
    sourceDir: 'src/bootstrap/',
    entry: 'src/bootstrap/playlist-player.ts',
    outFile: 'public/playlist-player.js'
  },
  {
    name: 'snippet',
    sourceDir: 'src/bootstrap/',
    entry: 'src/bootstrap/snippet.ts',
    outFile: 'public/snippet.js',
    noBuildMark: true
  },
  {
    name: 'screen-3d',
    sourceDir: 'src/screen-3d/',
    entry: 'src/screen-3d/index.ts',
    outFile: 'public/screen-3d.js',
    noBuildMark: true
  },
  {
    name: 'base-player',
    sourceDir: 'src/bootstrap/',
    entry: 'src/bootstrap/base-player.ts',
    outFile: 'public/base-player.js',
    globalName: '__fvpBasePlayer',
    unwrapGlobal: 'BasePlayer'
  },
  {
    name: 'qr',
    sourceDir: 'src/qr/',
    entry: 'src/qr/index.ts',
    outFile: 'public/qr.js',
    globalName: '__fvpQR',
    unwrapGlobal: 'FireQR',
    footer: "if (typeof module !== 'undefined' && module.exports) module.exports = FireQR;"
  },
  {
    name: 'i18n',
    sourceDir: 'src/i18n/',
    entry: 'src/i18n/index.ts',
    outFile: 'public/i18n.js',
    globalName: '__fvpI18n',
    prelude: "var FVP_STRINGS = typeof FVP_STRINGS === 'undefined' ? {} : FVP_STRINGS;",
    unwrapGlobals: ['FVP_LANGUAGES', 'FvpI18n']
  },
  {
    name: 'fit-screen',
    sourceDir: 'src/helpers/',
    entry: 'src/helpers/fit-screen.ts',
    outFile: 'public/fit-screen.js',
    noBuildMark: true
  },
  {
    name: 'say-names',
    sourceDir: 'src/helpers/',
    entry: 'src/helpers/say-names.ts',
    outFile: 'public/say-names.js'
  },
  {
    name: 'playlist',
    sourceDir: 'src/bootstrap/',
    entry: 'src/bootstrap/playlist.ts',
    outFile: 'public/playlist.js',
    noBuildMark: true
  },
  {
    name: 'karaoke',
    sourceDir: 'src/bootstrap/',
    entry: 'src/bootstrap/karaoke.ts',
    outFile: 'public/karaoke.js',
    noBuildMark: true
  }
];

function bannerFor(target: BrowserTarget): string {
  if (target.noBuildMark) {
    return `// Generated from ${target.sourceDir} by \`npm run build\`. Do not edit directly.`;
  }
  return [
    `// Generated from ${target.sourceDir} by \`npm run build\`. Do not edit directly.`,
    '// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).',
    `if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['${target.name}'] = '__FVP_BUILD__';`
  ].join('\n');
}

async function buildTarget(target: BrowserTarget, opts?: BuildOptions): Promise<string> {
  const write = !!(opts && opts.write);
  const buildOpts: esbuild.BuildOptions & { write: false } = {
    entryPoints: [path.join(ROOT, target.entry)],
    bundle: true,
    format: 'iife',
    target: target.esTarget || ['es2017'],
    charset: 'utf8',
    minify: false,
    keepNames: false,
    absWorkingDir: ROOT,
    write: false
  };
  if (target.globalName) buildOpts.globalName = target.globalName;
  const result = await esbuild.build(buildOpts);
  let body = result.outputFiles[0].text
    .replace(/\r\n/g, '\n')
    // esbuild prepends a top-level "use strict"; which is inert after the build-mark statement
    // and would otherwise be picked up as a two-word string literal by scripts/translate-i18n.js.
    .replace(/^"use strict";\n/, '')
    .trimEnd();
  if (target.iifeGuard) {
    const prefix = '(function() {\n';
    if (!body.startsWith(prefix)) {
      throw new Error(`Unexpected ES5 IIFE wrapper while building ${target.name}`);
    }
    body = `${prefix}  ${target.iifeGuard}\n${body.slice(prefix.length)}`;
  }
  let output: string;
  if (target.umdGlobal) {
    const prefix = `var ${target.globalName} = `;
    if (!body.startsWith(prefix) || !body.endsWith(')();')) {
      throw new Error(`Unexpected IIFE wrapper while building ${target.name}`);
    }
    const iife = `${body.slice(prefix.length, -4)})().${target.umdGlobal}`;
    const umd = [
      '(function(root, factory) {',
      '  if (typeof module === "object" && module.exports) module.exports = factory();',
      `  else root.${target.umdGlobal} = factory();`,
      '})(typeof self !== "undefined" ? self : this, function() {',
      `  return ${iife};`,
      '});'
    ].join('\n');
    output = `${bannerFor(target)}\n\n${umd}\n`;
  } else if (target.unwrapGlobals) {
    const prefix = `var ${target.globalName} = `;
    if (!body.startsWith(prefix) || !body.endsWith(')();')) {
      throw new Error(`Unexpected IIFE wrapper while building ${target.name}`);
    }
    const unwrapped = `var { ${target.unwrapGlobals.join(', ')} } = ${body.slice(prefix.length, -4)})();`;
    const parts = [bannerFor(target), ''];
    if (target.prelude) parts.push(target.prelude);
    parts.push(unwrapped);
    if (target.footer) parts.push(target.footer);
    output = `${parts.join('\n')}\n`;
  } else if (target.unwrapGlobal) {
    const prefix = `var ${target.globalName} = `;
    if (!body.startsWith(prefix) || !body.endsWith(')();')) {
      throw new Error(`Unexpected IIFE wrapper while building ${target.name}`);
    }
    const unwrapped = `var ${target.unwrapGlobal} = ${body.slice(prefix.length, -4)})().${target.unwrapGlobal};`;
    output = target.footer
      ? `${bannerFor(target)}\n\n${unwrapped}\n${target.footer}\n`
      : `${bannerFor(target)}\n\n${unwrapped}\n`;
  } else if (target.footer) {
    output = `${bannerFor(target)}\n\n${body}\n${target.footer}\n`;
  } else {
    output = `${bannerFor(target)}\n\n${body}\n`;
  }
  if (write) {
    fs.writeFileSync(path.join(ROOT, target.outFile), output, 'utf8');
  }
  return output;
}

// Each entry compiles one TypeScript server source under src/server/ to a standalone CommonJS
// file at the matching path under server/. A large one is split into parts, in a folder of its own
// name beside it (src/server/radio.ts and src/server/radio/), that go into that same one file.
const SERVER_TARGETS: NodeTarget[] = [
  serverTarget('cache'),
  serverTarget('room-log'),
  serverTarget('version'),
  serverTarget('hash-password'),
  serverTarget('build-stamp'),
  serverTarget('traffic'),
  serverTarget('config/config'),
  serverTarget('db'),
  serverTarget('models/blockedUser'),
  serverTarget('models/lyricsFix'),
  serverTarget('models/playerState'),
  serverTarget('models/sharedLog'),
  serverTarget('models/index'),
  serverTarget('paste'),
  serverTarget('logs'),
  serverTarget('blacklist'),
  serverTarget('youtube/constants'),
  serverTarget('youtube/util'),
  serverTarget('youtube/youtubeiService'),
  serverTarget('youtube/scraper'),
  serverTarget('youtube/search'),
  serverTarget('youtube/hls'),
  serverTarget('bilibili'),
  serverTarget('loc'),
  serverTarget('eso'),
  serverTarget('archive'),
  serverTarget('beatsaver'),
  serverTarget('music'),
  serverTarget('peertube'),
  serverTarget('owncast'),
  serverTarget('streamable'),
  serverTarget('lyrics'),
  serverTarget('lyrics-memory'),
  serverTarget('streaming'),
  serverTarget('radio'),
  serverTarget('media'),
  serverTarget('lists'),
  serverTarget('handlers/hostHandler'),
  serverTarget('handlers/karaokeHandler'),
  serverTarget('handlers/playlistHandler'),
  serverTarget('app')
];

function serverTarget(rel: string): NodeTarget {
  return {
    name: rel,
    entry: `src/server/${rel}.ts`,
    outFile: `server/${rel}.js`
  };
}

// Each entry compiles one TypeScript script source under src/scripts/ to a standalone CommonJS
// file at the matching path under scripts/ (no bundling). `build` stays last so a failing build
// never overwrites scripts/build.js.
const SCRIPT_TARGETS: NodeTarget[] = [
  scriptTarget('translate-i18n'),
  scriptTarget('build')
];

function scriptTarget(rel: string): NodeTarget {
  return {
    name: rel,
    entry: `src/scripts/${rel}.ts`,
    outFile: `scripts/${rel}.js`
  };
}

function serverBannerFor(target: NodeTarget): string {
  return `// Generated from ${target.entry} by \`npm run build\`. Do not edit directly.`;
}

// The folder with a server file's parts: src/server/radio/ for src/server/radio.ts.
function partsDirOf(target: NodeTarget): string {
  return path.join(ROOT, target.entry.replace(/\.ts$/, ''));
}

function hasParts(target: NodeTarget): boolean {
  return fs.existsSync(partsDirOf(target));
}

async function compileServerFile(target: NodeTarget): Promise<string> {
  const source = fs.readFileSync(path.join(ROOT, target.entry), 'utf8');
  const result = await esbuild.transform(source, {
    loader: 'ts',
    target: 'node22',
    charset: 'utf8',
    minify: false,
    keepNames: false,
    sourcefile: target.entry,
    tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } }
  });
  return result.code;
}

// A server file with parts is put together with them into its one file under server/. Everything
// else it uses stays a require() of its own, by its path from that one file.
async function bundleServerParts(target: NodeTarget): Promise<string> {
  const entryDir = path.dirname(path.join(ROOT, target.entry));
  const partsDir = partsDirOf(target) + path.sep;
  const result = await esbuild.build({
    entryPoints: [path.join(ROOT, target.entry)],
    bundle: true,
    format: 'cjs',
    platform: 'node',
    target: 'node22',
    charset: 'utf8',
    minify: false,
    keepNames: false,
    absWorkingDir: ROOT,
    write: false,
    tsconfigRaw: { compilerOptions: { useDefineForClassFields: false } },
    plugins: [{
      name: 'server-parts',
      setup(build) {
        build.onResolve({ filter: /.*/ }, args => {
          if (args.kind === 'entry-point') return null;
          if (!args.path.startsWith('.')) return { path: args.path, external: true };
          const full = path.resolve(args.resolveDir, args.path);
          if (args.kind === 'import-statement' && full.startsWith(partsDir)) return null;
          const rel = path.relative(entryDir, full).replace(/\\/g, '/');
          return { path: rel.startsWith('.') ? rel : `./${rel}`, external: true };
        });
      }
    }]
  });
  return result.outputFiles[0].text;
}

async function buildServerTarget(target: NodeTarget, opts?: BuildOptions): Promise<string> {
  const write = !!(opts && opts.write);
  const code = hasParts(target) ? await bundleServerParts(target) : await compileServerFile(target);
  const rawBody = code.replace(/\r\n/g, '\n').trimEnd();
  const shebangMatch = rawBody.match(/^(#![^\n]*)(?:\n|$)/);
  const shebang = shebangMatch ? `${shebangMatch[1]}\n` : '';
  const body = shebangMatch ? rawBody.slice(shebangMatch[0].length) : rawBody;
  const output = `${shebang}${serverBannerFor(target)}\n\n${body}\n`;
  // Verify the compiled output parses as valid Node CommonJS (no top-level ESM import/export).
  const checkable = shebang ? output.slice(shebang.length) : output;
  new vm.Script(`(function(exports, require, module, __filename, __dirname) {\n${checkable}\n})`, {
    filename: target.outFile
  });
  if (write) {
    const outPath = path.join(ROOT, target.outFile);
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, output, 'utf8');
  }
  return output;
}

async function buildAllServer(opts?: BuildOptions): Promise<Record<string, string>> {
  const write = !!(opts && opts.write);
  const outputs: Record<string, string> = {};
  const pendingWrites: PendingWrite[] = [];
  for (const target of SERVER_TARGETS) {
    const output = await buildServerTarget(target, { write: false });
    outputs[target.name] = output;
    pendingWrites.push({ outFile: target.outFile, output });
  }
  if (write) {
    for (const item of pendingWrites) {
      const outPath = path.join(ROOT, item.outFile);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, item.output, 'utf8');
    }
  }
  return outputs;
}

async function buildAllScripts(opts?: BuildOptions): Promise<Record<string, string>> {
  const write = !!(opts && opts.write);
  const outputs: Record<string, string> = {};
  const pendingWrites: PendingWrite[] = [];
  for (const target of SCRIPT_TARGETS) {
    const output = await buildServerTarget(target, { write: false });
    outputs[target.name] = output;
    pendingWrites.push({ outFile: target.outFile, output });
  }
  if (write) {
    for (const item of pendingWrites) {
      const outPath = path.join(ROOT, item.outFile);
      fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, item.output, 'utf8');
    }
  }
  return outputs;
}

async function buildAll(opts?: BuildOptions): Promise<Record<string, string>> {
  const write = !!(opts && opts.write);
  const outputs: Record<string, string> = {};
  const pendingWrites: PendingWrite[] = [];
  for (const target of TARGETS) {
    const output = await buildTarget(target, { write: false });
    outputs[target.name] = output;
    pendingWrites.push({ outFile: target.outFile, output });
  }
  for (const target of SERVER_TARGETS) {
    const output = await buildServerTarget(target, { write: false });
    outputs[`server/${target.name}`] = output;
    pendingWrites.push({ outFile: target.outFile, output, mkdir: true });
  }
  for (const target of SCRIPT_TARGETS) {
    const output = await buildServerTarget(target, { write: false });
    outputs[`scripts/${target.name}`] = output;
    pendingWrites.push({ outFile: target.outFile, output, mkdir: true });
  }
  if (write) {
    for (const item of pendingWrites) {
      const outPath = path.join(ROOT, item.outFile);
      if (item.mkdir) fs.mkdirSync(path.dirname(outPath), { recursive: true });
      fs.writeFileSync(outPath, item.output, 'utf8');
    }
  }
  return outputs;
}

export = {
  TARGETS,
  SERVER_TARGETS,
  serverTarget,
  buildTarget,
  buildServerTarget,
  buildAll,
  buildAllServer,
  SCRIPT_TARGETS,
  scriptTarget,
  buildAllScripts
};

if (require.main === module) {
  buildAll({ write: true }).catch(err => {
    console.error(err);
    process.exit(1);
  });
}
