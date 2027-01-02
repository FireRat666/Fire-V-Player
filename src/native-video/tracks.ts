// YouTube sound & caption lookup choices, sound trial rollback, and one-more-go retry.

import type { YouTubeTrackChoice } from '../shared';
import type { NativeScreenState } from './types';

// The viewer's choice of sound and captions for this video (core.youtubeTrackChoice), or none
// beside a core.js kept from an older build that doesn't have it (see base-player.js).
export function trackChoice(s: NativeScreenState): YouTubeTrackChoice {
  return typeof s.core.youtubeTrackChoice === 'function' ? s.core.youtubeTrackChoice(s.youtubeId!) : {};
}

// The sound and captions this screen's lookup asks for: the viewer's choice, but the sound of a
// one more go (retryEarlierSound) once.
export function lookupChoice(s: NativeScreenState): YouTubeTrackChoice {
  const choice = s.trackChoice();
  if (s.audioOnce != null) choice.audio = s.audioOnce;
  return choice;
}

// A sound being tried that didn't load or start: the one before it is theirs again, and the
// world's player has one more go with it, from where it is (core.rebuildNativeScreen). Once:
// the screen made again has no sound being tried. False when there's none (or it's settled).
export function retryEarlierSound(s: NativeScreenState): boolean {
  if (
    !s.soundTrial ||
    s.soundSettled ||
    s.core.nativeScreen !== s ||
    typeof s.core.rebuildNativeScreen !== 'function'
  ) {
    return false;
  }
  console.warn("[NativeScreen] The sound being tried didn't play, so the one before it gets another go.");
  const trial = s.soundTrial;
  s.soundFailed();
  if (!s.core.ytSoundNoticed) s.core.ytSoundNoticed = new Map();
  s.core.ytSoundNoticed.set(s.youtubeId!, trial.was); // told already (soundFailed)
  while (s.core.ytSoundNoticed.size > 50) {
    const oldest = s.core.ytSoundNoticed.keys().next().value;
    if (oldest !== undefined) s.core.ytSoundNoticed.delete(oldest);
  }
  // The sound that played before (not necessarily the viewer's kept choice), for the new screen's lookup only.
  s.core.rebuildNativeScreen(trial.playing || '', true);
  return true;
}

// A sound this viewer just chose didn't play here: the one that did is theirs again.
export function soundFailed(s: NativeScreenState): void {
  if (s.youtubeId && !s.soundSettled) {
    s.soundSettled = true;
    if (typeof s.core.youtubeSoundSettled === 'function') {
      s.core.youtubeSoundSettled(s.youtubeId, false, s.soundTrial);
    }
  }
}
