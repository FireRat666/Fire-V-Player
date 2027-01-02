// What plays now: its title, progress bar and controls.

import { changeTrack, goLive, isHost, liveRange, send, stopPreview, toggleRepeat, trackLength } from './actions';
import { PROGRESS_SPARE, TIME_WIDTH } from './constants';
import { button, div, label } from './elements';
import type { BSStyleMap, BSUIMouseEvent, PanelElement } from './external';
import { kitSlider } from './kit';
import { timeCode } from './math';
import { livePercent, progressWidth, setTimeText, updateTime } from './render';
import type { PanelState } from './types';
import { GREY } from './build-common';
import type { RowBuilder } from './build-common';
import { tip, TIPS } from './tips';

// The host can click the progress bar, or press on it and drag, to move everyone to that point.
// While dragging, the bar and time show where it will go; letting go (or leaving the bar) seeks.
export function addProgressSeek(panel: PanelState, el: PanelElement): void {
  if (typeof el.OnMouseDown !== 'function') return; // an SDK without mouse events
  const canSeek = (): boolean => {
    const p = panel.core.player;
    return !panel.core.blocked && isHost(panel) && !!p && !!p.playlist && p.playlist.length > 0 && trackLength(panel) > 0;
  };
  // The song the drag began on: if another starts meanwhile, the drag is dropped, as its time
  // was for the old song. The play count catches the same song starting again (a restart, a
  // one-song playlist looping, the next singer picking the same song).
  const song = (): string | null => {
    const p = panel.core.player;
    const v = p && p.playlist && typeof p.currentTrack === 'number' ? p.playlist[p.currentTrack] : undefined;
    return v ? `${panel.trackPlays || 0}|${p!.currentTrack}|${v.link}` : null;
  };
  const stillOn = (): boolean => canSeek() && song() === panel.dragSong;
  const cancel = (): void => {
    panel.dragSeek = null;
    updateTime(panel);
  };
  // A live video's bar is its last 12 hours (or less), up to the live point (see core.liveRange).
  const at = (e?: BSUIMouseEvent): number => {
    const x = e && Number.isFinite(e.clientX) ? (e.clientX as number) : 0;
    const f = Math.min(1, Math.max(0, x / progressWidth(panel)));
    const range = liveRange(panel);
    if (range) return range.start + f * (range.end - range.start);
    const d = trackLength(panel);
    return Math.min(f * d, Math.max(0, d - 1)); // the very end would end the song
  };
  const show = (t: number): void => {
    const range = liveRange(panel);
    if (range) {
      setTimeText(panel, panel.core.liveTimeText(t, range, s => timeCode(s)));
      panel.setStyle(panel.progInner, 'width', `${livePercent(t, range)}%`);
      return;
    }
    const d = trackLength(panel);
    setTimeText(panel, `${timeCode(t)} / ${timeCode(d)}`);
    panel.setStyle(panel.progInner, 'width', `${Math.round((t / d) * 200) / 2}%`);
  };
  const finish = (): void => {
    if (panel.dragSeek == null) return;
    const t = panel.dragSeek;
    if (!stillOn()) {
      cancel();
      return;
    }
    panel.dragSeek = null;
    const range = liveRange(panel);
    if (range && panel.core.atLivePoint(t, range)) {
      goLive(panel);
      return;
    } // its end: the live point as it is then
    send(panel, Commands.SET_TIME, t);
    panel.setStatus(range ? `Going to ${timeCode(range.end - t)} before live` : `Seeking to ${timeCode(t)}`);
  };
  el.OnMouseDown(e => {
    if (e && e.button) return; // the main button / trigger only
    if (!canSeek()) {
      if (!panel.core.blocked && !isHost(panel)) panel.setStatus('Only the host can seek.');
      return;
    }
    panel.dragSong = song();
    panel.dragSeek = at(e);
    show(panel.dragSeek);
  });
  if (el.OnMouseMove) {
    el.OnMouseMove(e => {
      if (panel.dragSeek == null) return;
      if (!stillOn()) {
        cancel();
        return;
      }
      panel.dragSeek = at(e);
      show(panel.dragSeek);
    });
  }
  if (el.OnMouseUp) {
    el.OnMouseUp(e => {
      if (panel.dragSeek != null && stillOn()) panel.dragSeek = at(e);
      finish();
    });
  }
  if (el.OnMouseLeave) {
    el.OnMouseLeave(() => finish());
  }
}

// What plays now, its progress bar, and the playback and volume controls.
export async function buildNowPlaying(panel: PanelState, rootEl: PanelElement, row: RowBuilder): Promise<void> {
  // Now playing
  const nowCard = (panel.nowCard = await div(panel, rootEl, {
    display: 'flex',
    flexDirection: 'column',
    flexShrink: 0,
    backgroundColor: '#23232d',
    borderRadius: '14px',
    paddingLeft: '14px',
    paddingRight: '14px',
    paddingTop: '10px',
    paddingBottom: '12px',
    marginTop: '8px'
  }));
  panel.nowTitle = await label(panel, nowCard, 'Connecting...', {
    fontSize: '26px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });
  // The song a radio station says it's playing, for the stations that say (see the server's tickNowPlaying).
  panel.nowSong = await label(panel, nowCard, '', {
    fontSize: '22px',
    color: '#b3e5fc',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    marginTop: '2px',
    display: 'none'
  });
  const progRow = await div(panel, nowCard, { display: 'flex', flexDirection: 'row', alignItems: 'center', marginTop: '4px' });
  panel.timeLabel = await label(panel, progRow, '', {
    fontSize: '20px',
    color: '#cccccc',
    width: `${TIME_WIDTH}px`,
    flexShrink: 0,
    whiteSpace: 'nowrap'
  });
  // The bar has a fixed width, as a mouse event only says where it is inside the element
  // (the panel is always W pixels wide). The taller clear box around it is easier to hit.
  const progHit = (panel.progHit = await div(panel, progRow, {
    width: `${panel.W - PROGRESS_SPARE}px`,
    height: '36px',
    flexShrink: 0,
    marginLeft: '10px',
    display: 'flex',
    flexDirection: 'column',
    justifyContent: 'center'
  }));
  // The kit's progress bar. Its fill is set through setStyle's 'width' (see setStyle).
  const bar = panel.ui!.CreateKitProgressBar(progHit);
  bar.size = 'md';
  bar.tone = 'accent';
  bar.SetStyles({ flexShrink: 0 });
  panel.progInner = { fvpProgress: bar };
  addProgressSeek(panel, progHit);

  // Playback + volume controls
  // Symbols instead of words, so they read in any language (the Info view has a legend).
  const controls = (panel.controlsRow = await row(rootEl, { marginTop: '6px' }));
  const sym = { minWidth: '64px', kitSize: 'lg', kitIconSize: 'lg', marginRight: '6px' };
  const symBtn = (text: string, fn: () => void, styles?: BSStyleMap) => button(panel, controls, text, fn, Object.assign({}, sym, styles || {}));
  panel.prevTrackBtn = tip(panel, await symBtn('|◀', () => changeTrack(panel, -1)), TIPS.previous);
  if (panel.karaoke) {
    // The host or the person singing can start the song again or stop it.
    panel.restartBtn = tip(panel, await symBtn('|◀', () => {
      stopPreview(panel, true);
      send(panel, Commands.RESTART_SONG);
    }), TIPS.restart);
  }
  panel.rewBtn = tip(panel, await symBtn('◀◀', () => panel.core.back()), () => (isHost(panel) && !panel.karaoke ? TIPS.backAll : TIPS.backMe));
  panel.pauseBtn = tip(panel, await symBtn('❚❚', () => { send(panel, Commands.TOGGLE_PAUSE); }), () => (panel.core.player && panel.core.player.paused ? TIPS.play : TIPS.pause));
  panel.ffBtn = tip(panel, await symBtn('▶▶', () => panel.core.forward()), () => (isHost(panel) && !panel.karaoke ? TIPS.forwardAll : TIPS.forwardMe));
  panel.nextTrackBtn = tip(panel, await symBtn('▶|', () => changeTrack(panel, 1)), TIPS.next);
  if (panel.karaoke) {
    panel.stopBtn = tip(panel, await symBtn(
      '■',
      () => {
        stopPreview(panel, true);
        send(panel, Commands.STOP);
      },
      { backgroundColor: '#c62828' }
    ), TIPS.stop);
  }
  // Rebuilds only this viewer's screen, for a video that froze or didn't load for them.
  tip(panel, await symBtn('↻', () => panel.core.reloadScreen(), { backgroundColor: '#5d4037' }), TIPS.reload);
  if (!panel.karaoke) {
    // The playing video again when it ends, for everyone, until it's pressed again (the host's).
    panel.repeatBtn = tip(panel, await symBtn('@fvp:repeat-one', () => toggleRepeat(panel), { display: 'none' }), () => (panel.core.player && panel.core.player.repeat ? TIPS.repeatOff : TIPS.repeat));
  }
  // A live video only: everyone to its live point (see goLive).
  panel.goLiveBtn = tip(panel, await symBtn('Go Live', () => goLive(panel), { backgroundColor: '#c62828', display: 'none' }), TIPS.goLive);
  await div(panel, controls, { flexGrow: 1 });
  // This viewer's volume.
  const vol = { backgroundColor: GREY, kitSize: 'lg', kitIconSize: 'lg' };
  tip(panel, await button(panel, controls, '@fvp:volume-down', () => {
    panel.core.volume(false);
    panel.renderSoon();
  }, vol), TIPS.volumeDown);
  panel.volLabel = await label(panel, controls, '', { fontSize: '24px', width: '56px', textAlign: 'center' });
  // A slider between the buttons, with the volume beside it, in place of the number alone (on a
  // client with the kit's slider).
  panel.volSlider = kitSlider(panel, controls, v => panel.core.setOwnVolume(v));
  if (panel.volSlider) panel.display(panel.volLabel, false);
  tip(panel, await button(panel, controls, '@volume-up', () => {
    panel.core.volume(true);
    panel.renderSoon();
  }, vol), TIPS.volumeUp);
  panel.muteBtn = tip(panel, await button(panel, controls, '@volume-off', () => {
    panel.core.mute();
    panel.renderSoon();
  }, vol), () => (panel.core.params.mute === 'true' ? TIPS.unmute : TIPS.mute));
}
