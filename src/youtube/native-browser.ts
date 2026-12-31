// Hidden youtube.com browser lifecycle, script injection, handshake/readiness,
// block-test second browser, and message dispatch for public/youtube-native.js.

import type { BSBrowserMessageEvent } from '../shared';
import type { YtResolveOutMessage, YtTestBlockMessage } from './messages';
import {
  BLOCK_TEST_TIMEOUT_MS,
  FITTING_USER_AGENT,
  INJECT_EVERY_MS,
  IDLE_MS,
  MAX_WAKE_FAILURES,
  PAGE_URL,
  READY_TIMEOUT_MS,
  nativeErrorText
} from './native-constants';
import type {
  SecondBrowserHolder,
  YouTubeBrowserHolder,
  YouTubeResolverInternal
} from './native-types';

/**
 * Makes a hidden browser on YouTube's site: its object and component go on `holder` (`go`,
 * `component`), unless the lookups are over by then.
 */
export async function makeBrowser(
  self: YouTubeResolverInternal,
  holder: YouTubeBrowserHolder,
  name: string,
  settings: Record<string, unknown>,
  onMessage: (e: BSBrowserMessageEvent) => void
): Promise<void> {
  const core = self.core;
  // The lookup page was let go, or made again, while this one was being made (see rest, wake).
  const wakes = self.wakes;
  const stale = (): boolean => holder === self && (!!self.resting || self.wakes !== wakes);
  const t = core.screenTransform();
  // Out of sight (50 m below the screen) and too small to see or click.
  const position = new BS.Vector3(t.position.x, t.position.y - 50, t.position.z);
  const go = await core.makeObject(name, { position, scale: new BS.Vector3(0.0001, 0.0001, 0.0001) });
  // Removed, or its test over (testBlock), meanwhile: what was made goes.
  if (self.destroyed || holder.over || stale()) { core.destroyObject(go); return; }
  holder.go = go;
  go.On('browser-message', onMessage);
  const component = await core.addComponent(
    go,
    core.bsComponent(
      'Browser',
      Object.assign({ url: PAGE_URL, pageWidth: 320, pageHeight: 180 }, settings),
      'BanterBrowser',
      [PAGE_URL, false, 1300, 320, 180, null]
    )
  );
  if (self.destroyed || stale()) return; // destroy() or rest() has destroyed the object
  holder.component = component;
  try { if (typeof component.ToggleInteraction === 'function') component.ToggleInteraction(false); } catch (e) {}
  // Quiet: it has no sound of its own, but it's a browser all the same.
  try { if ('volume' in component) component.volume = 0; } catch (e) {}
}

/** The action that puts yt-resolve.js on the page. */
export function loader(self: YouTubeResolverInternal): string {
  // The browser starts on about:blank, so the loader is put on the page until it's there.
  // Already on the page, it's asked to say it's ready again (see handshake).
  const code = `(function(){if(location.hostname!=="www.youtube.com")return;if(window.__fvpYtLoader){if(window.__fvpYtHello)window.__fvpYtHello();return;}window.__fvpYtLoader=1;`
    + `var s=document.createElement("script");s.src=${JSON.stringify(self.scriptUrl())};`
    // A script that fails to load clears the mark, so the next try puts it on again.
    + `s.onerror=function(){window.__fvpYtLoader=0;s.remove();};`
    + `(document.head||document.documentElement).appendChild(s);})();`;
  return JSON.stringify({ actions: [{ actionType: 'runscript', strParam1: code }] });
}

/** Puts the loader on the page every INJECT_EVERY_MS until it says it's ready (or it's given up on). */
export function inject(self: YouTubeResolverInternal): void {
  clearTimeout(self.injectTimer);
  if (self.isReady || self.destroyed || self.failed || !self.component) return;
  try {
    if (self.component.RunActions) self.component.RunActions(self.loader());
  } catch (e) {}
  self.injectTimer = setTimeout(() => self.inject(), INJECT_EVERY_MS);
}

/**
 * A lookup went unanswered: the hidden page may have loaded again, without the script. It's
 * asked to say it's ready again (and given the script if it lost it), within READY_TIMEOUT_MS.
 */
export function handshake(self: YouTubeResolverInternal): void {
  if (!self.isReady || self.destroyed || !self.component) return;
  console.warn('[YouTubeNative] A lookup went unanswered, so the lookup page is checked again.');
  self.isReady = false;
  clearTimeout(self.readyTimer);
  self.readyTimer = setTimeout(() => self.giveUp('The YouTube lookup page stopped answering.'), READY_TIMEOUT_MS);
  self.inject();
}

export function giveUp(self: YouTubeResolverInternal, reason: string): void {
  if (self.isReady || self.failed || self.resting) return;
  console.warn(`[YouTubeNative] ${reason}`);
  if (self.wakes && self.wakes <= MAX_WAKE_FAILURES) {
    // It worked before it was let go (see restWhenIdle), so the next lookup tries again, instead
    // of YouTube going to the browser for the rest of the visit.
    rest(self);
  } else {
    self.failed = reason;
    clearTimeout(self.injectTimer);
    clearTimeout(self.readyTimer);
  }
  self.readyWaiters.splice(0).forEach(w => w(false));
}

/**
 * Lets the hidden browser go once nothing has been looked up for IDLE_MS: it's a whole browser,
 * and one in the background costs memory and time all the same. What was found is kept.
 */
export function restWhenIdle(self: YouTubeResolverInternal): void {
  clearTimeout(self.idleTimer);
  self.idleTimer = setTimeout(() => {
    if (self.destroyed || self.resting || self.failed) return;
    if (!self.isReady || self.pending.size || self.awaitingName.size || (self.second && !self.second.over)) {
      self.restWhenIdle();
      return;
    }
    rest(self);
    console.log('[YouTubeNative] Nothing to look up for a while, so the lookup page is closed until the next one.');
  }, IDLE_MS);
}

function rest(self: YouTubeResolverInternal): void {
  self.resting = true;
  self.isReady = false;
  clearTimeout(self.injectTimer);
  clearTimeout(self.readyTimer);
  clearTimeout(self.idleTimer);
  if (self.go) self.core.destroyObject(self.go);
  self.go = null;
  self.component = null;
}

/** Makes the hidden browser again for a lookup, after one still being made (it goes, see makeBrowser). */
function wake(self: YouTubeResolverInternal): void {
  self.resting = false;
  self.reopened = true;
  self.wakes = (self.wakes || 0) + 1;
  self.failed = null;
  self.createdAt = performance.now();
  self.readyTimer = setTimeout(() => self.giveUp("The YouTube lookup page didn't start again."), READY_TIMEOUT_MS);
  self.ready = self.create().catch(e => self.giveUp(`Couldn't make the YouTube lookup browser again: ${nativeErrorText(e)}`));
}

export function whenReady(self: YouTubeResolverInternal): Promise<boolean> {
  if (self.resting && !self.destroyed) wake(self);
  self.restWhenIdle();
  if (self.isReady) return Promise.resolve(true);
  if (self.failed || self.destroyed) return Promise.resolve(false);
  return new Promise(resolve => self.readyWaiters.push(resolve));
}

/**
 * With the `youtube-block-test` setting on, after YouTube's bot check, once a visit: which ways of asking YouTube refuses, for the log
 * (yt-resolve.js testBlock). First on the lookup page, then on a second hidden browser with a
 * user agent that fits the lookup, which is removed after. The lookup itself doesn't wait for it.
 */
export async function testBlock(self: YouTubeResolverInternal, id: string): Promise<void> {
  if (self.blockTested || self.destroyed) return;
  self.blockTested = true;
  const payload: YtTestBlockMessage = { type: 'test-block', id };
  const ask = JSON.stringify({ actions: [{ actionType: 'postmessage', strParam1: JSON.stringify(payload) }] });
  // Settles when `start`'s browser says it's done, when the time is up, or when the player goes.
  const wait = (start: () => unknown): Promise<void> => new Promise<void>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`no answer in ${BLOCK_TEST_TIMEOUT_MS / 1000} s`)), BLOCK_TEST_TIMEOUT_MS);
    self.endBlockTest = () => { clearTimeout(timer); resolve(); };
    Promise.resolve().then(start).catch(e => { clearTimeout(timer); reject(e); });
  });
  try {
    await wait(() => self.component!.RunActions!(ask));
  } catch (e) { console.warn(`[YouTubeNative] Block test on the lookup page: ${nativeErrorText(e)}`); }
  if (self.destroyed) return;
  const second: SecondBrowserHolder = self.second = { go: null, component: null, ready: false, over: false, timer: null };
  try {
    await wait(async () => {
      await self.makeBrowser(second, 'FireVPlayer_YouTubeBlockTest', { useCustomUserAgent: true, userAgent: FITTING_USER_AGENT }, e => {
        const msg = self.pageMessage(e);
        if (!msg || second.over) return;
        if (msg.type === 'log') console.log(`[YouTubeNative] Second lookup page: ${String(msg.text || '').slice(0, 500)}`);
        else if (msg.type === 'block-tested') { if (self.endBlockTest) self.endBlockTest(); }
        else if (msg.type === 'ready' && !second.ready) {
          second.ready = true;
          if (second.timer !== null) clearTimeout(second.timer);
          try { if (second.component && second.component.RunActions) second.component.RunActions(ask); } catch (err) {}
        }
      });
      const put = (): void => {
        if (second.ready || second.over || !second.component) return;
        try { if (second.component.RunActions) second.component.RunActions(self.loader()); } catch (e) {}
        second.timer = setTimeout(put, INJECT_EVERY_MS);
      };
      // Made after the time was up: it goes at once.
      if (second.over) self.removeSecond(second); else put();
    });
  } catch (e) { console.warn(`[YouTubeNative] Block test on a second lookup page: ${nativeErrorText(e)}`); }
  self.removeSecond(second);
}

export function removeSecond(self: YouTubeResolverInternal, second: SecondBrowserHolder): void {
  second.over = true;
  if (second.timer !== null) clearTimeout(second.timer);
  if (second.go) self.core.destroyObject(second.go);
  second.go = null;
  second.component = null;
}

/** A hidden page's message (yt-resolve.js), or null when it's something else. */
export function pageMessage(e: BSBrowserMessageEvent): YtResolveOutMessage | null {
  let msg: unknown = e && e.detail;
  if (typeof msg === 'string') {
    try { msg = JSON.parse(msg); } catch (err) { return null; }
  }
  return msg && typeof msg === 'object' && (msg as { from?: unknown }).from === 'yt-resolve'
    ? (msg as YtResolveOutMessage)
    : null;
}

/** Answers from the hidden page (window.O.sendMessage), as browser-message events. */
export function onMessage(self: YouTubeResolverInternal, e: BSBrowserMessageEvent): void {
  const msg = self.pageMessage(e);
  if (!msg) return;
  if (msg.type === 'ready') {
    if (self.isReady) return;
    self.isReady = true;
    self.failed = null; // a late start still counts
    self.wakes = 0; // only wakes that failed in a row count
    clearTimeout(self.injectTimer);
    clearTimeout(self.readyTimer);
    console.log(`[YouTubeNative] The lookup page is ready (${Math.round(performance.now() - self.createdAt)} ms).`);
    self.readyWaiters.splice(0).forEach(w => w(true));
    return;
  }
  // The lookup page's own lines (its console isn't in the player's log, which Share Log sends).
  if (msg.type === 'log') { console.log(`[YouTubeNative] Lookup page: ${String(msg.text || '').slice(0, 500)}`); return; }
  if (msg.type === 'block-tested') { if (self.endBlockTest && !self.second) self.endBlockTest(); return; }
  if (msg.type === 'captions') { self.lateCaptions(msg); return; }
  if (msg.type === 'result') {
    const p = self.pending.get(msg.n);
    if (!p) return;
    self.pending.delete(msg.n);
    clearTimeout(p.timer);
    p.resolve(msg);
  }
}
