// The page of lyrics that fit the playing song, to pick the right ones for everyone when it shows
// another song's (see Commands.SET_LYRICS). For whoever may change them (see canSetLyrics).

import { lyricsSong, setLyrics, setView } from './actions';
import { button, div, label, scrollColumn } from './elements';
import type { LyricsOption, VideoItem } from './external';
import { timeCode } from './math';
import type { PanelState } from './types';
import { tip, TIPS } from './tips';

/** How long an answer is waited for before it's said to have failed. */
const LIST_WAIT_MS = 30000;

/** Opens the page, and asks for the playing song's lyrics. */
export async function openLyricsList(panel: PanelState): Promise<void> {
  if (!lyricsSong(panel)) return;
  setView(panel, 'lyrics');
  if (!panel.lyricsListMade) {
    panel.lyricsListMade = true; // now, so a second press meanwhile doesn't make another
    const col = await scrollColumn(panel, panel.lyricsView!);
    panel.lyricsListNote = await label(panel, col, '', { fontSize: '20px', whiteSpace: 'normal', marginBottom: '8px' });
    panel.lyricsListCol = col;
    if (panel.destroyed) return;
  }
  panel.lyricsListFor = null; // asked again each time it's opened
  panel.render();
}

function ask(panel: PanelState, link: string): void {
  panel.lyricsListFor = link;
  panel.lyricsOptions = null;
  panel.lyricsListError = '';
  setLyrics(panel, { list: true });
  clearTimeout(panel.lyricsListTimer);
  panel.lyricsListTimer = setTimeout(() => {
    if (panel.lyricsOptions || panel.lyricsListFor !== link) return;
    panel.lyricsOptions = [];
    panel.lyricsListError = "Couldn't get the lyrics. Go back and try again.";
    panel.renderSoon();
  }, LIST_WAIT_MS);
}

/** Takes LYRICS_LIST. */
export async function onLyricsList(panel: PanelState, data: { link?: string; list?: LyricsOption[]; error?: string } | undefined): Promise<void> {
  if (!data || !data.link || data.link !== panel.lyricsListFor || !panel.lyricsListCol) return;
  clearTimeout(panel.lyricsListTimer);
  const list = Array.isArray(data.list) ? data.list : [];
  const rows = (panel.lyricsRows = panel.lyricsRows || []);
  while (rows.length < list.length) {
    const n = rows.length;
    // Taken before it's made, so an answer that comes meanwhile doesn't make it twice.
    const slot: (typeof rows)[number] = {};
    rows.push(slot);
    slot.row = tip(panel, await button(panel, panel.lyricsListCol, '', () => {
      const pick = (panel.lyricsOptions || [])[n];
      if (pick) setLyrics(panel, { id: pick.id });
    }, {
      plain: true,
      display: 'none',
      flexDirection: 'column',
      alignItems: 'stretch',
      flexShrink: 0,
      marginBottom: '6px',
      marginLeft: '0px',
      marginRight: '0px',
      paddingLeft: '14px',
      paddingRight: '14px',
      paddingTop: '8px',
      paddingBottom: '8px',
      backgroundColor: 'rgb(50, 50, 56)',
      borderRadius: '14px',
      borderWidth: '3px',
      borderColor: 'rgba(0,0,0,0)'
    }), TIPS.useLyrics);
    const line = { whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left' };
    slot.name = await label(panel, slot.row, '', { ...line, fontSize: '21px' });
    slot.about = await label(panel, slot.row, '', { ...line, fontSize: '17px', color: '#b0b4c0', marginTop: '2px' });
    if (panel.destroyed) return;
  }
  if (data.link !== panel.lyricsListFor) return; // another song's by now
  panel.lyricsOptions = list;
  panel.lyricsListError = data.error || '';
  panel.renderSoon();
}

/** Fills the page for the playing song, or the one this viewer previews, asking again when it's another. Goes back once the song isn't this viewer's to change. */
export function showLyricsList(panel: PanelState, current: VideoItem | undefined): void {
  if (panel.view !== 'lyrics' || !panel.lyricsListCol || !current) return;
  if (panel.lyricsListFor !== current.link) ask(panel, current.link);
  const list = panel.lyricsOptions;
  panel.setText(
    panel.lyricsListNote,
    !list
      ? 'Looking for lyrics...'
      : !list.length
        ? panel.lyricsListError || 'No timed lyrics were found for this song.'
        : current.duration
          ? panel.tr('Pick the lyrics everyone sees. This video is {length} long.', { length: timeCode(current.duration / 1000) })
          : 'Pick the lyrics everyone sees.'
  );
  // The ones showing: picked, or the best match.
  const picked = current.lyrics && current.lyrics.id;
  const shown = list && (list.some(o => o.id === picked) || !list.length ? picked : list[0].id);
  (panel.lyricsRows || []).forEach((slot, n) => {
    const o = list && list[n];
    panel.display(slot.row, !!o);
    if (!o) return;
    panel.setText(slot.name, o.artist ? `${o.artist} - ${o.track}` : o.track, true);
    panel.setText(slot.about, [o.duration ? timeCode(o.duration) : '', o.from, `"${o.first}"`].filter(Boolean).join('  ·  '), true);
    panel.setStyle(slot.row, 'borderColor', o.id === shown ? '#ab47bc' : 'rgba(0,0,0,0)');
  });
}
