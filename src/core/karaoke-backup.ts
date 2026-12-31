// The room keeps the YouTube link. Only this viewer's native player gets a different file.
import type { CoreState, YouTubeStuckOptions } from './types';

export interface KaraokeBackup {
  link: string;
  url?: string;
  cancel?: () => void;
}

export function clearKaraokeBackup(core: CoreState): void {
  core.karaokeBackup?.cancel?.();
  core.karaokeBackup = undefined;
}

// A cross-origin HEAD can be unreadable even for a playable MP4. Ask the browser
// for metadata only. A redirect, an HTML error page or audio alone isn't a hit.
export function checkKaraokeBackup(core: CoreState, link: string, options: YouTubeStuckOptions): boolean {
  const why = core.browserFiles?.get(link);
  if (!core.isKaraoke || core.previewVideo || !core.browserFiles?.has(link) || why === 'live' || why === 'shorts') return false;
  const track = core.player?.playlist?.[core.player.currentTrack ?? 0];
  if (!track || track.link !== link || track.live || typeof document === 'undefined') return false;
  const id = MediaSources.youtubeId(link);
  if (!id || !/^[\w-]{11}$/.test(id) || /^\/shorts\//i.test(MediaSources.parseUrl(link)?.pathname || '')) return false;
  // Duplicate error events share the outstanding check. A miss goes through
  // YouTube's usual retry/report path without starting another check.
  if (core.karaokeBackup?.link === link) return !!core.karaokeBackup.cancel || !!core.karaokeBackup.url;

  const backup: KaraokeBackup = { link };
  core.karaokeBackup = backup;
  const browser = core.browser;
  const navigation = browser?.navigation;
  const urls = [
    `https://fsn1.your-objectstorage.com/ksync/videos/${id}.mp4`,
    `https://ksync.arcanescripts.com/video/redir-id/${id}`,
    `https://videos.karaokecentral.com/${id}.mp4`
  ];
  const probes: HTMLVideoElement[] = [];
  let pending = urls.length;
  const timer = setTimeout(() => finish(), 4500);
  backup.cancel = () => {
    clearTimeout(timer);
    backup.cancel = undefined;
    for (const video of probes) {
      video.onloadedmetadata = video.onerror = null;
      video.removeAttribute('src');
      video.load();
    }
  };
  function finish(url?: string): void {
    if (!backup.cancel) return;
    backup.cancel();
    if (core.destroyed || core.blocked || !core.screenReady || core.browser !== browser || browser?.navigation !== navigation || core.nativeScreen ||
        !core.isKaraoke || core.previewVideo || core.screenLink() !== link) return;
    if (!url) {
      core.browserYouTubeStuck(link, options);
      return;
    }
    backup.url = url;
    core.notice("YouTube couldn't play this song. Trying a karaoke copy on your screen only.");
    core.updateScreen();
  }
  for (const url of urls) {
    const video = document.createElement('video');
    probes.push(video);
    video.preload = 'metadata';
    video.muted = true;
    video.onerror = video.onloadedmetadata = () => {
      video.onerror = video.onloadedmetadata = null;
      if (!video.error && video.videoWidth > 0 && Number.isFinite(video.duration) && video.duration > 0) finish(url);
      else if (--pending === 0) finish();
    };
    video.src = url;
  }
  return true;
}
