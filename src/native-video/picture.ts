// Screen dimensions, Bilibili page scaling and resolution updates, direct-file picture size
// limits (checkSize), and texture / second-screen picture sharing.

import type { BSVector3 } from '../shared';
import { DEFAULT_SIZE, MAX_PICTURE_H, MAX_PICTURE_W, PREPARE_TIMEOUT_MS } from './constants';
import type { NativeScreenState } from './types';

/**
 * Parses the configured screen dimensions from snippet params or returns default.
 * @returns Width and height in meters.
 */
export function size(s: NativeScreenState): [number, number] {
  // A page is the browser screen's size (see core.js browserScale).
  if (s.bilibili) return [SCREEN_WIDTH_M, (SCREEN_WIDTH_M * 9) / 16];
  const parts = String(s.core.params['native-screen-size'] || '')
    .trim()
    .split(/\s+/)
    .map(Number);
  return parts.length === 2 && parts.every(n => n > 0) ? [parts[0], parts[1]] : DEFAULT_SIZE;
}

/** The page's scale under this screen's object: the browser screen's, without the snippet's own scale. */
export function pageScale(width: number): BSVector3 {
  const k = (SCREEN_WIDTH_M * SCREEN_PIXELS_PER_M) / width;
  return new BS.Vector3(k, k, 1);
}

/** A Bilibili page takes the viewer's new screen resolution, keeping its size in the world. */
export function applyResolution(s: NativeScreenState): void {
  const component = s.vp && 'component' in s.vp ? s.vp.component : null;
  if (!s.bilibili || !component) return;
  const [w, h] = s.core.screenPageSize();
  if (s.pageSize && s.pageSize[0] === w) return;
  s.pageSize = [w, h];
  component.pageWidth = w;
  component.pageHeight = h;
  try {
    if (s.pageGo && typeof s.pageGo.SetLocalScale === 'function') s.pageGo.SetLocalScale(s.pageScale(w));
  } catch (e) {}
}

/**
 * A direct file with a picture too big for the world's player (see MAX_PICTURE_W) goes to the
 * browser. The player doesn't give the size, or say it dropped the picture, so a video element
 * that's never shown reads it from the file, only as far as its size (no CORS needed for that).
 * Alongside the setup, so nothing waits for it; a file it can't read stays on the world's player.
 */
export function checkSize(s: NativeScreenState): void {
  if (s.youtubeId || s.bilibili || typeof document === 'undefined') return;
  const el = document.createElement('video');
  s.stopSizeCheck = () => {
    s.stopSizeCheck = null;
    clearTimeout(timer);
    el.onloadedmetadata = el.onerror = null;
    // Lets go of the file, so it doesn't go on downloading.
    el.removeAttribute('src');
    el.load();
  };
  const stop = (): void => {
    if (s.stopSizeCheck) s.stopSizeCheck();
  };
  const timer = setTimeout(stop, PREPARE_TIMEOUT_MS);
  el.onerror = stop;
  el.onloadedmetadata = () => {
    const w = el.videoWidth;
    const h = el.videoHeight;
    stop();
    if (s.destroyed || s.warned || s.wentToBrowser || !(w > MAX_PICTURE_W || h > MAX_PICTURE_H)) return;
    s.warned = true; // a setup still going stops there (see create)
    console.warn(
      `[NativeScreen] ${s.link} is ${w}x${h}, bigger than the world's video player takes (${MAX_PICTURE_W}x${MAX_PICTURE_H}), so the browser plays it.`
    );
    s.toBrowser('too big');
  };
  el.preload = 'metadata';
  el.muted = true;
  el.src = s.link;
}

/**
 * The SDK's name for this video's picture as a texture other materials can show (see
 * core.js's second screens): "asset_video_" and the video player's id, from its first frame
 * on. Null before that, and on a client whose video player has no such texture.
 */
export function textureId(s: NativeScreenState): string | null {
  if (s.vp && 'textureId' in s.vp && typeof s.vp.textureId === 'function') return s.prepared ? s.vp.textureId() : null;
  const id = s.vp && 'unityId' in s.vp ? s.vp.unityId : undefined;
  return s.prepared && id != null && id !== '' ? `asset_video_${id}` : null;
}

/**
 * The picture second screens show instead of the video while words cover this screen (see
 * overlayState and core.js syncSecondScreens), from the player's pictures (core.assetUrl).
 * They show the video's own picture, not the words, and behind the words it may be playing
 * muted before it starts again (warmUp), so they show the same words as pictures. Null when
 * the video itself should show.
 */
export function secondScreenPicture(s: NativeScreenState): string | null {
  if (s.overlayDone) return null;
  const st = s.overlayState();
  if (!st) return null;
  if (st.key.startsWith('k|')) return /^[1-3]$/.test(st.big) ? `SecondScreenCount${st.big}.png` : 'SecondScreenGetReady.png';
  return st.key.startsWith('w|') ? 'SecondScreenStarting.png' : 'SecondScreenLoading.png';
}

/** Has the second screens show the new picture (or the video) when secondScreenPicture changes. */
export function updateSecondScreens(s: NativeScreenState): void {
  if (s.destroyed) return;
  const picture = s.secondScreenPicture();
  if (picture === s.secondScreenShown) return;
  s.secondScreenShown = picture;
  s.core.syncSecondScreens();
}
