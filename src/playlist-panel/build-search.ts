// The Search tab: its box, the phone card and the chips under it.

import { askPasteCode, hidePasteCode, toggleSpeech } from './actions';
import { moveBrowse, toggleBrowse } from './browse';
import { SPEAK_ENABLED } from './constants';
import { button, div, label, link, textField } from './elements';
import { kitChip } from './kit';
import { clearRecent, clearResults, doSearch, searchOption, setSearchText } from './search';
import { buildSourceButton } from './sources';
import type { PanelState } from './types';
import type { RowBuilder } from './build-common';
import { tip, TIPS } from './tips';

// The search box and its buttons.
export async function buildSearch(panel: PanelState, row: RowBuilder): Promise<void> {
  panel.searchRow = await row(panel.mainView!, { marginTop: '4px' });
  const searchHint = panel.karaoke
    ? 'Search for a song to sing, or paste a video link'
    : 'Search YouTube, or paste a YouTube / Twitch / Vimeo / video link';
  panel.searchField = await textField(panel, panel.searchRow, searchHint, v => {
    panel.searchQuery = v;
  }, () => doSearch(panel), true);
  // What to search: a button showing the picked site, which opens the grid of all of them (see
  // searchSources). In karaoke, the ones with songs.
  await buildSourceButton(panel, panel.searchRow);
  // The picked site itself, in a browser window beside the panel (see toggleBrowse).
  panel.browseBtn = tip(panel, await button(panel, panel.searchRow, '@fvp:web Browse', () => { toggleBrowse(panel); }, { backgroundColor: '#00838f' }), () => (panel.siteBrowser || panel.browseOpening ? TIPS.browseClose : TIPS.browse));
  // Turns while a search is waiting for its results (see render).
  panel.searchSpinner = panel.ui!.CreateKitSpinner(panel.searchRow);
  panel.searchSpinner.size = 'lg';
  panel.searchSpinner.tone = 'accent';
  panel.searchSpinner.SetStyles({ display: 'none', flexShrink: 0, marginLeft: '4px', marginRight: '10px' });
  panel.searchGoBtn = tip(panel, await button(panel, panel.searchRow, '@search Search', () => doSearch(panel), { backgroundColor: '#1565c0' }), TIPS.search);
  // While Browse's window is open it takes Search's place: it moves the window round the panel.
  panel.moveBrowseBtn = tip(panel, await button(panel, panel.searchRow, '⇄ Move Browser', () => moveBrowse(panel), { backgroundColor: '#00838f' }), TIPS.browseMove);
  panel.display(panel.moveBrowseBtn, false);
  // Typing a link on a headset is hard: get a code, and send the link from a phone instead.
  tip(panel, await button(panel, panel.searchRow, '☎ Phone', () => askPasteCode(panel), { backgroundColor: '#6a1b9a' }), TIPS.phone);
  // Speak (speech to text, toggleSpeech) stays hidden until Altspace answers StartTTS/StopTTS:
  // there it never does, which only confuses people. Set SPEAK_ENABLED to bring it back.
  const scene = panel.core.banterScene();
  if (SPEAK_ENABLED && scene && typeof scene.StartTTS === 'function' && typeof scene.StopTTS === 'function') {
    panel.speakBtn = tip(panel, await button(panel, panel.searchRow, 'Speak', () => toggleSpeech(panel), { backgroundColor: '#ad1457' }), TIPS.speak);
  }
  // The last search, when its results were kept on this device.
  if (panel.searchQuery) setSearchText(panel, panel.searchQuery);
}

// The card with the code for sending a link from a phone.
export async function buildPhoneCard(panel: PanelState, row: RowBuilder): Promise<void> {
  // Paste from your phone: a QR code that opens the page with the code filled in, and the
  // address and code, big, while a code is in use (see showPasteCode).
  panel.phoneCard = await div(panel, panel.mainView, {
    display: 'none',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    flexShrink: 0,
    marginTop: '10px',
    backgroundColor: '#311b4f',
    borderRadius: '16px',
    borderWidth: '3px',
    borderColor: '#ab47bc',
    paddingTop: '14px',
    paddingBottom: '14px',
    paddingLeft: '18px',
    paddingRight: '18px'
  });
  panel.phoneQrEl = await div(panel, panel.phoneCard, { flexShrink: 0, backgroundColor: '#ffffff', marginRight: '28px' });
  panel.phoneQrBoxes = [];
  const phoneText = await div(panel, panel.phoneCard, { display: 'flex', flexDirection: 'column', alignItems: 'center', flexShrink: 1 });
  panel.phoneScanLabel = await label(panel, phoneText, 'Scan this with your phone, or go to', { fontSize: '28px', color: '#e1bee7' });
  // Opens the page with the code already in, for someone at a computer rather than a phone.
  panel.phoneUrlLabel = tip(panel, await link(
    panel,
    phoneText,
    '',
    () => (panel.pasteCode ? `${panel.core.getProtocol()}://${panel.core.hostUrl}/p/${panel.pasteCode}` : null),
    { fontSize: '46px', fontWeight: 'bold', color: '#80deea', marginTop: '4px' }
  ), TIPS.phoneLink);
  await label(panel, phoneText, 'and enter this code:', { fontSize: '28px', color: '#e1bee7', marginTop: '8px' });
  // White on black in either theme.
  panel.phoneCodeLabel = await label(panel, phoneText, '', {
    fontSize: '96px',
    fontWeight: 'bold',
    color: 'rgb(255, 255, 255)',
    marginTop: '4px',
    backgroundColor: 'rgb(0, 0, 0)',
    borderRadius: '14px',
    paddingLeft: '28px',
    paddingRight: '28px'
  });
  const phoneFoot = await row(phoneText, { marginTop: '10px' });
  panel.phoneExpiryLabel = await label(panel, phoneFoot, '', { fontSize: '22px', color: '#bbbbbb', marginRight: '16px' });
  tip(panel, await button(panel, phoneFoot, '✓ Done', () => hidePasteCode(panel), { backgroundColor: '#455a64' }), TIPS.phoneDone);
}

// The chips under the search box: karaoke's words, recent searches, and clearing.
export async function buildSearchTools(panel: PanelState, row: RowBuilder): Promise<void> {
  // Search helpers: karaoke's words to add to the search, then recent searches, as the kit's
  // chips (as its filter rows have). They wrap onto a second line rather than squeeze together.
  panel.searchToolsRow = await row(panel.mainView!, { flexWrap: 'wrap', overflow: 'hidden' });
  // The space's owner picks them with karaoke-search-options (see core.js parseParams).
  if (panel.karaoke) {
    const options = Array.isArray(panel.core.karaokeSearchOptions)
      ? panel.core.karaokeSearchOptions
      : ['karaoke', 'lyrics', 'zoom karaoke', 'edkara', 'silence'];
    panel.searchOptionChips = options.map(option => tip(panel, kitChip(panel, panel.searchToolsRow!, option, () => searchOption(panel, option), 'add', 'add'), String(option).trim().toLowerCase() === 'silence' ? TIPS.again : TIPS.word));
  }
  panel.recentLabel = await label(panel, panel.searchToolsRow, 'Recent:', {
    fontSize: '18px',
    color: '#bbbbbb',
    marginLeft: '8px',
    marginRight: '2px',
    flexShrink: 0
  });
  panel.recentBtns = [];
  for (let k = 0; k < 5; k++) {
    const idx = k;
    const chip = tip(panel, kitChip(
      panel,
      panel.searchToolsRow,
      '',
      () => {
        const q = panel.recentSearches[idx];
        if (!q) return;
        setSearchText(panel, q);
        doSearch(panel);
      },
      'filter',
      'schedule'
    ), TIPS.again);
    chip.SetStyles({ maxWidth: '200px', overflow: 'hidden' });
    panel.recentBtns.push(chip);
  }
  panel.clearRecentBtn = tip(panel, kitChip(panel, panel.searchToolsRow, 'Clear', () => clearRecent(panel), 'danger', 'close'), TIPS.clearRecent);
  // Takes the results away, back to the page as it was before a search (for this viewer only).
  panel.clearResultsBtn = tip(panel, kitChip(panel, panel.searchToolsRow, 'Clear Results', () => clearResults(panel), 'danger', 'close'), TIPS.clearResults);
  // While a site that often doesn't work is picked (see showSearchSource).
  panel.sourceWarning = await label(panel, panel.mainView, '', {
    display: 'none',
    color: '#ffd54f',
    fontSize: '18px',
    textAlign: 'center',
    whiteSpace: 'normal',
    flexShrink: 0,
    marginTop: '4px'
  });
  // A little room between the two lines when they wrap.
  for (const chip of [...panel.recentBtns, panel.clearRecentBtn, panel.clearResultsBtn]) {
    chip.SetStyles({ marginTop: '2px', marginBottom: '2px' });
  }
}
