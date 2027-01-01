// Player log display, shared log details, build-mark mismatch checks, and QR code rendering.

import { currentPlaybackTime } from './actions';
import { LOG_SHOWN, QR_MARGIN, QR_MODULE_PX, SETUP_GUIDE_QR } from './constants';
import { div } from './elements';
import type { CoreInstance, PanelElement, PlayerStateData, YouTubeTracksInfo } from './external';
import { timeCode } from './math';
import type { PanelState, QrBoxes } from './types';
import { updateOffered } from './update';

/** The playing YouTube video's tracks (core.youtubeTracks), or null; null too beside a core.js from before it had them (see mixedFiles). */
export function youtubeTracks(panel: PanelState): YouTubeTracksInfo | null {
  return typeof panel.core.youtubeTracks === 'function' ? panel.core.youtubeTracks() : null;
}

/**
 * The player's files on this page from another build than the page's (base-player.js's), such
 * as a core.js a browser kept from an older build, by name. Worked out here too, not only in
 * core.js, so it's found beside a core.js from before files said their build.
 */
export function mixedFiles(): string[] {
  const f = window.FireVPlayer || {};
  const builds = f.builds || {};
  const real = (b: string | undefined): b is string => typeof b === 'string' && b !== '' && b.indexOf('__FVP') === -1;
  const mine = builds['playlist-panel'];
  const want = real(f.build) ? f.build : real(mine) ? mine : '';
  if (!want) return [];
  const names = new Set((f.staleFiles || []).map(x => x.name));
  Object.keys(builds).forEach(n => {
    if (real(builds[n]) && builds[n] !== want) names.add(n);
  });
  if (builds.core !== want) names.add('core');
  if (mine !== want) names.add('playlist-panel');
  return [...names];
}

/** Puts the warning about files from another build on the panel's status line, where it stays. */
export function warnMixedFiles(panel: PanelState): void {
  const names = mixedFiles();
  if (!names.length || updateOffered(panel)) return;
  const text = `Parts of the player on this device are out of date (${names.map(n => `${n}.js`).join(', ')}), so some things may not work. Rejoining, or restarting the app, should fix it.`;
  console.error(`[PlaylistPanel] ${text}`);
  panel.setStatus(text, 0);
}

// ---- The player's log, in Info (see core.js FireLog).

/** Shows the log's last LOG_SHOWN lines, if Info is up. */
export function showLog(panel: PanelState): void {
  if (panel.logTimer) clearTimeout(panel.logTimer);
  panel.logTimer = null;
  if (!panel.logLabel || panel.view !== 'info' || typeof FireLog === 'undefined') return;
  // Newest first: the box opens at its top, and the SDK can't scroll it to the bottom.
  const lines = FireLog.lines(LOG_SHOWN).slice().reverse();
  panel.setText(panel.logLabel, lines.length ? lines.join('\n') : panel.tr('Nothing yet.'), true);
}

/** A new line came: shown within a second, while Info is up (lines can come many at once). */
export function showLogSoon(panel: PanelState): void {
  if (panel.logTimer || !panel.logLabel || panel.view !== 'info' || !panel.visible) return;
  panel.logTimer = setTimeout(() => showLog(panel), 1000);
}

/**
 * More for a shared log (see shareLog), so whoever reads it can tell who sent it and what the
 * player was doing: the viewer and the host, the clock (the log's times are this device's), the
 * room, what's playing and where, the lookup pages, and the settings the world set. Logs go
 * only to whoever the viewer sends the address to. Each line is its own try: one that breaks
 * leaves the rest.
 */
export function logDetails(panel: PanelState): string[] {
  const core = (panel.core || {}) as Partial<CoreInstance>;
  let p: PlayerStateData = {};
  try {
    p = core.player || {};
  } catch (e) {}
  const who = (u: { name?: string; id?: string } | null | undefined): string =>
    u ? `${u.name || '?'} (id ${u.id || '?'})` : '?';
  const out: string[] = [];
  const add = (f: () => string): void => {
    try {
      const line = f();
      if (line) out.push(line);
    } catch (e) {}
  };
  const me = window.user;
  const host = !!(p.host && me && p.host.id === me.id);
  add(() => `Viewer: ${who(me)}${host ? ', the host' : ''}`);
  add(() => (p.host && !host ? `Host: ${who(p.host)}` : ''));
  add(() => {
    const d = new Date();
    const off = -d.getTimezoneOffset();
    const zone = `UTC${off < 0 ? '-' : '+'}${String(Math.floor(Math.abs(off) / 60)).padStart(2, '0')}:${String(Math.abs(off) % 60).padStart(2, '0')}`;
    let name = '';
    try {
      name = Intl.DateTimeFormat().resolvedOptions().timeZone || '';
    } catch (e) {}
    return `Shared: ${d.toISOString()} (the log's times are ${zone}${name ? `, ${name}` : ''})`;
  });
  add(() => `Language: ${navigator.language || '?'}`);
  add(() => {
    const params = core.params!;
    return `Room: ${params.instance || '?'}${params['legacy-instance'] ? ` (legacy ${params['legacy-instance']})` : ''}${p.locked ? ', locked' : ''}`;
  });
  add(() => {
    const list = p.playlist || [];
    const track = typeof p.currentTrack === 'number' ? list[p.currentTrack] : undefined;
    if (!track) return `Playing: nothing (${list.length} in the playlist)`;
    return `Playing: ${typeof p.currentTrack === 'number' ? p.currentTrack + 1 : '?'} of ${list.length}, ${track.link || '?'}${track.title ? ` "${track.title}"` : ''}, ${p.paused ? 'paused' : 'playing'} at ${timeCode(currentPlaybackTime(panel))}${track.user ? `, added by ${who(track.user)}` : ''}`;
  });
  add(() => `Screen: ${core.nativeScreen ? "the world's video player" : 'the browser'}${core.youtubeNativeOff ? "; YouTube on the world's player is off for this visit" : ''}`);
  add(() => {
    const params = core.params!;
    const r = core.ytResolver;
    const state = !r ? 'not made yet' : r.isReady ? 'ready' : r.failed ? `failed (${r.failed})` : 'starting';
    return `YouTube lookup page: ${state}; youtube-native ${params['youtube-native'] || '?'}, youtube-po-token ${params['youtube-po-token'] == null ? 'unset (on)' : params['youtube-po-token']}`;
  });
  add(() => {
    const r = core.tubiLookup;
    return r ? `Tubi lookup page: ${r.isReady ? 'ready' : r.failed ? `failed (${r.failed})` : 'starting'}` : '';
  });
  add(() => {
    // The settings the world put on the player's script (its own address left out), not the defaults.
    const el = core.currentScript;
    if (!el || !el.attributes) return '';
    const set = Array.from(el.attributes)
      .filter(a => a.name !== 'src' && !/token|secret|password|key$/i.test(a.name))
      .map(a => `${a.name}="${String(a.value).slice(0, 120)}"`);
    return set.length ? `Settings: ${set.join(' ')}` : '';
  });
  return out;
}

/** Shares the log (FireLog.share), and shows its address, to read out or open. */
export async function shareLog(panel: PanelState): Promise<void> {
  if (panel.sharingLog || typeof FireLog === 'undefined') return;
  panel.sharingLog = true;
  // An earlier share's address goes, so a failed one doesn't leave Open on the old log.
  panel.logUrl = '';
  panel.display(panel.logOpenBtn, false);
  panel.setText(panel.logLinkLabel, panel.tr('Sharing...'));
  const core = panel.core;
  let vr = '?';
  try {
    vr = typeof core.isVR === 'function' ? ((await core.isVR()) ? 'yes' : 'no') : '?';
  } catch (e) {}
  const about: string[] = [
    'Fire-V-Player log',
    `Version: ${core.serverVersion || '?'}`,
    // Files from another build (see mixedFiles), with the build each says it's from.
    ...mixedFiles().map(
      n =>
        `Out-of-date file: ${n}.js (${((window.FireVPlayer || {}).builds || {})[n] || 'from before files said their build'}; this page is ${(window.FireVPlayer || {}).build || '?'})`
    ),
    `Mode: ${core.isKaraoke ? 'karaoke' : 'playlist'}, in VR: ${vr}, screen ${typeof core.screenResolution === 'function' ? core.screenResolution() : '?'} wide`,
    `Space: ${String(location.origin || '')}`,
    `Browser: ${navigator.userAgent}`,
    ...(() => {
      try {
        return logDetails(panel);
      } catch (e) {
        const msg = e instanceof Error ? e.message : String(e);
        return [`(The details couldn't be read: ${msg})`];
      }
    })()
  ];
  try {
    const r = await FireLog.share(`${core.getProtocol()}://${core.hostUrl}`, about);
    if (panel.destroyed) return;
    if (r.ok && r.url) {
      panel.logUrl = r.url;
      panel.setText(panel.logLinkLabel, r.url.replace(/^https?:\/\//, ''), true);
      panel.display(panel.logOpenBtn, true);
      console.log(`[PlaylistPanel] The log was shared as ${r.code}.`);
    } else {
      panel.setText(panel.logLinkLabel, panel.tr("Couldn't share the log: {reason}", { reason: r.reason }));
    }
  } finally {
    panel.sharingLog = false;
  }
}

// Draws the setup guide's QR code the first time Info opens.
export async function showQr(panel: PanelState): Promise<void> {
  if (!panel.qrEl || panel.qrBuilt) return;
  panel.qrBuilt = true;
  await drawQr(panel, panel.qrEl, SETUP_GUIDE_QR, []);
}

// Draws a QR code (rows of '0'/'1') into a white square: one dark box per run of dark squares
// in a row. Boxes from an earlier code are moved and reused, and the spare ones hidden. Draws
// into the same boxes take turns, and one a newer draw has replaced stops, so two codes never mix.
export function drawQr(panel: PanelState, el: PanelElement, rows: readonly string[], boxes: QrBoxes): Promise<void> {
  const run = (boxes.run = (boxes.run || 0) + 1);
  const draw = (): Promise<void> => drawQrNow(panel, el, rows, boxes, run);
  boxes.queue = (boxes.queue || Promise.resolve()).then(draw, draw);
  return boxes.queue;
}

export async function drawQrNow(
  panel: PanelState,
  el: PanelElement,
  rows: readonly string[],
  boxes: QrBoxes,
  run: number
): Promise<void> {
  if (panel.destroyed || boxes.run !== run) return;
  const px = QR_MODULE_PX;
  const edge = QR_MARGIN * px;
  const side = `${(rows.length + 2 * QR_MARGIN) * px}px`;
  el.SetStyles({ width: side, height: side });
  let used = 0;
  for (let y = 0; y < rows.length; y++) {
    const line = rows[y];
    for (let x = 0; x < line.length; x++) {
      if (line[x] !== '1') continue;
      let end = x;
      while (end + 1 < line.length && line[end + 1] === '1') end++;
      if (panel.destroyed) return;
      const styles = {
        display: 'flex',
        position: 'absolute',
        left: `${edge + x * px}px`,
        top: `${edge + y * px}px`,
        width: `${(end - x + 1) * px}px`,
        height: `${px}px`,
        backgroundColor: '#000000'
      };
      if (used < boxes.length) boxes[used].SetStyles(styles);
      else boxes.push(await div(panel, el, styles));
      used++;
      if (boxes.run !== run) return;
      x = end;
    }
  }
  for (let k = used; k < boxes.length; k++) boxes[k].SetStyles({ display: 'none' });
}
