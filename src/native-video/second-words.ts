// The lyrics and captions on the world's second screens. They share the video's picture, and the
// words are on a panel in front of the player's own screen rather than in that picture, so each
// second screen gets a panel of its own with the same words.

import type { BSGameObject, BSMaterialComponent, BSVector3 } from '../shared';
import { styleCaption } from './captions';
import { OVERLAY_W } from './constants';
import { makeLyricsLabels } from './lyrics';
import type { NativeScreenState, ScreenUILabel, SecondWords } from './types';

/** At most this many get words, as each is one more panel to draw. */
const MAX_SECOND_SCREENS = 8;
/** How close a panel's size in the world must be to its screen's, for a mesh the page can't see the shape of. */
const SAME_SIZE = 0.05;
const BOUNDS_WAIT_MS = 4000;

/** Shows on every second screen the words the player's own screen has now. */
export function updateSecondWords(s: NativeScreenState): void {
  if (s.destroyed || !s.core.secondScreens) return;
  const [line, next] = s.lyricsFailed ? ['', ''] : (s.lyricsKey || '\n').split('\n');
  const caption = s.captionsFailed ? '' : s.captionText || '';
  const key = JSON.stringify([line, next, caption]);
  const all = s.secondWords || (s.secondWords = new Map<BSMaterialComponent, SecondWords>());
  // The ones with a panel, or getting one: a screen that can't have one, or is gone, takes no place.
  let used = 0;
  all.forEach((w, m) => {
    if (!w.refused && !(m.gameObject && m.gameObject.destroyed)) used++;
  });
  s.core.secondScreens.forEach(material => {
    let words = all.get(material);
    if (!words) {
      // Made the first time there's something to show on it.
      if (!(line || next || caption) || used >= MAX_SECOND_SCREENS) return;
      const made: SecondWords = (words = { shown: '' });
      all.set(material, made);
      used++;
      makePanel(s, material, made)
        .catch(e => console.warn("[NativeScreen] Couldn't put the words on a second screen:", e))
        .then(() => {
          if (made.root || s.destroyed) return;
          made.refused = true;
          updateSecondWords(s); // another screen may have its place
        });
    }
    if (!words.root || !words.go || words.shown === key) return;
    words.shown = key;
    try {
      setLabel(words.line, line);
      setLabel(words.next, next);
      setLabel(words.caption, caption);
      const on = !!(line || next || caption);
      if (typeof words.go.SetActive === 'function') words.go.SetActive(on);
      else words.root.SetStyles({ display: on ? 'flex' : 'none' });
    } catch (e) {
      console.warn("[NativeScreen] Couldn't change the words on a second screen:", e);
    }
  });
}

/** Takes the words off the second screens: they aren't under the player's screen, so don't go with it. */
export function removeSecondWords(s: NativeScreenState): void {
  if (!s.secondWords) return;
  s.secondWords.forEach(words => {
    if (words.go) s.core.destroyObject(words.go);
  });
  s.secondWords.clear();
}

/** An empty label would still show its background. */
function setLabel(label: ScreenUILabel | undefined, text: string): void {
  if (!label) return;
  label.text = text;
  label.SetStyles({ display: text ? 'flex' : 'none' });
}

/**
 * A screen's width and height in its own units: an SDK plane's are its component's. Anything else
 * is taken for a Unity quad (1 by 1, sized by its scale), which makePanel then checks (`sure`).
 */
function sizeOf(go: BSGameObject): { w: number; h: number; sure: boolean } {
  const ct = BS.CT && BS.CT.BanterPlane;
  const plane = ct != null && go.GetComponent ? go.GetComponent<{ width?: number; height?: number }>(ct) : null;
  const w = plane ? Number(plane.width) : 0;
  const h = plane ? Number(plane.height) : 0;
  return w > 0 && h > 0 ? { w, h, sure: true } : { w: 1, h: 1, sure: false };
}

async function boundsOf(go: BSGameObject): Promise<number[] | null> {
  if (typeof go.GetBounds !== 'function') return null;
  const got = await Promise.race([
    go.GetBounds(),
    new Promise<null>(resolve => setTimeout(() => resolve(null), BOUNDS_WAIT_MS))
  ]);
  const size: BSVector3 | null = got && got.size;
  return size ? [size.x, size.y, size.z] : null;
}

async function makePanel(s: NativeScreenState, material: BSMaterialComponent, words: SecondWords): Promise<void> {
  const screen = material.gameObject;
  const UIClass = BS.UI || BS.BanterUI;
  if (typeof UIClass !== 'function' || !screen || screen.destroyed) return;
  const { w, h, sure } = sizeOf(screen);
  // Without the panel, which would count as part of it.
  const before = sure ? null : await boundsOf(screen);
  if (s.destroyed || (!sure && !before)) return;
  const scale = screen.transform && screen.transform.localScale;
  const shape = scale && scale.x && scale.y ? Math.abs((h * scale.y) / (w * scale.x)) : h / w;
  const H = Math.round(OVERLAY_W * shape);
  const go = await s.core.makeObject('FireVPlayer_SecondScreenWords', {
    parent: screen,
    position: new BS.Vector3(0, 0, -0.009),
    scale: new BS.Vector3((w * 100) / OVERLAY_W, (h * 100) / H, 1) // a panel is 100 pixels per metre
  });
  // Taken down again while it's being made: with the player's screen, or as it doesn't fit.
  const gone = (): boolean => {
    if (!s.destroyed) return false;
    s.core.destroyObject(go);
    return true;
  };
  if (gone()) return;
  words.go = go;
  const made = new UIClass(new BS.Vector2(OVERLAY_W, H), false);
  const ui = (await go.AddComponent(made)) || made;
  if (gone()) return;
  if (typeof ui.SetBackgroundColor === 'function') ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
  if (!sure) {
    // On a curved screen, or a shape of any other kind, flat words would float or be cut off.
    const now = await boundsOf(go);
    if (gone()) return;
    const most = Math.max(...before!);
    if (!now || !now.every((n, i) => Math.abs(n - before![i]) <= most * SAME_SIZE)) {
      words.go = undefined;
      s.core.destroyObject(go);
      console.log(`[NativeScreen] No lyrics or captions on the second screen "${screen.name || ''}": it isn't a flat rectangle.`);
      return;
    }
  }
  const { root, line, next } = await makeLyricsLabels(ui, H);
  const caption = await ui.CreateLabel(undefined, root);
  styleCaption(caption, H);
  caption.SetStyles({ marginBottom: '0px' }); // the root has its own room under the words
  if (gone()) return;
  Object.assign(words, { root, line, next, caption });
}
