#!/usr/bin/env node
'use strict';

const fs = require('node:fs');
const path = require('node:path');
const esbuild = require('esbuild');

const ROOT = path.resolve(__dirname, '..');

// Each entry builds one plain classic browser script under public/ from its TypeScript sources.
const TARGETS = [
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
  }
];

function bannerFor(target) {
  return [
    `// Generated from ${target.sourceDir} by \`npm run build\`. Do not edit directly.`,
    '// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).',
    `if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['${target.name}'] = '__FVP_BUILD__';`
  ].join('\n');
}

async function buildTarget(target, opts) {
  const write = !!(opts && opts.write);
  const result = await esbuild.build({
    entryPoints: [path.join(ROOT, target.entry)],
    bundle: true,
    format: 'iife',
    globalName: target.globalName,
    target: ['es2017'],
    charset: 'utf8',
    minify: false,
    keepNames: false,
    absWorkingDir: ROOT,
    write: false
  });
  const body = result.outputFiles[0].text
    .replace(/\r\n/g, '\n')
    // esbuild prepends a top-level "use strict"; which is inert after the build-mark statement
    // and would otherwise be picked up as a two-word string literal by scripts/translate-i18n.js.
    .replace(/^"use strict";\n/, '')
    .trimEnd();
  const output = `${bannerFor(target)}\n\n${body}\n${target.footer}\n`;
  if (write) {
    fs.writeFileSync(path.join(ROOT, target.outFile), output, 'utf8');
  }
  return output;
}

async function buildAll(opts) {
  const outputs = {};
  for (const target of TARGETS) {
    outputs[target.name] = await buildTarget(target, opts);
  }
  return outputs;
}

module.exports = { TARGETS, buildTarget, buildAll };

if (require.main === module) {
  buildAll({ write: true }).catch(err => {
    console.error(err);
    process.exit(1);
  });
}
