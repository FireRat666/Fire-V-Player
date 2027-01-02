// Screen overlays: diagnostic sync HUD (status text & drift/latency graphs),
// karaoke full-screen countdown, and the "Loading..." / failure overlay.

import {
  LARGE_DRIFT_THRESHOLD,
  LOADING_MAX_MS,
  LOADING_SHOW_MS,
  SMALL_DRIFT_THRESHOLD
} from './constants';
import type { PlayerState } from './types';

/**
 * Builds and attaches the in-browser real-time sync diagnostic HUD overlay
 * containing text stats and mini histogram graphs for drift and round-trip latency.
 */
export function setupStatusDisplay(p: PlayerState): void {
  // Main container for the entire status display
  const statusContainer = document.createElement('div');
  statusContainer.id = 'status';
  Object.assign(statusContainer.style, {
    position: 'fixed',
    left: '10px',
    background: 'rgba(0, 0, 0, 0.7)',
    color: 'white',
    padding: '5px 10px',
    borderRadius: '5px',
    fontFamily: 'monospace',
    fontSize: '14px',
    zIndex: '9999',
    display: 'none', // Initially hidden
    flexDirection: 'column',
    gap: '5px'
    // Removed the fixed height to prevent it from extending to the bottom.
  });

  // Text display for current values
  const textDisplay = document.createElement('div');
  textDisplay.id = 'status-text';
  statusContainer.appendChild(textDisplay);

  // Container for the graphs
  const graphsContainer = document.createElement('div');
  Object.assign(graphsContainer.style, {
    display: 'flex',
    gap: '10px',
    flexDirection: 'column' // Stack graphs vertically
  });
  statusContainer.appendChild(graphsContainer);

  // Drift Graph
  const driftGraphContainer = document.createElement('div');
  driftGraphContainer.id = 'drift-graph';
  Object.assign(driftGraphContainer.style, {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '1px',
    borderLeft: '1px solid #888',
    borderBottom: '1px solid #888',
    padding: '2px',
    height: '50px' // Set a fixed height for the graph
  });
  graphsContainer.appendChild(driftGraphContainer);

  // Latency Graph
  const latencyGraphContainer = document.createElement('div');
  latencyGraphContainer.id = 'latency-graph';
  Object.assign(latencyGraphContainer.style, {
    display: 'flex',
    alignItems: 'flex-end',
    gap: '1px',
    borderLeft: '1px solid #888',
    borderBottom: '1px solid #888',
    padding: '2px',
    height: '50px' // Set a fixed height for the graph
  });
  graphsContainer.appendChild(latencyGraphContainer);

  document.body.appendChild(statusContainer);

  // Store references to the elements we'll need to update
  p.statusElement = statusContainer;
  p.statusTextElement = textDisplay;
  p.driftGraphElement = driftGraphContainer;
  p.latencyGraphElement = latencyGraphContainer;
}

/**
 * Updates the diagnostic HUD display with current drift and latency stats,
 * rendering historical bar charts for both.
 */
export function updateGraphDisplay(p: PlayerState, currentDrift: number, currentLatency: number): void {
  // Update the text part of the display
  p.statusTextElement!.innerHTML = `Drift: ${Math.round(currentDrift * 1000)}ms | Latency: ${Math.round(currentLatency * 1000)}ms`;

  // --- Render Drift Graph ---
  p.driftGraphElement!.innerHTML = ''; // Clear previous bars
  p.driftHistory!.forEach(driftMs => {
    const bar = document.createElement('div');
    // Scale the height: 1px per 5ms of drift, capped at 50px.
    const height = Math.min(50, Math.abs(driftMs) * 0.2);
    let color = '#4caf50'; // Green for good sync (<40ms)

    if (Math.abs(driftMs) > SMALL_DRIFT_THRESHOLD * 1000) {
      // Yellow if we are behind, Blue if we are ahead.
      color = driftMs > 0 ? '#ffeb3b' : '#03a9f4';
    }
    if (Math.abs(driftMs) > LARGE_DRIFT_THRESHOLD * 1000) {
      color = '#f44336'; // Red for large drift that will cause a hard seek.
    }
    Object.assign(bar.style, {
      width: '2px',
      height: `${height}px`,
      backgroundColor: color
    });
    p.driftGraphElement!.appendChild(bar);
  });

  // --- Render Latency Graph ---
  p.latencyGraphElement!.innerHTML = ''; // Clear previous bars
  p.latencyHistory!.forEach(latencyMs => {
    const bar = document.createElement('div');
    // Scale the height: 1px per 5ms of latency, capped at 50px.
    const height = Math.min(50, latencyMs * 0.2);
    let color = '#4caf50'; // Green for low latency (<100ms)
    if (latencyMs > 100) color = '#ffeb3b'; // Yellow
    if (latencyMs > 200) color = '#ff9800'; // Orange
    if (latencyMs > 300) color = '#f44336'; // Red
    Object.assign(bar.style, {
      width: '2px',
      height: `${height}px`,
      backgroundColor: color
    });
    p.latencyGraphElement!.appendChild(bar);
  });
}

/**
 * The countdown over the whole screen: who is singing and what, and a number that pops in
 * each second inside a ring that drains. `number` null only builds it (before the first).
 */
export function showCountdown(p: PlayerState, number: number | null, singer?: string | null, title?: string): void {
  let el = p.countdownEl;
  if (!el) {
    if (!document.getElementById('fvp-countdown-style')) {
      const style = document.createElement('style');
      style.id = 'fvp-countdown-style';
      style.textContent = `
            #fvp-countdown { position: fixed; inset: 0; z-index: 99999; display: flex; flex-direction: column;
              align-items: center; justify-content: center; color: #fff; font-family: 'Roboto', sans-serif;
              background: radial-gradient(circle at center, rgba(74,20,140,0.92) 0%, rgba(10,10,25,0.97) 70%);
              opacity: 1; transition: opacity 0.25s ease-out; pointer-events: none; text-align: center; }
            #fvp-countdown.out { opacity: 0; }
            #fvp-countdown .who { font-size: 6vh; font-weight: 700; letter-spacing: 0.04em; color: #ffd54f; text-shadow: 0 0 2vh rgba(255,213,79,0.6); max-width: 90vw; }
            #fvp-countdown .what { font-size: 3.6vh; margin-top: 1vh; opacity: 0.85; max-width: 80vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
            #fvp-countdown .ring { position: relative; width: 44vh; height: 44vh; margin-top: 4vh; display: flex; align-items: center; justify-content: center; }
            #fvp-countdown svg { position: absolute; inset: 0; width: 100%; height: 100%; transform: rotate(-90deg); }
            #fvp-countdown circle { fill: none; stroke-width: 6; }
            #fvp-countdown .track { stroke: rgba(255,255,255,0.15); }
            #fvp-countdown .sweep { stroke: #00e5ff; stroke-linecap: round; stroke-dasharray: 283; }
            #fvp-countdown .sweep.run { animation: fvp-sweep 1s linear; }
            #fvp-countdown .num { font-size: 30vh; font-weight: 900; line-height: 1; text-shadow: 0 0 4vh rgba(0,229,255,0.9), 0 0 10vh rgba(213,0,249,0.7); }
            #fvp-countdown .num.pop { animation: fvp-pop 1s cubic-bezier(.2,1.6,.4,1); }
            #fvp-countdown .ready { font-size: 4vh; margin-top: 3vh; letter-spacing: 0.3em; text-transform: uppercase; opacity: 0.8; }
            @keyframes fvp-pop { 0% { transform: scale(2.4); opacity: 0; } 25% { transform: scale(1); opacity: 1; } 80% { transform: scale(1); opacity: 1; } 100% { transform: scale(0.7); opacity: 0.2; } }
            @keyframes fvp-sweep { from { stroke-dashoffset: 0; } to { stroke-dashoffset: 283; } }`;
      document.head.appendChild(style);
    }
    el = p.countdownEl = document.createElement('div');
    el.id = 'fvp-countdown';
    el.innerHTML =
      '<div class="who"></div><div class="what"></div><div class="ring">' +
      '<svg viewBox="0 0 100 100"><circle class="track" cx="50" cy="50" r="45"></circle><circle class="sweep" cx="50" cy="50" r="45"></circle></svg>' +
      '<div class="num"></div></div><div class="ready">Get ready</div>';
    document.body.appendChild(el);
  }
  clearTimeout(p.countdownHideTimer);
  el.classList.remove('out');
  if (singer !== undefined) el.querySelector('.who')!.textContent = singer ? `Now singing: ${singer}` : '';
  if (title !== undefined) el.querySelector('.what')!.textContent = title || '';
  if (number == null) return;
  const num = el.querySelector('.num') as HTMLElement;
  const sweep = el.querySelector('.sweep')!;
  num.textContent = String(number);
  // Removing and adding the class again restarts the animations for each number.
  num.classList.remove('pop');
  sweep.classList.remove('run');
  void num.offsetWidth;
  num.classList.add('pop');
  sweep.classList.add('run');
}

/**
 * "Loading..." over the screen while a track (or a preview) hasn't played yet, so viewers know
 * it's coming: a stream (a VRCDN .live.ts) can take a while. Not over karaoke's countdown, nor
 * once the track has played (a later stall is YouTube's own spinner). After LOADING_SHOW_MS,
 * so a quick start doesn't flash it.
 */
export function updateLoading(p: PlayerState): void {
  const video = p.previewVideo || p.currentVideo;
  // Only for what should be playing now: the preview, or the room's current track (not a
  // track that has gone from the playlist), and not one YouTube says can never play here.
  const pd = p.playerData;
  const roomTrack = pd && Array.isArray(pd.playlist) && pd.currentTrack !== undefined ? pd.playlist[pd.currentTrack] : null;
  const active = !!(video && video.link) && (p.previewVideo ? true : !!(roomTrack && roomTrack.link === video.link));
  // Why it can't play, while that's still what's loaded (see MediaSwitch's onError): also when
  // it had played before failing (a stream that dropped), until something is loaded again.
  const failure = active && video && p.failure && p.failure.link === video.link ? p.failure : null;
  let want =
    active &&
    !!video &&
    video.link !== p.unplayableLink &&
    !p.countdownEl &&
    !(pd && pd.paused && !p.previewVideo);
  if (want && video && p.player) {
    try {
      if (p.player.getPlayerState() === YT.PlayerState.PLAYING && p.hasTrackLoaded(video)) p.loadedLink = video.link;
    } catch (e) {}
  }
  if (want && video && p.loadedLink === video.link) want = false;
  if (want && video && p.loadingFor !== video.link) {
    p.loadingFor = video.link;
    p.loadingSince = Date.now();
  }
  // Twitch waits for a click on its own player, which this would hide; and past LOADING_MAX_MS
  // something else is wrong, which the player itself may say.
  if (want && video && window.MediaSources && /^twitch/.test((window.MediaSources.detect(video.link) || { type: '' }).type || '')) {
    want = false;
  }
  // Nor over a site's player that waits for the viewer (see MediaSwitch's showPage).
  if (video && p.shownLink === video.link) want = false;
  if (want && (Date.now() - (p.loadingSince || 0) < LOADING_SHOW_MS || Date.now() - (p.loadingSince || 0) > LOADING_MAX_MS)) {
    want = false;
  }
  if (failure) want = true; // from the moment it fails, for as long as it's the track
  let el = p.loadingEl;
  if (!want || !video) {
    if (el) {
      el.remove();
      p.loadingEl = null;
    }
    return;
  }
  if (!el) {
    el = p.loadingEl = document.createElement('div');
    Object.assign(el.style, {
      position: 'fixed',
      inset: '0',
      zIndex: '99990',
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'center',
      justifyContent: 'center',
      background: 'rgba(0, 0, 0, 0.72)',
      color: '#fff',
      fontFamily: "'Roboto', sans-serif",
      pointerEvents: 'none',
      textAlign: 'center'
    });
    el.innerHTML =
      '<div class="head" style="font-size: 9vh; font-weight: 700; letter-spacing: 0.04em">Loading...</div>' +
      '<div class="why" style="display: none; font-size: 5vh; margin-top: 2vh; max-width: 85vw; line-height: 1.3"></div>' +
      '<div class="what" style="font-size: 4vh; margin-top: 2vh; opacity: 0.85; max-width: 85vw; white-space: nowrap; overflow: hidden; text-overflow: ellipsis"></div>';
    document.body.appendChild(el);
  }
  // "Can't play this here", and why, in place of "Loading..." once it has failed.
  const head = el.querySelector('.head') as HTMLElement;
  const why = el.querySelector('.why') as HTMLElement;
  const headText = failure ? "Can't play this here" : 'Loading...';
  if (head.textContent !== headText) head.textContent = headText;
  const whyText = failure ? failure.message : '';
  if (why.textContent !== whyText) why.textContent = whyText;
  why.style.display = failure ? '' : 'none';
  const what = el.querySelector('.what') as HTMLElement;
  const title = video.title || '';
  if (what.textContent !== title) what.textContent = title;
}

/** Fades the countdown out and removes it. */
export function hideCountdown(p: PlayerState): void {
  const el = p.countdownEl;
  if (!el) return;
  p.countdownEl = null;
  el.classList.add('out');
  p.countdownHideTimer = setTimeout(() => el.remove(), 300);
}

/** A new load (of a track or a preview, the same link again too): the "Loading..." counts from now (see updateLoading). */
export function restartLoading(p: PlayerState): void {
  // A fresh try for the stall watch too: never started on this load, even if this link played before.
  if (p.stall) p.stall.playedLink = null;
  p.loadedLink = null;
  p.loadingFor = null;
  p.loadingSince = 0;
}
