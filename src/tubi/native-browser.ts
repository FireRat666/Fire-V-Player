// Hidden tubitv.com browser lifecycle, script injection, message dispatch,
// request/response transport, and cleanup for public/tubi-native.js.

import type { BSBrowserMessageEvent } from '../shared';
import type { TubiResolveOutMessage } from './messages';
import { IDLE_MS, INJECT_EVERY_MS, PAGE_URL, READY_TIMEOUT_MS, nativeErrorText } from './native-constants';
import type {
  TubiAskRequest,
  TubiPendingPayload,
  TubiResolverInternal
} from './native-types';

export async function create(self: TubiResolverInternal): Promise<void> {
  const core = self.core;
  const t = core.screenTransform();
  // Out of sight (52 m below the screen) and too small to see or click.
  const position = new BS.Vector3(t.position.x, t.position.y - 52, t.position.z);
  const go = await core.makeObject('FireVPlayer_TubiLookup', { position, scale: new BS.Vector3(0.0001, 0.0001, 0.0001) });
  // Removed, or given up on (it didn't start in time): what was made goes.
  if (self.destroyed || self.failed) { core.destroyObject(go); return; }
  self.go = go;
  go.On('browser-message', e => self.onMessage(e));
  const component = await core.addComponent(
    go,
    core.bsComponent(
      'Browser',
      { url: PAGE_URL, pageWidth: 320, pageHeight: 180 },
      'BanterBrowser',
      [PAGE_URL, false, 1300, 320, 180, null]
    )
  );
  // Removed or given up on meanwhile: destroy() or giveUp() has already destroyed the object.
  if (self.destroyed || self.failed) return;
  self.component = component;
  try { if (typeof component.ToggleInteraction === 'function') component.ToggleInteraction(false); } catch (e) {}
  // Quiet: Tubi's search page has no sound, but it's a browser all the same.
  try { if ('volume' in component) component.volume = 0; } catch (e) {}
  // The browser starts on about:blank, so the loader is put on the page until it's there.
  const code = `(function(){if(location.hostname!=="tubitv.com"||window.__fvpTubiLoader)return;window.__fvpTubiLoader=1;`
    + `var s=document.createElement("script");s.src=${JSON.stringify(self.scriptUrl())};`
    // A script that fails to load clears the mark, so the next try puts it on again.
    + `s.onerror=function(){window.__fvpTubiLoader=0;s.remove();};`
    + `(document.head||document.documentElement).appendChild(s);})();`;
  const json = JSON.stringify({ actions: [{ actionType: 'runscript', strParam1: code }] });
  const inject = (): void => {
    if (self.isReady || self.destroyed || self.failed) return;
    try { if (component.RunActions) component.RunActions(json); } catch (e) {}
    self.injectTimer = setTimeout(inject, INJECT_EVERY_MS);
  };
  inject();
}

export function giveUp(self: TubiResolverInternal, reason: string): void {
  if (self.isReady || self.failed) return;
  self.failed = reason;
  self.failedAt = Date.now();
  clearTimeout(self.injectTimer);
  clearTimeout(self.readyTimer);
  console.warn(`[TubiNative] ${reason}`);
  // What was made goes (create() takes care of what's still being made).
  if (self.go) self.core.destroyObject(self.go);
  self.go = null;
  self.component = null;
  self.readyWaiters.splice(0).forEach(w => w(false));
}

/**
 * Lets the hidden browser go once nothing has been looked up for IDLE_MS: it's a whole browser,
 * and one in the background costs memory and time all the same. What was found is kept.
 */
export function restWhenIdle(self: TubiResolverInternal): void {
  clearTimeout(self.idleTimer);
  self.idleTimer = setTimeout(() => {
    if (self.destroyed || self.resting || self.failed) return;
    if (!self.isReady || self.pending.size) {
      self.restWhenIdle();
      return;
    }
    rest(self);
    console.log('[TubiNative] Nothing to look up for a while, so the lookup page is closed until the next one.');
  }, IDLE_MS);
}

function rest(self: TubiResolverInternal): void {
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
function wake(self: TubiResolverInternal): void {
  self.resting = false;
  self.failed = null;
  self.createdAt = performance.now();
  self.readyTimer = setTimeout(() => self.giveUp("The Tubi lookup page didn't start again."), READY_TIMEOUT_MS);
  self.ready = self.create().catch(e => self.giveUp(`Couldn't make the Tubi lookup browser again: ${nativeErrorText(e)}`));
}

export function whenReady(self: TubiResolverInternal): Promise<boolean> {
  if (self.resting && !self.destroyed) wake(self);
  self.restWhenIdle();
  if (self.isReady) return Promise.resolve(true);
  if (self.failed || self.destroyed) return Promise.resolve(false);
  return new Promise(resolve => self.readyWaiters.push(resolve));
}

export function onMessage(self: TubiResolverInternal, e: BSBrowserMessageEvent): void {
  let raw: unknown = e && e.detail;
  if (typeof raw === 'string') {
    try { raw = JSON.parse(raw); } catch (err) { return; }
  }
  if (!raw || typeof raw !== 'object' || (raw as { from?: unknown }).from !== 'tubi-resolve') return;
  const msg = raw as TubiResolveOutMessage;
  // The lookup page's own lines (its console isn't in the player's log, which Share Log sends).
  if (msg.type === 'log') { console.log(`[TubiNative] Lookup page: ${String(msg.text || '').slice(0, 500)}`); return; }
  if (msg.type === 'ready') {
    if (self.isReady) return;
    self.isReady = true;
    self.failed = null;
    clearTimeout(self.injectTimer);
    clearTimeout(self.readyTimer);
    console.log(`[TubiNative] The lookup page is ready (${Math.round(performance.now() - self.createdAt)} ms).`);
    self.readyWaiters.splice(0).forEach(w => w(true));
    return;
  }
  if (msg.type === 'result' && typeof msg.n === 'number') {
    const p = self.pending.get(msg.n);
    if (!p) return;
    self.pending.delete(msg.n);
    clearTimeout(p.timer);
    p.resolve(msg);
  }
}

/** Asks the lookup page; the answer is {ok: true, ...} or {ok: false, reason}. */
export async function ask(
  self: TubiResolverInternal,
  request: TubiAskRequest,
  timeoutMs: number
): Promise<TubiPendingPayload> {
  if (!(await self.whenReady())) return { ok: false, reason: self.failed || 'The Tubi lookup page is gone.' };
  const n = ++self.n;
  return new Promise<TubiPendingPayload>(resolve => {
    const timer = setTimeout(() => {
      self.pending.delete(n);
      resolve({ ok: false, reason: "Tubi didn't answer in time." });
    }, timeoutMs);
    self.pending.set(n, { resolve, timer });
    const json = JSON.stringify({ actions: [{ actionType: 'postmessage', strParam1: JSON.stringify(Object.assign({ n }, request)) }] });
    try { self.component!.RunActions!(json); } catch (e) {
      clearTimeout(timer);
      self.pending.delete(n);
      resolve({ ok: false, reason: `Couldn't ask the lookup page: ${nativeErrorText(e)}` });
    }
  });
}

export function destroy(self: TubiResolverInternal): void {
  self.destroyed = true;
  clearTimeout(self.idleTimer);
  clearTimeout(self.injectTimer);
  clearTimeout(self.readyTimer);
  self.pending.forEach(p => { clearTimeout(p.timer); p.resolve({ ok: false, reason: 'The player was removed.' }); });
  self.pending.clear();
  self.readyWaiters.splice(0).forEach(w => w(false));
  if (self.go) self.core.destroyObject(self.go);
  self.go = null;
  self.component = null;
}
