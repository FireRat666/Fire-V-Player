// The More view as it is now: its switches, dropdowns and host controls.

import { RESOLUTION_SLOW } from './constants';
import { controlLevels, lyricsSong, modeName, ytVideoNow } from './actions';
import { setOnOff } from './elements';
import type { DropdownChoice, PlayerStateData, YouTubeTrackEntry } from './external';
import { setDropdownChoices, setDropdownValue } from './kit';
import { youtubeTracks } from './logs-qr';
import type { ControlLevel, PanelState } from './types';

// The More view: its switches, dropdowns and host controls.
export function renderMore(panel: PanelState, player: PlayerStateData, host: boolean, hasPlaylist: boolean, level: ControlLevel): void {
  // More view: its switches and dropdowns.
  setOnOff(panel, panel.autoSyncBtn, panel.autoSync);
  setOnOff(panel, panel.captionsBtn, panel.core.captions !== false);
  setDropdownValue(panel, panel.lyricsDropdown, panel.core.lyrics || 'auto');
  // The video's own names for its tracks (YouTube's), not translated; a dropdown picks by its
  // text, so a name two tracks share gets the track's id too.
  const named = (list: YouTubeTrackEntry[]): DropdownChoice[] =>
    list.map(t => [t.id, list.filter(x => x.name === t.name).length > 1 ? `${t.name} (${t.id})` : t.name, true]);
  const yt = youtubeTracks(panel);
  panel.ytChoicesFor = ytVideoNow(panel);
  const sounds = (yt && yt.audioTracks) || [];
  const subs = (yt && yt.captionTracks) || [];
  panel.display(panel.ytAudioOption, sounds.length > 1);
  // On YouTube's own player, captions in YouTube's English translation: that (the default) and
  // the track itself are both choices, even when the video has just the one track.
  // On the world's player, captions that didn't come: offered again (just the captions, not a choice).
  const retry = !!(yt && !yt.embed && subs.length >= 1 && yt.caption != null && panel.core.youtubeCaptionsMissing());
  const retryChoice: DropdownChoice[] = retry ? [['retry', 'Try loading the captions again']] : [];
  // With captions off, a video's only track is a choice too (choosing it turns them on); with
  // them on, it's the one shown, so there's nothing to choose.
  const ccOff = panel.core.captions === false;
  // The same when it isn't the one shown (none is), captions on or off.
  const shown = !ccOff && !!yt && yt.caption != null && subs.length === 1 && yt.caption === subs[0].id;
  const subChoices: DropdownChoice[] | null =
    yt && yt.translated && subs.length
      ? ([['', 'English (translated)']] as DropdownChoice[]).concat(named(subs))
      : subs.length > 1 || retry
        ? named(subs).concat(retryChoice)
        : subs.length === 1 && !shown
          ? named(subs)
          : null;
  panel.display(panel.ytCaptionOption, !!subChoices);
  if (sounds.length > 1 && panel.ytAudioDropdown && yt) {
    setDropdownChoices(panel, panel.ytAudioDropdown, named(sounds));
    setDropdownValue(panel, panel.ytAudioDropdown, yt.audio);
  }
  if (subChoices && panel.ytCaptionDropdown && yt) {
    setDropdownChoices(panel, panel.ytCaptionDropdown, subChoices);
    // None shown while captions are off, so choosing the one shown before is a change.
    setDropdownValue(panel, panel.ytCaptionDropdown, ccOff ? null : yt.caption);
  }
  if (panel.handBtn) panel.setText(panel.handBtn, `☚ ${panel.core.handPlaceLabel()}`);
  setOnOff(panel, panel.fadeToggle, panel.core.fadeOn());
  if (panel.audioDropdown) setDropdownValue(panel, panel.audioDropdown, panel.core.audioMode());
  if (panel.resolutionDropdown) {
    const [dw, dh] = [panel.core.defaultResolution(), Math.round((panel.core.defaultResolution() * 9) / 16)];
    const widths = panel.core.screenResolutionChoices();
    // Only where 4K can be picked (or is the world's own): a standalone headset stops below it.
    panel.display(panel.resolutionNote, Math.max(dw, ...widths) >= RESOLUTION_SLOW);
    const opts: DropdownChoice[] = ([['default', `${panel.tr('Default')} (${dw} × ${dh})`, true]] as DropdownChoice[]).concat(
      widths.map(w => [String(w), `${w} × ${Math.round((w * 9) / 16)}`, true] as DropdownChoice)
    );
    setDropdownChoices(panel, panel.resolutionDropdown, opts);
    // A saved width that is now the world's default is the Default choice (it isn't in the list).
    const w = panel.core.viewerResolution;
    setDropdownValue(panel, panel.resolutionDropdown, w && w !== dw ? String(w) : 'default');
  }

  // Look & language
  if (panel.languageDropdown && panel.i18n) setDropdownValue(panel, panel.languageDropdown, panel.i18n.lang);
  setDropdownValue(panel, panel.themeDropdown, panel.theme);
  setDropdownValue(panel, panel.accentDropdown, panel.accent);

  // Space admins only, but shown to everyone
  {
    const def = panel.core.defaultMode || (panel.karaoke ? 'karaoke' : 'playlist');
    const override = panel.core.modeOverride;
    const from = panel.tr(override ? 'set by a space admin' : 'the snippet default');
    panel.setText(
      panel.modeLabel,
      panel.tr('Mode: {mode} ({from})', { mode: panel.tr(modeName(panel.karaoke ? 'karaoke' : 'playlist')), from })
    );
    panel.setText(panel.modeSwitchBtn, panel.tr('Switch to {mode}', { mode: panel.tr(panel.karaoke ? 'Playlist' : 'Karaoke') }));
    panel.display(panel.modeDefaultBtn, !!override);
    panel.setText(panel.modeDefaultBtn, panel.tr('Use Snippet Default ({mode})', { mode: panel.tr(modeName(def)) }));
  }

  // Who controls the player: the chosen card is in its colour with a white edge, the others grey.
  panel.setText(
    panel.controlHostLabel,
    player.host
      ? `♛ ${host ? panel.tr('You are the host') : panel.tr('Host: {name}', { name: player.host.name || panel.tr('Someone') })}`
      : panel.tr('Connecting...'),
    true
  );
  const takeOverShown = !host && !!player.host && !!player.canTakeOver;
  panel.display(panel.takeOverBtn, takeOverShown);
  // With Take Over on, anyone (an admin too) can use that instead.
  panel.display(panel.adminTakeOverBtn, !host && !takeOverShown);
  // The colours again, as the accent may have changed.
  const levelColours = Object.fromEntries(controlLevels(panel).map(l => [l[0], l[2]])) as Record<ControlLevel, string>;
  for (const [lvl, c] of Object.entries(panel.controlCards || {})) {
    if (!c) continue;
    const key = lvl as ControlLevel;
    const on = key === level;
    panel.setStyle(c.card, 'backgroundColor', on ? levelColours[key] : 'rgb(50, 50, 56)');
    panel.setStyle(c.card, 'borderColor', on ? '#ffffff' : 'rgba(0,0,0,0)');
  }
  for (const [lvl, chip] of Object.entries(panel.infoLevelChips || {})) {
    if (chip) panel.setStyle(chip, 'backgroundColor', levelColours[lvl as ControlLevel]);
  }
  panel.setText(
    panel.controlNote,
    host
      ? 'Press one to change it. It shows on the padlock at the top for everyone.'
      : player.canTakeOver
        ? 'Only the host can change this. Press Take Over to become the host.'
        : 'Only the host can change this. A space admin can press Admin Take Over to become the host.'
  );

  // Host controls
  panel.display(panel.hostSection, host);
  panel.display(panel.lyricsSection, !!lyricsSong(panel));
  // Karaoke's words to add are for YouTube: BeatSaver's songs don't have them in their names.
  (panel.searchOptionChips || []).forEach(chip => panel.display(chip, panel.searchSource === 'youtube'));
  if (panel.karaoke) {
    setOnOff(panel, panel.autoAdvanceBtn, !!player.autoAdvance);
  } else {
    setOnOff(panel, panel.votingBtn, !!player.canVote);
    panel.display(panel.clearBtn, host && hasPlaylist);
    panel.display(panel.shuffleBtn, host && hasPlaylist);
    panel.display(panel.savePlaylistBtn, host && hasPlaylist);
    panel.display(panel.savePlaylistNote, host && hasPlaylist);
    panel.display(panel.loadDefaultBtn, host && !hasPlaylist && !!panel.core.params.playlist);
  }
}
