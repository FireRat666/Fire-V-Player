// The More view: the settings and the host controls.

import {
  addLink,
  adminTakeOver,
  controlLevels,
  controlText,
  doSeek,
  isHost,
  refresh,
  seekBy,
  send,
  sendMine,
  setControl,
  setLyrics,
  switchMode,
  useDefaultMode,
  ytVideoNow
} from './actions';
import { button, div, label, scrollColumn, sendToggle, textField } from './elements';
import type { BSStyleMap, DropdownChoice, LyricsMode, PanelElement } from './external';
import { fillLookChoices, kitDropdown, kitHeading, kitOption, kitSurface, kitToggle, lockIcon } from './kit';
import { openLyricsList } from './lyrics-list';
import { setLanguage } from './language';
import { youtubeTracks } from './logs-qr';
import { loadDefaultList, saveRoomPlaylist } from './saved-lists';
import { setAccent, setTheme } from './theme';
import type { ControlLevel, PanelState } from './types';
import type { RowBuilder } from './build-common';
import { tip, TIPS } from './tips';

// The More view, as the kit's Settings page: cards with a section heading, and option
// rows with a switch or a dropdown, or buttons where there's something to do rather than set.
export async function buildKitMore(panel: PanelState, rootEl: PanelElement, row: RowBuilder): Promise<void> {
  panel.moreView = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    overflow: 'hidden',
    marginTop: '6px'
  });
  const col = await scrollColumn(panel, panel.moreView);
  const buttons = (parent: PanelElement) => row(parent, { flexWrap: 'wrap', marginTop: '6px' });
  const note = (parent: PanelElement, text: string) =>
    label(panel, parent, text, { fontSize: '16px', color: '#999999', marginTop: '6px', whiteSpace: 'normal' });
  const optionRow = (option: PanelElement, styles?: BSStyleMap) =>
    row(option, Object.assign({ justifyContent: 'flex-end', flexGrow: 1 }, styles || {}));

  // Who controls the player: one choice of three (see controlLevel).
  const control = (panel.controlSection = kitSurface(panel, col));
  kitHeading(panel, control, 'Who controls the player');
  const hostLine = await row(control as PanelElement, { marginTop: '2px' });
  panel.controlHostLabel = await label(panel, hostLine, '', { fontSize: '20px', color: '#ffd54f', marginRight: '12px', flexShrink: 1 });
  panel.takeOverBtn = tip(panel, await button(
    panel,
    hostLine,
    '♛ Take Over',
    () => {
      if (panel.core.player && !isHost(panel)) send(panel, Commands.TAKE_OVER);
    },
    { backgroundColor: '#2e7d32' }
  ), TIPS.takeOver);
  panel.adminTakeOverBtn = tip(panel, await button(panel, hostLine, '♛ Admin Take Over', () => adminTakeOver(panel)), TIPS.adminTakeOver);
  const choices = await row(control as PanelElement, { marginTop: '8px', alignItems: 'stretch' });
  panel.controlCards = {};
  for (const [level, isOpen, color, name] of controlLevels(panel)) {
    const card = tip(panel, await button(panel, choices, '', () => setControl(panel, level as ControlLevel), {
      display: 'flex',
      flexDirection: 'column',
      alignItems: 'flex-start',
      justifyContent: 'flex-start',
      flexGrow: 1,
      flexShrink: 1,
      flexBasis: '0px',
      minWidth: '0px',
      paddingTop: '10px',
      paddingBottom: '10px',
      paddingLeft: '12px',
      paddingRight: '12px',
      marginLeft: '3px',
      marginRight: '3px',
      borderWidth: '3px',
      borderColor: 'rgba(0,0,0,0)',
      borderRadius: '16px',
      plain: true
    }), TIPS.control);
    const top = await row(card, { alignSelf: 'stretch' });
    await lockIcon(panel, top, isOpen, 'md');
    // One line: a longer name in another language is cut rather than wrapped.
    await label(panel, top, name, {
      fontSize: '18px',
      fontWeight: 'bold',
      marginLeft: '8px',
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis',
      flexShrink: 1,
      minWidth: '0px'
    });
    await label(panel, card, controlText(panel, level), {
      fontSize: '17px',
      whiteSpace: 'normal',
      marginTop: '6px',
      color: '#eeeeee',
      textAlign: 'left'
    });
    panel.controlCards[level] = { card, color };
  }
  panel.controlNote = await note(control as PanelElement, '');

  // Host controls (the host only).
  panel.hostSection = kitSurface(panel, col);
  kitHeading(panel, panel.hostSection, 'Host controls');
  if (panel.karaoke) {
    const o = kitOption(panel, panel.hostSection, 'Auto Advance', 'When a song ends, the next singer starts by themselves.');
    panel.autoAdvanceBtn = kitToggle(panel, o, () => sendToggle(panel, panel.autoAdvanceBtn, Commands.TOGGLE_AUTO_ADVANCE, 'autoAdvance'));
  } else {
    const o = kitOption(
      panel,
      panel.hostSection,
      'Voting',
      'Everyone votes videos up or down, the most votes play first, and a video leaves the playlist once it has played'
    );
    panel.votingBtn = kitToggle(panel, o, () => sendToggle(panel, panel.votingBtn, Commands.TOGGLE_VOTE, 'canVote'));
  }
  // Seek: moves everyone. A live video's time is how far back from the live point (see doSeek).
  panel.seekLabel = kitOption(panel, panel.hostSection, 'Go to (everyone):');
  const seekRow = await optionRow(panel.seekLabel);
  panel.seekField = await textField(panel, seekRow, 'e.g. 95 or 1:35', v => {
    panel.seekQuery = v;
  }, () => doSeek(panel));
  panel.seekField.SetStyles({ flexGrow: 1, flexBasis: '120px', width: '120px' });
  tip(panel, await button(panel, seekRow, '▶ Go', () => doSeek(panel), { backgroundColor: '#1565c0' }), TIPS.seek);
  tip(panel, await button(panel, seekRow, '◀◀ 30s', () => seekBy(panel, -30)), TIPS.seekBack);
  tip(panel, await button(panel, seekRow, '30s ▶▶', () => seekBy(panel, 30)), TIPS.seekForward);
  if (!panel.karaoke) {
    const hostRow = await buttons(panel.hostSection as PanelElement);
    panel.clearBtn = tip(panel, await button(panel, hostRow, '✕ Clear Playlist', () => { send(panel, Commands.CLEAR_PLAYLIST); }, { backgroundColor: '#c62828' }), TIPS.clear);
    panel.shuffleBtn = tip(panel, await button(
      panel,
      hostRow,
      '⇄ Shuffle Playlist',
      () => {
        if (!send(panel, Commands.SHUFFLE_PLAYLIST)) panel.setStatus('Not connected to the server. Reconnecting...', 4000);
      },
      { backgroundColor: '#1565c0' }
    ), TIPS.shuffle);
    panel.loadDefaultBtn = tip(panel, await button(
      panel,
      hostRow,
      '↻ Load Default Playlist',
      () => loadDefaultList(panel),
      { backgroundColor: '#2e7d32' }
    ), TIPS.loadDefault);
    panel.savePlaylistBtn = tip(panel, await button(panel, hostRow, '★ Save Playlist for Now', () => saveRoomPlaylist(panel)), TIPS.savePlaylist);
    panel.savePlaylistNote = await note(panel.hostSection as PanelElement, "Saving puts a copy in Lists, for this room only. It's temporary: any host can remove it, and it goes when nobody has used this room for a week.");
  }

  // The playing song's lyrics, for everyone: its singer's in karaoke, otherwise the host's. The
  // singer has the small steps under the playback buttons too (see lyricsBar).
  panel.lyricsSection = kitSurface(panel, col);
  kitHeading(panel, panel.lyricsSection, 'Lyrics (everyone)');
  await note(panel.lyricsSection as PanelElement, "If the words come too early or too late, or they're another song's.");
  panel.lyricsShiftLabel = await label(panel, panel.lyricsSection as PanelElement, '', { fontSize: '20px', marginTop: '6px' });
  const lyricsRow = await buttons(panel.lyricsSection as PanelElement);
  tip(panel, await button(panel, lyricsRow, 'Sooner 2s', () => setLyrics(panel, { shift: -2 })), TIPS.sooner);
  tip(panel, await button(panel, lyricsRow, 'Sooner 0.25s', () => setLyrics(panel, { shift: -0.25 })), TIPS.sooner);
  tip(panel, await button(panel, lyricsRow, 'Later 0.25s', () => setLyrics(panel, { shift: 0.25 })), TIPS.later);
  tip(panel, await button(panel, lyricsRow, 'Later 2s', () => setLyrics(panel, { shift: 2 })), TIPS.later);
  tip(panel, await button(panel, lyricsRow, 'Other lyrics', () => setLyrics(panel, { next: true }), { backgroundColor: '#1565c0' }), TIPS.otherLyrics);
  tip(panel, await button(panel, lyricsRow, 'Pick lyrics', () => { openLyricsList(panel).catch(e => console.warn('[PlaylistPanel] Could not open the list of lyrics:', e)); }, { backgroundColor: '#1565c0' }), TIPS.pickLyrics);
  tip(panel, await button(panel, lyricsRow, 'Reset', () => setLyrics(panel, { reset: true })), TIPS.resetLyrics);

  // Just for you
  const mine = kitSurface(panel, col);
  kitHeading(panel, mine, "Just for you (nobody else's player changes)");
  const mineRow = await buttons(mine as PanelElement);
  tip(panel, await button(panel, mineRow, '↻ Reload Video', () => panel.core.reloadScreen()), TIPS.reload);
  tip(panel, await button(panel, mineRow, '◀◀', () => { sendMine(panel, Commands.LOCAL_SKIP_BACK, Commands.SKIP_BACK); }), TIPS.backMe);
  tip(panel, await button(panel, mineRow, '▶▶', () => { sendMine(panel, Commands.LOCAL_SKIP_FORWARD, Commands.SKIP_FORWARD); }), TIPS.forwardMe);
  tip(panel, await button(panel, mineRow, '↻ Refresh List', () => refresh(panel, true)), TIPS.refreshList);
  panel.autoSyncBtn = kitToggle(panel, kitOption(panel, mine, 'Auto Sync', "Keeps your screen at the room's time."), v => {
    panel.autoSync = v;
    panel.core.autoSync = v; // kept for a video file, which plays without the screen page
    sendMine(panel, Commands.AUTO_SYNC, Commands.AUTO_SYNC, v);
    panel.render();
  });
  panel.captionsBtn = kitToggle(panel, kitOption(panel, mine, 'CC', 'Captions on your screen'), v => {
    panel.core.setCaptions(v);
    panel.render();
  });
  panel.lyricsDropdown = kitDropdown(
    panel,
    kitOption(panel, mine, 'Lyrics', "The song's words on your screen, from LRCLIB / lrcmux"),
    [['auto', 'Karaoke only'], ['on', 'On'], ['off', 'Off']],
    k => {
      if (panel.core.setLyrics) panel.core.setLyrics(k as LyricsMode);
      panel.render();
    },
    { width: '300px' }
  );
  // A YouTube video on the world's video player: which of its sounds (a dubbed video has one for
  // each language) and which captions this viewer gets. Shown only when there's a choice.
  panel.ytAudioOption = kitOption(panel, mine, 'Audio track', 'The language you hear this video in');
  // A pick for the video the dropdown was filled for, not one that has come since.
  const sameVideo = (): boolean => panel.ytChoicesFor === ytVideoNow(panel);
  panel.ytAudioDropdown = kitDropdown(
    panel,
    panel.ytAudioOption,
    [],
    k => {
      if (sameVideo()) panel.core.setYouTubeAudio(k);
      panel.render();
    },
    { width: '300px' }
  );
  panel.ytCaptionOption = kitOption(panel, mine, 'Subtitles', 'The language of the captions on your screen');
  panel.ytCaptionDropdown = kitDropdown(
    panel,
    panel.ytCaptionOption,
    [],
    k => {
      if (sameVideo()) {
        if (k === 'retry') {
          const yt = youtubeTracks(panel);
          if (yt) panel.core.setYouTubeCaptions(yt.caption, true);
        } else {
          panel.core.setYouTubeCaptions(k);
        }
      }
      panel.render();
    },
    { width: '300px' }
  );
  const res = kitOption(panel, mine, 'Resolution', "Your screen's sharpness (resolution)");
  panel.resolutionDropdown = kitDropdown(
    panel,
    res,
    [],
    k => {
      panel.core.setScreenResolution(k === 'default' ? null : Number(k));
      panel.render();
    },
    { width: '300px' }
  );
  panel.resolutionNote = await label(
    panel,
    mine as PanelElement,
    "3840 × 2160 (4K) can make the space run slower for you, mostly with videos that aren't from YouTube.",
    { fontSize: '16px', color: '#ffd54f', marginTop: '2px', marginBottom: '6px', whiteSpace: 'normal', flexShrink: 0, display: 'none' }
  );
  const sound = kitOption(panel, mine, 'Sound', 'Your sound: all round you (2D) or from the screen (3D)');
  panel.audioDropdown = kitDropdown(
    panel,
    sound,
    [['3d', '3D'], ['2d', '2D']],
    k => {
      panel.core.setAudioMode(k);
      panel.render();
    },
    { width: '300px' }
  );
  panel.fadeToggle = kitToggle(panel, kitOption(panel, mine, 'Fade', 'Your sound gets quieter as you walk away, or not'), v => {
    panel.core.setFade(v ? 'on' : 'off');
    panel.render();
  });
  if (panel.core.params['hand-controls'] === 'true') {
    const handOption = kitOption(panel, mine, 'Hand', 'Your hand controls');
    panel.handBtn = tip(panel, await button(panel, await optionRow(handOption), '☚', () => {
      Promise.resolve(panel.core.nextHandPlace())
        .then(() => panel.render())
        .catch(() => {});
    }), TIPS.hand);
  }

  // Look & language: this viewer's panel only.
  const look = kitSurface(panel, col);
  kitHeading(panel, look, 'Look & language');
  if (panel.i18n) {
    panel.languageDropdown = kitDropdown(
      panel,
      kitOption(panel, look, 'Language'),
      FVP_LANGUAGES.map(([k, name]) => [k, name, true] as DropdownChoice),
      k => { setLanguage(panel, k); },
      { width: '300px' }
    );
  }
  panel.themeDropdown = kitDropdown(panel, kitOption(panel, look, 'Theme'), [], k => setTheme(panel, k), { width: '300px' });
  panel.accentDropdown = kitDropdown(panel, kitOption(panel, look, 'Accent'), [], k => setAccent(panel, k), { width: '300px' });
  fillLookChoices(panel);

  // Add by link (in karaoke mode, pasting a link into Search does this)
  if (!panel.karaoke) {
    const linkCard = kitSurface(panel, col);
    kitHeading(panel, linkCard, 'Add by link');
    const linkRow = await row(linkCard as PanelElement, { marginTop: '4px' });
    panel.linkField = await textField(
      panel,
      linkRow,
      'Video link, YouTube playlist, or list of links (.txt, .m3u, Google Doc, Drive folder)',
      v => {
        panel.linkQuery = v;
      },
      () => addLink(panel)
    );
    tip(panel, await button(panel, linkRow, '+ Add', () => addLink(panel), { backgroundColor: '#2e7d32' }), TIPS.addLink);
  }

  // Mode: switches everyone (see Core.switchMode). Shown to everyone; the server refuses anyone
  // who isn't a space admin.
  panel.adminSection = kitSurface(panel, col);
  kitHeading(panel, panel.adminSection, 'Space admins only');
  const adminRow = await row(panel.adminSection as PanelElement, { flexWrap: 'wrap' });
  panel.modeLabel = await label(panel, adminRow, '', { fontSize: '18px', marginRight: '12px' });
  panel.modeSwitchBtn = tip(panel, await button(panel, adminRow, '', () => switchMode(panel)), TIPS.modeSwitch);
  panel.modeDefaultBtn = tip(panel, await button(panel, adminRow, 'Use Snippet Default', () => useDefaultMode(panel)), TIPS.modeDefault);
  await note(
    panel.adminSection as PanelElement,
    'These only work for space admins (the world owner and community moderators). The mode switches everyone in the space. Admin Take Over is under Who controls the player, beside the host.'
  );
}
