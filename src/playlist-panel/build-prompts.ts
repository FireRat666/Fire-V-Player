// The bars that show only when needed, between the controls and the tabs.

import { confirmReplace, dismissReplace, setLyrics, singIt, stopPreview } from './actions';
import { addBrowseOffer, setBrowseOffer, showEpisodes } from './browse';
import { button, div, label } from './elements';
import type { PanelElement } from './external';
import { openLyricsList } from './lyrics-list';
import { answerListPrompt } from './saved-lists';
import type { PanelState } from './types';
import { updateLater, updateNow } from './update';
import { GREY } from './build-common';
import type { RowBuilder } from './build-common';

// The bars that show when needed: a replacement, a preview, the singer's lyrics, a pasted playlist, and Browse's offer.
export async function buildPrompts(panel: PanelState, rootEl: PanelElement, row: RowBuilder): Promise<void> {
  // Replacement suggestion (when a user can't play a video)
  panel.noticeRow = await row(rootEl, {
    marginTop: '6px',
    backgroundColor: '#4e342e',
    borderRadius: '10px',
    paddingLeft: '10px',
    paddingRight: '6px'
  });
  panel.noticeLabel = await label(panel, panel.noticeRow, '', { fontSize: '18px', flexGrow: 1, flexShrink: 1, whiteSpace: 'normal' });
  panel.replaceConfirmBtn = await button(panel, panel.noticeRow, '⇄ Replace', () => confirmReplace(panel), { backgroundColor: '#2e7d32' });
  await button(panel, panel.noticeRow, '✕', () => dismissReplace(panel), { backgroundColor: '#c62828' });

  // The server has a newer build than this page (src/core/update.ts).
  panel.updateRow = await row(rootEl, {
    display: 'none',
    marginTop: '6px',
    backgroundColor: '#1e3a5f',
    borderRadius: '10px',
    paddingLeft: '10px',
    paddingRight: '6px'
  });
  await label(panel, panel.updateRow, 'The player has been updated. Update yours now? You stay in the space, and the video restarts on your screen only.', {
    fontSize: '18px',
    flexGrow: 1,
    flexShrink: 1,
    whiteSpace: 'normal'
  });
  await button(panel, panel.updateRow, 'Update Now', () => { updateNow(panel); }, { backgroundColor: '#2e7d32' });
  await button(panel, panel.updateRow, '✕', () => updateLater(panel), { backgroundColor: '#c62828' });

  // Karaoke preview: plays a searched song on this viewer's screen only, so they can check it has
  // lyrics before adding it. Shown across Search and the other tabs while a preview is running.
  if (panel.karaoke) {
    panel.previewRow = await row(rootEl, {
      display: 'none',
      marginTop: '6px',
      backgroundColor: '#1e3a5f',
      borderRadius: '10px',
      paddingLeft: '10px',
      paddingRight: '6px',
      paddingTop: '4px',
      paddingBottom: '4px'
    });
    panel.previewLabel = await label(panel, panel.previewRow, '', {
      fontSize: '18px',
      flexGrow: 1,
      flexShrink: 1,
      whiteSpace: 'nowrap',
      overflow: 'hidden',
      textOverflow: 'ellipsis'
    });
    await button(panel, panel.previewRow, '◀◀', () => panel.core.back());
    await button(panel, panel.previewRow, '▶▶', () => panel.core.forward());
    panel.previewSingBtn = await button(
      panel,
      panel.previewRow,
      '♪ Sing It',
      () => {
        if (panel.core.previewVideo) singIt(panel, panel.core.previewVideo);
      },
      { backgroundColor: '#2e7d32' }
    );
    await button(panel, panel.previewRow, '■ Stop', () => stopPreview(panel), { backgroundColor: '#c62828' });
  }

  const pickLyrics = (): void => { openLyricsList(panel).catch(e => console.warn('[PlaylistPanel] Could not open the list of lyrics:', e)); };
  // The singer's own bar while they sing a song with lyrics, to put the words in time with it.
  if (panel.karaoke) {
    panel.lyricsBar = await row(rootEl, {
      display: 'none',
      marginTop: '6px',
      backgroundColor: '#1e3a5f',
      borderRadius: '10px',
      paddingLeft: '10px',
      paddingRight: '6px',
      paddingTop: '4px',
      paddingBottom: '4px'
    });
    panel.lyricsBarLabel = await label(panel, panel.lyricsBar, '', { fontSize: '20px', flexGrow: 1, flexShrink: 1 });
    await button(panel, panel.lyricsBar, 'Sooner 0.25s', () => setLyrics(panel, { shift: -0.25 }));
    await button(panel, panel.lyricsBar, 'Later 0.25s', () => setLyrics(panel, { shift: 0.25 }));
    await button(panel, panel.lyricsBar, 'Other lyrics', () => setLyrics(panel, { next: true }), { backgroundColor: '#1565c0' });
    await button(panel, panel.lyricsBar, 'Pick lyrics', pickLyrics, { backgroundColor: '#1565c0' });
    // While previewing, the bigger steps too: the time to get past a video's intro is before singing.
    panel.previewLyricsRow = await row(rootEl, {
      display: 'none',
      marginTop: '2px',
      backgroundColor: '#1e3a5f',
      borderRadius: '10px',
      paddingLeft: '10px',
      paddingRight: '6px',
      paddingTop: '4px',
      paddingBottom: '4px'
    });
    await label(panel, panel.previewLyricsRow, 'Everyone sees them like this when you sing it.', { fontSize: '18px', flexGrow: 1, flexShrink: 1, whiteSpace: 'normal' });
    await button(panel, panel.previewLyricsRow, 'Sooner 2s', () => setLyrics(panel, { shift: -2 }));
    await button(panel, panel.previewLyricsRow, 'Later 2s', () => setLyrics(panel, { shift: 2 }));
    await button(panel, panel.previewLyricsRow, 'Reset', () => setLyrics(panel, { reset: true }));
  }

  // A pasted playlist: what to do with it.
  panel.listPromptRow = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'column',
    flexShrink: 0,
    marginTop: '6px',
    backgroundColor: '#1a237e',
    borderRadius: '10px',
    paddingLeft: '12px',
    paddingRight: '8px',
    paddingTop: '6px',
    paddingBottom: '6px'
  });
  panel.listPromptLabel = await label(panel, panel.listPromptRow, '', { fontSize: '20px', whiteSpace: 'normal' });
  const promptBtns = await row(panel.listPromptRow, { marginTop: '4px', flexWrap: 'wrap' });
  panel.promptReplaceBtn = await button(panel, promptBtns, '⇄ Replace Playlist', () => answerListPrompt(panel, 'replace'), { backgroundColor: '#2e7d32' });
  panel.promptAppendBtn = await button(panel, promptBtns, '+ Add All to End', () => answerListPrompt(panel, 'append'));
  panel.promptShareBtn = await button(panel, promptBtns, '★ Save for Everyone', () => answerListPrompt(panel, 'share'), { backgroundColor: '#6a1b9a' });
  panel.promptSaveBtn = await button(panel, promptBtns, '☆ Save for Me', () => answerListPrompt(panel, 'save'), { backgroundColor: '#4a148c' });
  panel.promptVideoBtn = await button(panel, promptBtns, '+ Just This Video', () => answerListPrompt(panel, 'video'));
  await button(panel, promptBtns, '✕ Cancel', () => answerListPrompt(panel, null), { backgroundColor: GREY });

  // Browse: what the browser window has open that can be added (see onBrowseMessage).
  panel.browseOfferRow = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    marginTop: '6px',
    backgroundColor: '#004d40',
    borderRadius: '10px',
    paddingLeft: '12px',
    paddingRight: '8px',
    paddingTop: '6px',
    paddingBottom: '6px'
  });
  panel.browseOfferLabel = await label(panel, panel.browseOfferRow, '', {
    fontSize: '20px',
    flexGrow: 1,
    flexShrink: 1,
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });
  panel.browseNowBtn = await button(panel, panel.browseOfferRow, '▶ Now', () => { addBrowseOffer(panel, true); }, { backgroundColor: '#2e7d32' });
  panel.browseAddBtn = await button(panel, panel.browseOfferRow, '+ Add', () => { addBrowseOffer(panel, false); });
  panel.browseEpisodesBtn = await button(
    panel,
    panel.browseOfferRow,
    '▼ Episodes',
    () => {
      if (panel.browseOffer && panel.browseOffer.kind === 'album') addBrowseOffer(panel, false);
      else showEpisodes(panel, panel.browseOffer && panel.browseOffer.link);
    },
    { backgroundColor: '#6a1b9a' }
  );
  await button(panel, panel.browseOfferRow, '✕', () => setBrowseOffer(panel, null), { backgroundColor: GREY });
}
