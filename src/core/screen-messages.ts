// Messages, clicks and addresses to and from the screen's page.

import type { BSBrowserMessageEvent, OutgoingMessage, ServerMessage } from '../shared';
import { clearKaraokeBackup } from './karaoke-backup';
import { NOTICE_MS } from './constants';
import { CLICK_SITES, siteGetsClickableScreen } from './native-streams';
import type { BrowserAction, CoreState } from './types';
import { volumeShare } from './world';

// Runs BS Browser actions on the screen. False when there is no browser screen.
export function runBrowserActions(core: CoreState, actions: BrowserAction[]): boolean {
  const browser = core.browser;
  if (!browser) return false;
  if (browser.surface) {
    // The iframe's page takes the same messages by postMessage. It can't be clicked.
    actions.forEach(a => {
      if (a.actionType === 'postmessage') core.postToSpaceScreen(browser, a.strParam1 || '');
      else console.log(`[Core] The space-page screen can't do the browser action "${a.actionType}".`);
    });
    return true;
  }
  const json = JSON.stringify({ actions });
  if (browser.component && browser.component.RunActions) browser.component.RunActions(json);
  else browser.queue.push(json);
  return true;
}

// Loads an address on the screen. Setting the same address again reloads the page.
export function setBrowserUrl(core: CoreState, url: string): void {
  const browser = core.browser;
  if (!browser) return;
  // A new page in the same browser: answers meant for the page before don't go to it (see answerTubiStream).
  browser.navigation = (browser.navigation || 0) + 1;
  // Its caption languages too: the new page reports its own, and is asked for this viewer's
  // choice afresh (the choice is kept).
  core.embedCaptions = null;
  core.embedCapsAsked = null;
  browser.url = url;
  if (browser.iframe) {
    browser.loaded = false;
    browser.iframe.src = core.spaceScreenUrl(url);
  }
  if (browser.component) browser.component.url = url;
}

// The preview playing, if any, for a page that has just come up, from where the world's player
// left it (previewResume).
export function sendPreviewToPage(core: CoreState): void {
  const video = core.previewVideo;
  const r = core.previewResume;
  if (!video || core.nativeScreen) return;
  const data = r && r.link === video.link && r.start > 0 ? Object.assign({}, video, { start: r.start }) : video;
  Promise.resolve(core.sendBrowserMessage({ path: Commands.PREVIEW_VIDEO, data })).catch(() => {});
}

// Messages from the screen's page (window.O.sendMessage), such as the answer to a volume change.
export function onBrowserMessage(core: CoreState, e: BSBrowserMessageEvent | null | undefined): void {
  let msg: unknown = e && e.detail;
  if (typeof msg === 'string') {
    try {
      msg = JSON.parse(msg);
    } catch {
      return;
    }
  }
  // The page built with the default video's start (browserUrl) is up: it has it now.
  const b = core.browser;
  if (b && b.resume && core.defaultResume === b.resume) core.defaultResume = null;
  // Ready for messages (once per page load), so it's given the preview now, from where the
  // world's player left it: one sent while it was loading would be lost. Its other messages
  // (a log line, say) can come before then, so they don't use up the resume point.
  const parsed = msg && typeof msg === 'object' ? (msg as ServerMessage) : null;
  if (b && parsed && parsed.path === Commands.SCREEN_PAGE_READY) {
    // A volume scale set while the page was loading was lost too (its address has the older volume).
    if (volumeShare().used && !core.blocked && !core.nativeScreen) {
      Promise.resolve(core.sendVolume('world')).catch(() => {});
    }
    // Auto Sync is off on a page just loaded: on again where this viewer has it on.
    if (core.autoSync === true) Promise.resolve(core.sendBrowserMessage({ path: Commands.AUTO_SYNC, data: true })).catch(() => {});
    core.sendPreviewToPage();
    if (b.previewResume && core.previewResume === b.previewResume) core.previewResume = null;
  }
  if (parsed) core.recieveBrowserMessage(parsed);
}

// `fx`/`fy` place the click as a fraction of the page (0.5 = the middle), as the page doesn't know
// its size in the browser's pixels; `x`/`y` are page pixels.
export function clickBrowser(core: CoreState, x?: number, y?: number, fx?: number, fy?: number): void {
  const browser = core.browser;
  if (!browser) return; // the world's video player is up instead
  const [w, h] = browser.size || core.screenPageSize();
  if (Number.isFinite(fx) && Number.isFinite(fy)) {
    x = Math.round(w * (fx as number));
    y = Math.round(h * (fy as number));
  }
  core.runBrowserActions([{ actionType: 'click2d', numParam1: x, numParam2: y }]);
}

// Turns clicks on the screen's page on or off (the SDK's input handler on the browser).
export function setScreenInteraction(core: CoreState, enabled: boolean): void {
  const component = core.browser && core.browser.component;
  if (!component || typeof component.ToggleInteraction !== 'function') return;
  try {
    component.ToggleInteraction(!!enabled);
  } catch (e) {
    console.warn('[Core] Could not change screen interaction:', e);
  }
}
export function recieveBrowserMessage(core: CoreState, msg: ServerMessage): void {
  if (msg.id && core.browserAcks && core.browserAcks[msg.id]) {
    core.browserAcks[msg.id]();
    delete core.browserAcks[msg.id];
  } else {
    const data = msg.data && typeof msg.data === 'object' ? (msg.data as Record<string, unknown>) : null;
    switch (msg.path) {
      case Commands.ERROR:
        if (data && data.preview) core.notifyListeners(msg);
        break;
      case Commands.TUBI_STREAM:
        core.answerTubiStream(data as { n?: unknown; link?: unknown } | null);
        break;
      case Commands.CAPTION_TRACKS:
        core.embedCaptionTracks(data);
        break;
      case Commands.NEEDS_CLICK: {
        // Only from the space-page screen showing this link: a BS Browser screen can be clicked already.
        const link = data && String(data.link || '');
        const media = link && window.MediaSources ? MediaSources.detect(link) : null;
        if (media && CLICK_SITES[media.type]) {
          if (link === core.currentLink()) siteGetsClickableScreen(core, media.type);
          break;
        }
        if (core.youtubeNeedsClick || !core.browser || !core.browser.surface || !link || link !== core.currentLink()) break;
        if (!(window.MediaSources && MediaSources.youtubeId(link))) break;
        core.youtubeGetsClickableScreen();
        break;
      }
      case Commands.BROWSER_YOUTUBE_STUCK:
        if (data && data.recovered === true) {
          const backup = core.karaokeBackup;
          if (backup && backup.link === data.link && backup.cancel) clearKaraokeBackup(core);
          break;
        }
        core.browserYouTubeStuck(data ? String(data.link || '') : '', {
          embed: !!(data && data.embed === true),
          unavailable: !!(data && data.unavailable === true),
          title: data && typeof data.title === 'string' ? data.title.slice(0, 200) : ''
        });
        break;
      case Commands.SCREEN_LOG: {
        // The screen page's console isn't the one a viewer watches: its notable lines come here.
        const text = `[Screen] ${String((data && data.text) || '').slice(0, 500)}`;
        if (data && data.warn) console.warn(text);
        else console.log(text);
        // One a viewer should see (the page shows it on the screen itself): on the panel too.
        const notice = data && typeof data.notice === 'string' ? data.notice.slice(0, 300) : '';
        if (notice && core.playlistPanel) core.playlistPanel.setStatus(notice, NOTICE_MS);
        break;
      }
    }
  }
}

// noAck: for a message the page doesn't send back, so no answer is waited for.
export function sendBrowserMessage(core: CoreState, msg: OutgoingMessage, noAck?: boolean): Promise<void> | undefined {
  if (!window.isBanter) {
    return;
  }
  core.browserAcks = core.browserAcks || {};
  msg.u = window.user;
  msg.i = core.params.instance;
  msg.id = core.getUniquId();
  msg.km = !!core.isKaraoke; // the current mode, which can change in world
  msg.cc = core.captions !== false; // this viewer's closed captions setting
  if (core.lyrics && core.lyrics !== 'auto') msg.ly = core.lyrics; // and whether they see lyrics
  // While a file plays on the world's video player there is no browser page: it takes these.
  if (core.nativeScreen) {
    core.nativeScreen.handle(msg);
    return Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (core.browser) {
      // Without an answer to wait for, done once it has gone (or failed to go).
      if (!noAck) core.browserAcks![msg.id!] = resolve;
      let sent = false;
      try {
        sent = core.runBrowserActions([{ actionType: 'postmessage', strParam1: JSON.stringify(msg) }]) !== false;
      } catch (e) {
        delete core.browserAcks![msg.id!];
        reject(e);
        return;
      }
      if (!sent) {
        delete core.browserAcks![msg.id!];
        reject(new Error('The browser screen is gone.'));
        return;
      }
      if (noAck) resolve();
    } else {
      reject(new Error('Browser element not initialized. Cannot send message.'));
    }
  });
}
