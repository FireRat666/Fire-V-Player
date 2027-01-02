// Shared Twitch embed singleton and helpers for parent hosts, visibility diagnostics,
// unscaled host container selection, and VOD time formatting.

import type { TwitchEmbedState } from './types';

/**
 * The one Twitch embed for the life of the page. Twitch.Player's constructor adds a window
 * 'message' listener that its destroy() never removes, so every `new Twitch.Player` would leak
 * one. It's built once, kept in the page (hidden while something else plays) and re-pointed with
 * setChannel/setVideo, or by reloading its iframe. `owner` is the TwitchSource using it now and
 * `key` its channel or video; `loaded` is what the embed was last pointed at, which differs from
 * `key` until a re-point waiting for the embed to be ready has happened.
 */
export const twitchEmbed: TwitchEmbedState = {
  player: null,
  div: null,
  ready: false,
  owner: null,
  key: '',
  loaded: ''
};

/**
 * The hosts Twitch must be told about in its `parent` option: the player page's own, plus every
 * page it's framed inside (the 2D fallback outside a world puts it in an iframe on another page).
 * Twitch refuses to play if any ancestor frame's host is missing.
 */
export function twitchParents(): string[] {
  const hosts = [location.hostname];
  const add = (url: string) => {
    try {
      const h = new URL(url).hostname;
      if (h && !hosts.includes(h)) hosts.push(h);
    } catch (e) {}
  };
  if (location.ancestorOrigins) Array.from(location.ancestorOrigins).forEach(add);
  else if (window.top !== window && document.referrer) add(document.referrer);
  return hosts;
}

/**
 * What Twitch's autoplay check can see, for the log when a stream won't start: Twitch refuses to
 * autoplay an embed it doesn't think is visible ("style visibility").
 */
export function twitchVisibility(): string {
  const frame = twitchEmbed.div && twitchEmbed.div.querySelector('iframe');
  const parts = [
    `page ${document.visibilityState}`,
    `focus ${document.hasFocus()}`,
    `dpr ${window.devicePixelRatio}`
  ];
  const stage = document.getElementById('stage');
  if (stage) parts.push(`stage transform ${getComputedStyle(stage).transform}`);
  if (frame) {
    const r = frame.getBoundingClientRect();
    parts.push(`embed ${Math.round(r.width)}x${Math.round(r.height)} at ${Math.round(r.left)},${Math.round(r.top)}`);
    for (let el: Element | null = frame; el && el !== document.documentElement; el = el.parentElement) {
      const s = getComputedStyle(el);
      if (s.display === 'none' || s.visibility !== 'visible' || Number(s.opacity) < 1 || s.transform !== 'none') {
        parts.push(
          `hidden by ${el.id || el.tagName} (display ${s.display}, visibility ${s.visibility}, opacity ${s.opacity}, transform ${s.transform})`
        );
      }
    }
    // Anything drawn over the embed, however small or see-through, makes Twitch count it as not
    // visible, so the corners and the middle are checked.
    const covers = new Set<string>();
    [
      [r.left + 1, r.top + 1],
      [r.right - 2, r.top + 1],
      [r.left + 1, r.bottom - 2],
      [r.right - 2, r.bottom - 2],
      [r.left + r.width / 2, r.top + r.height / 2]
    ].forEach(([x, y]) => {
      const top = document.elementFromPoint(x, y);
      if (top && top !== frame) covers.add(top.id || top.tagName.toLowerCase());
    });
    if (covers.size) parts.push(`covered by ${Array.from(covers).join(', ')}`);
  }
  return parts.join(', ');
}

/** Logs whether the browser itself counts the embed as visible (IntersectionObserver v2). */
export function logTwitchSeen(): void {
  const frame = twitchEmbed.div && twitchEmbed.div.querySelector('iframe');
  if (!frame || typeof IntersectionObserver !== 'function') return;
  try {
    const io = new IntersectionObserver(
      entries => {
        const e = entries[entries.length - 1];
        console.log(
          `[Twitch] the browser says the embed is ${e.isVisible === undefined ? 'of unknown visibility' : e.isVisible ? 'visible' : 'not visible'} (${Math.round(e.intersectionRatio * 100)}% in view)`
        );
        io.disconnect();
      },
      { trackVisibility: true, delay: 100 }
    );
    io.observe(frame);
  } catch (e) {
    console.log('[Twitch] could not ask the browser about visibility:', (e as Error).message);
  }
}

/**
 * Where a Twitch player goes: the unscaled layer over the stage (see fit-screen.js), as Twitch
 * won't autoplay inside the stage when it's scaled down (Quest), or `fallback` without one.
 */
export function twitchHost(fallback: HTMLElement): HTMLElement {
  return document.getElementById('stage-flat') || fallback;
}

/** Twitch's `time` parameter for a VOD start offset, e.g. 1h2m3s. */
export function twitchTime(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds || 0));
  return `${Math.floor(s / 3600)}h${Math.floor((s % 3600) / 60)}m${s % 60}s`;
}
