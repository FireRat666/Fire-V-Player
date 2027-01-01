// Lyrics on the world's own video player: a panel at the bottom of the picture, like its captions
// (see src/lyrics/feed.ts).

import { LyricsFeed, wantsLyrics } from '../lyrics/feed';
import { OVERLAY_W } from './constants';
import type { LyricsPanel, NativeScreenState, ScreenUILabel, ScreenUIPanel } from './types';

/** Whether the video has lyrics here, which show in place of its captions. */
export function lyricsUp(s: NativeScreenState): boolean {
  return !!s.lyricsFeed && s.lyricsFeed.ready;
}

/** Shows, changes or takes down the lyrics. */
export function updateLyrics(s: NativeScreenState): void {
  if (s.destroyed || !s.go || s.lyricsFailed) return;
  const song = s.isPreview() ? s.core.previewVideo : s.currentTrack();
  const want = wantsLyrics(song, s.core.lyrics, s.core.isKaraoke === true);
  if (!s.lyricsFeed) {
    if (!want) return;
    const core = s.core;
    s.lyricsFeed = new LyricsFeed(core.getProtocol && core.hostUrl ? `${core.getProtocol()}://${core.hostUrl}` : '');
  }
  s.lyricsFeed.follow(want && song ? song : null);
  const now = lyricsUp(s) && s.prepared && !s.overlayState() ? s.lyricsFeed.at(s.localTime()) : null;
  const line = now ? now.line || now.credit : '';
  const next = now ? now.next : '';
  const key = `${line}\n${next}`;
  if (key === (s.lyricsKey || '\n') || s.lyricsBuilding) return;
  s.lyricsKey = key;
  s.lyricsBuilding = true;
  buildLyrics(s)
    .then(p => {
      if (!p || s.destroyed) return;
      p.line.text = line;
      p.next.text = next;
      const on = !!(line || next);
      if (typeof p.go.SetActive === 'function') p.go.SetActive(on);
      else p.root.SetStyles({ display: on ? 'flex' : 'none' });
    })
    .catch(e => {
      console.warn("[NativeScreen] Couldn't show the lyrics:", e);
      s.lyricsFailed = true;
      if (s.lyricsFeed) s.lyricsFeed.stop(); // the captions can show again
    })
    .finally(() => {
      s.lyricsBuilding = false;
    });
}

/** The panel, made the first time there's a line to show. */
async function buildLyrics(s: NativeScreenState): Promise<LyricsPanel | null> {
  if (s.lyricsPanel) return s.lyricsPanel;
  const UIClass = BS.UI || BS.BanterUI;
  if (typeof UIClass !== 'function' || !s.go) throw new Error('This client has no UI panels.');
  const [w, h] = s.size();
  const H = Math.round((OVERLAY_W * h) / w);
  const scale = w / (OVERLAY_W / 100); // a panel is 100 pixels per metre
  const go = await s.core.makeObject('FireVPlayer_VideoScreenLyrics', {
    parent: s.go,
    position: new BS.Vector3(0, 0, -0.009),
    scale: new BS.Vector3(scale, scale, scale)
  });
  if (s.destroyed) {
    s.core.destroyObject(go);
    return null;
  }
  const made = new UIClass(new BS.Vector2(OVERLAY_W, H), false);
  const ui = (await go.AddComponent(made)) || made;
  if (s.destroyed) return null;
  if (typeof ui.SetBackgroundColor === 'function') ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
  const { root, line, next } = await makeLyricsLabels(ui, H);
  if (s.destroyed) return null;
  s.lyricsPanel = { go, ui, root, line, next };
  return s.lyricsPanel;
}

/** The line being sung, and the next one under it, at the bottom of a panel `H` pixels high. */
export async function makeLyricsLabels(ui: ScreenUIPanel, H: number): Promise<Pick<LyricsPanel, 'root' | 'line' | 'next'>> {
  const root = await ui.CreateVisualElement();
  root.SetStyles({
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'flex-end',
    width: '100%',
    height: '100%',
    paddingBottom: `${Math.round(H * 0.05)}px`,
    backgroundColor: 'rgba(0, 0, 0, 0)'
  });
  const label = async (size: number, color: string): Promise<ScreenUILabel> => {
    const el = await ui.CreateLabel(undefined, root);
    el.SetStyles({
      color,
      backgroundColor: 'rgba(0, 0, 0, 0.7)',
      textAlign: 'center',
      whiteSpace: 'normal',
      maxWidth: '92%',
      fontSize: `${Math.round(H * size)}px`,
      paddingLeft: `${Math.round(H * 0.02)}px`,
      paddingRight: `${Math.round(H * 0.02)}px`
    });
    el.text = '';
    return el;
  };
  const line = await label(0.07, '#ffd54f');
  const next = await label(0.045, '#dddddd');
  return { root, line, next };
}
