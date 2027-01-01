// In-world YouTube closed captions panel rendered at the bottom of the native video screen.

import { OVERLAY_W } from './constants';
import { lyricsUp } from './lyrics';
import type { CaptionPanel, NativeScreenState, ScreenUILabel } from './types';

/**
 * A YouTube video's captions, at the bottom of the picture: the line for now, while the viewer
 * has captions on (core.captions, the panel's CC) and no words cover the screen (loading, a
 * countdown). The world's video player has no captions of its own, so the lookup brings them
 * (see yt-resolve.js), and each viewer's own choice shows or hides them.
 */
/** The caption line to show now ('' for none: captions off, words over the screen, or no line). */
export function currentCaption(s: NativeScreenState): string {
  const cues = s.cues || [];
  if (!cues.length || s.core.captions === false || lyricsUp(s) || !s.prepared || s.overlayState()) return '';
  const t = s.localTime() * 1000;
  // The last line started by now that hasn't ended (lines are in order of their start).
  let lo = 0;
  let hi = cues.length - 1;
  let at = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (cues[mid][0] <= t) {
      at = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  for (let i = at; i >= 0; i--) {
    if (t < cues[i][0] + Math.max(cues[i][1], 500)) return cues[i][2];
  }
  return '';
}

export function updateCaptions(s: NativeScreenState): void {
  if (s.destroyed || !s.go || s.captionsFailed) return;
  const text = s.currentCaption();
  if (text === s.captionText) return;
  if (!text && !s.captionPanel) {
    s.captionText = text;
    return;
  }
  if (s.captionBuilding) return; // the next tick picks it up
  s.captionText = text;
  s.captionBuilding = true;
  s.buildCaptions()
    .then(c => {
      if (!c || s.destroyed) return;
      // As things are now (CC turned off, or a countdown shown, while it was being made).
      const now = (s.captionText = s.currentCaption());
      try {
        if (c.label.text !== now) c.label.text = now;
      } catch (e) {}
      try {
        if (typeof c.go.SetActive === 'function') c.go.SetActive(!!now);
        else c.root.SetStyles({ display: now ? 'flex' : 'none' });
      } catch (e) {}
    })
    .catch(e => {
      console.warn("[NativeScreen] Couldn't show captions:", e);
      s.captionsFailed = true;
    })
    .finally(() => {
      s.captionBuilding = false;
    });
}

/** The panel captions show on, made the first time a line is shown: the picture's size, just in front of it. */
export async function buildCaptions(s: NativeScreenState): Promise<CaptionPanel | null> {
  if (s.captionPanel) return s.captionPanel;
  const UIClass = BS.UI || BS.BanterUI;
  if (typeof UIClass !== 'function' || !s.go) return null;
  const [w, h] = s.size();
  const W = OVERLAY_W;
  const H = Math.round((OVERLAY_W * h) / w);
  const scale = w / (W / 100);
  const go = await s.core.makeObject('FireVPlayer_VideoScreenCaptions', {
    parent: s.go,
    position: new BS.Vector3(0, 0, -0.008),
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
    justifyContent: 'flex-end',
    width: '100%',
    height: '100%',
    backgroundColor: 'rgba(0, 0, 0, 0)'
  });
  const label = await ui.CreateLabel(undefined, root);
  styleCaption(label, H);
  label.text = '';
  if (s.destroyed) return null;
  s.captionPanel = { go, ui, root, label };
  return s.captionPanel;
}

/** How a caption looks on a panel `H` pixels high. */
export function styleCaption(label: ScreenUILabel, H: number): void {
  label.SetStyles({
    color: '#ffffff',
    backgroundColor: 'rgba(0, 0, 0, 0.75)',
    textAlign: 'center',
    whiteSpace: 'normal',
    maxWidth: '86%',
    fontSize: `${Math.round(H * 0.05)}px`,
    paddingLeft: `${Math.round(H * 0.015)}px`,
    paddingRight: `${Math.round(H * 0.015)}px`,
    paddingTop: `${Math.round(H * 0.006)}px`,
    paddingBottom: `${Math.round(H * 0.006)}px`,
    marginBottom: `${Math.round(H * 0.06)}px`
  });
}
