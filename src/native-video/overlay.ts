// In-world UI overlay showing loading, waiting-for-room, and karaoke countdown text
// directly in front of the native video screen.

import { COUNTDOWN_NUMBERS_S, OVERLAY_W } from './constants';
import type { NativeScreenState, OverlayPanel, OverlayState, ScreenUILabel } from './types';

/**
 * What the words over the screen should say now, or null for none (see OVERLAY_W): a karaoke
 * countdown, or that the track is still loading or waiting for the room to load it.
 */
export function overlayState(s: NativeScreenState): OverlayState | null {
  if (s.destroyed) return null;
  const preview = s.isPreview();
  const track = preview ? s.core.previewVideo : s.currentTrack();
  const title = (track && track.title) || '';
  const karaoke = s.core.isKaraoke === true && !preview;
  if (karaoke && s.held()) {
    const left = Math.ceil((s.holdUntil - performance.now()) / 1000);
    const singer = track && track.user && track.user.name;
    const big = left <= COUNTDOWN_NUMBERS_S ? String(Math.max(1, left)) : '';
    return {
      key: `k|${big}|${title}|${singer || ''}`,
      karaoke: true,
      top: singer ? `Now singing: ${singer}` : '',
      big,
      bottom: big ? title : `Get ready\n${title}`
    };
  }
  // A notice from the world (core.js notice), such as why it's loading again at a lower quality.
  const notice = typeof s.core.currentNotice === 'function' ? s.core.currentNotice() : '';
  if (!s.prepared) return { key: `l|${title}|${karaoke}|${notice}`, karaoke, top: notice, big: 'Loading...', bottom: title };
  if (s.held()) return { key: `w|${title}`, karaoke, top: '', big: 'Starting soon', bottom: 'Waiting for everyone to load it' };
  return null;
}

/** Puts up, changes or takes down the words over the screen (see overlayState). */
export function updateOverlay(s: NativeScreenState): void {
  if (s.destroyed || !s.go || s.overlayDone) return;
  const want = s.overlayState();
  const key = want ? want.key : '';
  if (key === s.overlayKey) return;
  if (!want && !s.overlay) {
    s.overlayKey = key;
    return;
  }
  if (s.overlayBuilding) return; // the next tick picks it up
  s.overlayKey = key;
  if (!want) {
    s.showOverlay(false);
    return;
  }
  s.overlayBuilding = true;
  s.buildOverlay()
    .then(o => {
      if (!o || s.destroyed) return;
      if (s.overlayDone) {
        s.showOverlay(false);
        return;
      } // gone to the browser meanwhile
      // What's wanted may have changed while the panel was being made: put up only what's
      // still wanted, and let the next tick show whatever is now.
      const now = s.overlayState();
      if (!now || now.key !== want.key) {
        s.overlayKey = undefined;
        s.showOverlay(false);
        return;
      }
      const set = (el: ScreenUILabel, text: string): void => {
        try {
          if (el.text !== text) el.text = text;
        } catch (e) {}
      };
      set(o.top, want.top);
      set(o.big, want.big);
      set(o.bottom, want.bottom);
      try {
        o.root.SetStyles({ backgroundColor: want.karaoke ? 'rgba(40, 12, 80, 0.94)' : 'rgba(0, 0, 0, 0.78)' });
        o.big.SetStyles({
          fontSize: /^\d$/.test(want.big) ? `${Math.round(o.h * 0.45)}px` : `${Math.round(o.h * 0.12)}px`,
          color: /^\d$/.test(want.big) ? '#00e5ff' : '#ffffff'
        });
      } catch (e) {}
      s.showOverlay(true);
    })
    .catch(e => {
      console.warn("[NativeScreen] Couldn't show the words over the screen:", e);
      s.overlayFailed = true;
    })
    .finally(() => {
      s.overlayBuilding = false;
    });
}

/**
 * The panel for the words over the screen, made the first time it's wanted, in front of the
 * picture and the same size. Null on a client without the SDK's UI panels.
 */
export async function buildOverlay(s: NativeScreenState): Promise<OverlayPanel | null> {
  if (s.overlay) return s.overlay;
  if (s.overlayFailed) return null;
  const UIClass = BS.UI || BS.BanterUI;
  if (typeof UIClass !== 'function' || !s.go) return null;
  const [w, h] = s.size();
  const W = OVERLAY_W;
  const H = Math.round((OVERLAY_W * h) / w);
  const scale = w / (W / 100); // a panel is 100 pixels per metre
  // Just in front of the picture (Unity's -z), so it covers it.
  const go = await s.core.makeObject('FireVPlayer_VideoScreenWords', {
    parent: s.go,
    position: new BS.Vector3(0, 0, -0.01),
    scale: new BS.Vector3(scale, scale, scale)
  });
  if (s.destroyed) {
    s.core.destroyObject(go);
    return null;
  }
  const made = new UIClass(new BS.Vector2(W, H), false);
  const ui = (await go.AddComponent(made)) || made;
  if (s.destroyed) return null;
  if (typeof ui.SetBackgroundColor === 'function') ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
  const root = await ui.CreateVisualElement();
  root.SetStyles({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(0, 0, 0, 0.78)'
  });
  const label = async (styles: Record<string, string>): Promise<ScreenUILabel> => {
    const el = await ui.CreateLabel(undefined, root);
    el.SetStyles(
      Object.assign(
        {
          color: '#ffffff',
          backgroundColor: 'rgba(0,0,0,0)',
          textAlign: 'center',
          whiteSpace: 'normal',
          maxWidth: '90%'
        },
        styles
      )
    );
    el.text = '';
    return el;
  };
  const top = await label({ fontSize: `${Math.round(H * 0.08)}px`, color: '#ffd54f', fontWeight: 'bold' });
  const big = await label({ fontSize: `${Math.round(H * 0.12)}px`, fontWeight: 'bold' });
  const bottom = await label({
    fontSize: `${Math.round(H * 0.055)}px`,
    color: '#dddddd',
    marginTop: `${Math.round(H * 0.02)}px`
  });
  if (s.destroyed) return null;
  s.overlay = { go, ui, root, top, big, bottom, h: H };
  return s.overlay;
}

/** Shows or hides the words over the screen (moves them out of sight, so they're kept for the next track). */
export function showOverlay(s: NativeScreenState, on: boolean): void {
  const o = s.overlay;
  if (!o || o.shown === on) return;
  o.shown = on;
  try {
    if (typeof o.go.SetActive === 'function') o.go.SetActive(on);
    else o.root.SetStyles({ display: on ? 'flex' : 'none' });
  } catch (e) {}
}
