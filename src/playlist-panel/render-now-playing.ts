// The header, what plays now, its time and its controls.

import { currentSinger, liveRange, lyricsSong, trackLength } from './actions';
import { PROGRESS_SPARE, TIME_WIDTH } from './constants';
import { changed } from './elements';
import type { LiveRange, PlayerStateData, VideoItem } from './external';
import { kitVariant } from './kit';
import { timeCode } from './math';
import type { ControlLevel, PanelState } from './types';

// ---------------------------------------------------------------- render

// The time beside the progress bar. A long one ("2089:00:17 / 2089:00:17 LIVE") would run under
// the bar, so the label is made wide enough for it and the bar that much narrower. Unity has no
// way to measure text, so it goes by characters: about 11 px each at 20 px.
export function setTimeText(panel: PanelState, text: string): void {
  panel.setText(panel.timeLabel, text);
  const width = Math.min(380, Math.max(TIME_WIDTH, Math.ceil(text.length * 11)));
  if (width === (panel.timeWidth || TIME_WIDTH)) return;
  panel.timeWidth = width;
  panel.setStyle(panel.timeLabel, 'width', `${width}px`);
  if (panel.progHit) panel.setStyle(panel.progHit, 'width', `${progressWidth(panel)}px`);
}
export function progressWidth(panel: PanelState): number {
  return panel.W - PROGRESS_SPARE - ((panel.timeWidth || TIME_WIDTH) - TIME_WIDTH);
}
export function updateTime(panel: PanelState): void {
  if (!panel.built || panel.dragSeek != null) return; // a drag on the bar shows its own time
  const p = panel.core.player;
  if (!p || !p.playlist || !p.playlist.length) {
    panel.display(panel.goLiveBtn, false);
    setTimeText(panel, '');
    panel.setStyle(panel.progInner, 'width', '0%');
    return;
  }
  const duration = trackLength(panel);
  const range = liveRange(panel);
  if (panel.seekLabel) panel.setText(panel.seekLabel, range ? 'Go back from live (everyone):' : 'Go to (everyone):');
  if (!(duration > 0)) {
    // No known length (some files): just how far in it is.
    const t = Math.max(0, p.paused ? p.currentTime || 0 : Date.now() / 1000 - panel.clockSkew - (p.lastStartTime || 0));
    panel.display(panel.goLiveBtn, false);
    setTimeText(panel, `${timeCode(t)} / --:--`);
    panel.setStyle(panel.progInner, 'width', '0%');
    return;
  }
  let t = p.paused ? p.currentTime || 0 : Date.now() / 1000 - panel.clockSkew - (p.lastStartTime || 0);
  t = Math.max(0, Math.min(t, duration));
  // A live video's bar is the part a seek can reach, up to its live point, which moves on with
  // it; the time is how far behind that it is.
  panel.display(panel.goLiveBtn, !!range);
  if (range) {
    const live = panel.core.atLivePoint(t, range);
    panel.setText(panel.goLiveBtn, live ? 'LIVE' : 'Go Live');
    panel.setStyle(panel.goLiveBtn, 'backgroundColor', live ? '#5d2a2a' : '#c62828');
    setTimeText(panel, panel.core.liveTimeText(t, range, s => timeCode(s)));
    panel.setStyle(panel.progInner, 'width', `${livePercent(t, range)}%`);
    return;
  }
  setTimeText(panel, `${timeCode(t)} / ${timeCode(duration)}`);
  const pct = Math.round((t / duration) * 200) / 2; // half-percent steps
  panel.setStyle(panel.progInner, 'width', `${pct}%`);
}

// How far along a live video's bar a time is (see core.liveRange), in half-percent steps.
export function livePercent(t: number, range: LiveRange): number {
  const span = range.end - range.start;
  const f = span > 0 ? (Math.min(range.end, Math.max(range.start, t)) - range.start) / span : 1;
  return Math.round(f * 200) / 2;
}

// The header: the host and who may control the player, and the page or version beside the name.
export function renderHeader(panel: PanelState, player: PlayerStateData, host: boolean, level: ControlLevel): void {
  const hostName = player.host ? (host ? panel.tr('You') : player.host.name || panel.tr('Someone')) : '';
  // A padlock and the host's name, in the look for who may control the player.
  panel.setText(panel.hostChip, player.host ? `@${level === 'host' ? 'lock' : 'lock-open'} ${hostName}` : `@lock ${panel.tr('Connecting...')}`, true);
  // Red while anyone can take over, so it's plain to see.
  if (panel.hostChip) {
    kitVariant(panel, panel.hostChip, !player.host ? 'secondary' : level === 'host' ? 'primary' : level === 'everyone' ? 'warning' : 'danger');
  }
  if (panel.view === 'lyrics' && !lyricsSong(panel)) panel.view = 'main'; // the song's over, or not theirs to change now
  const version = panel.core.serverVersion || '';
  const pageName = panel.view === 'more' ? 'Settings' : panel.view === 'info' ? 'How to use it' : panel.view === 'lyrics' ? 'Pick lyrics' : '';
  panel.setText(panel.titleLabel, pageName || !panel.karaoke ? 'Fire-V-Player' : 'Fire-V-Player Karaoke');
  if (pageName) panel.setText(panel.versionLabel, panel.tr(pageName).toLocaleUpperCase(), true);
  else panel.setText(panel.versionLabel, version ? `v${version.split(' ')[0]}` : '');
  panel.setStyle(panel.versionLabel, 'fontSize', pageName ? '28px' : '18px');
  panel.setStyle(panel.versionLabel, 'fontWeight', pageName ? 'bold' : 'normal');
  panel.setStyle(panel.versionLabel, 'color', pageName ? '#80deea' : '#888888');
  panel.setText(panel.infoVersionLabel, version ? panel.tr('Version {version}', { version }) : '');
}

// What plays now, and the controls this viewer has for it.
export function renderNowPlaying(panel: PanelState, player: PlayerStateData, playlist: VideoItem[], current: VideoItem | undefined, host: boolean, hasPlaylist: boolean): void {
  const idle = panel.tr(player.host ? (panel.karaoke ? 'Nobody is singing' : 'Nothing playing') : 'Connecting...');
  let nowText: string = current ? current.title || '' : idle;
  if (current && panel.karaoke) {
    nowText = panel.tr('Now singing: {song}', {
      song: `${current.user && current.user.name ? current.user.name + ' - ' : ''}${current.title}`
    });
  }
  panel.setText(panel.nowTitle, nowText, true);
  const np = panel.core.nowPlaying;
  const song = current && np && np.link === current.link && np.start === player.lastStartTime && !panel.karaoke ? np.text : '';
  panel.display(panel.nowSong, !!song);
  if (song) panel.setText(panel.nowSong, `♪ ${panel.tr('On air: {song}', { song })}`, true);
  updateTime(panel);

  // Controls
  panel.display(panel.prevTrackBtn, !panel.karaoke && host && playlist.length > 1);
  // With voting on, Next ends the current song (see changeTrack), so it works on the last one too.
  panel.display(panel.nextTrackBtn, !panel.karaoke && host && playlist.length > (player.canVote ? 0 : 1));
  if (panel.karaoke) {
    const singer = currentSinger(panel);
    const canControlSong = hasPlaylist && (host || !!(singer && window.user && singer.id === window.user.id));
    panel.display(panel.restartBtn, canControlSong);
    panel.display(panel.stopBtn, canControlSong);
  }
  panel.display(panel.pauseBtn, host && hasPlaylist);
  panel.setText(panel.pauseBtn, player.paused ? '▶' : '❚❚');
  // Both are the main button's look: red reads as stop.
  panel.setStyle(panel.pauseBtn, 'backgroundColor', '#2e7d32');
  // A live video has no end to start again from. Repeat already on stays in reach, to turn it off.
  panel.display(panel.repeatBtn, host && hasPlaylist && (!!player.repeat || !(current && current.live)));
  panel.setStyle(panel.repeatBtn, 'backgroundColor', player.repeat ? '#2e7d32' : '#455a64');
  panel.display(panel.rewBtn, hasPlaylist);
  panel.display(panel.ffBtn, hasPlaylist);
  const muted = panel.core.params.mute === 'true';
  panel.setText(panel.volLabel, `${panel.core.params.volume}`);
  if (panel.volSlider && changed(panel, panel.volSlider, 'value', panel.core.params.volume)) {
    try {
      panel.volSlider.value = panel.core.params.volume;
    } catch (e) {}
  }
  // The mute button keeps its crossed-out speaker (volume up is the button beside it), red while
  // muted.
  panel.setStyle(panel.muteBtn, 'backgroundColor', muted ? '#c62828' : '#455a64');
}
