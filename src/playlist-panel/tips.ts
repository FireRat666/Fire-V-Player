// What each button does, shown beside it while the pointer rests on it. (Unity only draws an
// element's own `tooltip` in its editor, never in the app, so the panel draws these itself.)

import { label } from './elements';
import type { BSUIMouseEvent, PanelElement } from './external';
import type { PanelState } from './types';

/** How long the pointer rests on a button before its tip shows. */
const TIP_WAIT_MS = 400;
const TIP_WIDTH = 420;
/** The panel's border: an element placed in the panel is measured from inside it. */
const EDGE = 3;
/** A button nearer the top than this has its tip under it, as three lines don't fit above. */
const ROOM_ABOVE = 110;
/** From a button's top to clear below it: the kit's tallest pill and a gap. */
const BELOW = 62;

export const TIPS = {
  // The header
  host: 'See who controls the player, or take over',
  back: 'Back to the main page',
  info: 'How to use the player',
  more: 'Settings and host controls',
  close: 'Close this panel',
  // What plays now
  previous: 'Previous video, for everyone',
  next: 'Next video, for everyone',
  restart: 'Start the song again, for everyone',
  stop: 'Stop the song, for everyone',
  play: 'Play, for everyone',
  pause: 'Pause, for everyone',
  backAll: 'Skip back, for everyone',
  forwardAll: 'Skip forward, for everyone',
  backMe: 'Skip back, on your screen only',
  forwardMe: 'Skip forward, on your screen only',
  reload: 'Reload the video, for you only, if it froze',
  repeat: 'Repeat this video until you turn it off',
  repeatOff: 'Turn repeat off',
  goLive: 'Take everyone to the live point',
  volumeDown: 'Turn your volume down',
  volumeUp: 'Turn your volume up',
  mute: 'Mute, for you only',
  unmute: 'Unmute, for you only',
  // The bars that show when needed
  replace: 'Play the other video instead, for everyone',
  replaceNo: 'Keep the video as it is',
  updateNow: 'Load the new version now',
  updateLater: 'Not now. You get the new version the next time you join.',
  sing: 'Join the singer queue with this song',
  previewStop: 'Stop the preview',
  sooner: 'Show the words sooner',
  later: 'Show the words later',
  otherLyrics: 'Try other lyrics found for this song',
  pickLyrics: 'See all the lyrics found, and pick one',
  resetLyrics: 'Undo your changes to the lyrics',
  useLyrics: 'Use these lyrics',
  listReplace: 'Play this list instead of the playlist, for everyone',
  listAppend: 'Add all of it to the end of the playlist',
  listShare: 'Save it in Lists, for everyone in this room',
  listSave: 'Save it in Lists, just for you',
  listVideo: 'Add only the video from the link',
  listCancel: 'Do nothing with this playlist',
  episodes: 'See its episodes, to pick from',
  songs: 'See its songs, to pick from',
  hide: 'Hide this',
  // Search
  source: 'Pick which site to search',
  sourceTile: 'Pick this site',
  browse: 'Open the picked site beside the panel',
  browseClose: 'Close the browser window',
  browseMove: 'Move the browser window around the panel',
  search: 'Search the picked site',
  phone: 'Send a link from your phone, without typing here',
  phoneDone: 'Hide the code',
  phoneLink: 'Open this page in your browser',
  speak: 'Say what to search for',
  word: 'Add this to your search',
  again: 'Search for this',
  clearRecent: 'Forget your recent searches',
  clearResults: 'Clear the search results',
  openSearch: 'Open Search',
  // The list
  now: 'Go to the playing video in the list',
  firstPage: 'First page',
  prevPage: 'Previous page',
  nextPage: 'Next page',
  lastPage: 'Last page',
  find: 'Find a video in the playlist',
  findClose: 'Close Find and show the whole playlist',
  loadDefault: "Load this world's default playlist",
  rowPlay: 'Play this now, for everyone',
  rowNext: 'Play this next',
  rowAdd: 'Add to the end of the playlist',
  rowAsk: 'Ask the host to add this',
  voteUp: 'Vote this up',
  voteDown: 'Vote this down',
  up: 'Move up the list',
  down: 'Move down the list',
  remove: 'Remove from the playlist',
  approve: 'Approve this',
  reject: 'Turn this down',
  takeBack: 'Take back your video',
  startSong: 'Start this song',
  leave: 'Leave the singer queue',
  removeSinger: 'Remove from the singer queue',
  preview: 'Play it on your screen only, to check it first',
  listOpen: 'See what is in this list',
  listClose: 'Hide what is in this list',
  listRetry: 'Try loading this list again',
  listRemoveAll: 'Remove this list, for everyone',
  listRemove: 'Remove this list from your Lists',
  // Info
  guide: 'Open the setup guide in your browser',
  donate: 'Support the person who makes this player',
  logRefresh: 'Show the newest lines',
  logShare: 'Get an address for this log, to send to whoever is helping you',
  logOpen: 'Open the shared log in your browser',
  // Settings
  takeOver: 'Become the host, who runs the player',
  adminTakeOver: 'Become the host, for space admins',
  control: 'Choose who controls the player',
  seek: 'Take everyone to this time',
  seekBack: 'Take everyone back 30 seconds',
  seekForward: 'Take everyone forward 30 seconds',
  clear: 'Remove every video from the playlist',
  shuffle: 'Mix up the order of the playlist',
  savePlaylist: 'Keep a copy in Lists for a while, for this room',
  refreshList: 'Get the playlist from the server again',
  hand: 'Move your hand controls, or turn them off',
  addLink: 'Add this link to the playlist',
  modeSwitch: 'Switch everyone to the other mode',
  modeDefault: 'Go back to the mode this world starts in'
};

/** Gives a button its tip: the text, or a function giving it for a button that changes ('' for none). Returns the button. */
export function tip(panel: PanelState, el: PanelElement, text: string | (() => string)): PanelElement {
  if (typeof el.OnMouseEnter !== 'function' || typeof el.OnMouseLeave !== 'function') return el; // an SDK without mouse events
  const say = typeof text === 'function' ? text : () => text;
  el.OnMouseEnter(e => {
    hideTip(panel);
    // Without where it is on the panel (an older app), there's nowhere to put it.
    if (!e || !Number.isFinite(e.screenX) || !Number.isFinite(e.screenY)) return;
    panel.tipFor = { el, say };
    panel.tipTimer = setTimeout(() => {
      panel.tipTimer = null;
      showTip(panel, e).catch(err => console.warn('[PlaylistPanel] Could not show a tip:', err));
    }, TIP_WAIT_MS);
  });
  // The next button's enter can come before this one's leave.
  el.OnMouseLeave(() => {
    if (panel.tipFor && panel.tipFor.el === el) hideTip(panel);
  });
  return el;
}

function tipText(panel: PanelState): string {
  if (!panel.tipFor) return '';
  const c = panel.cache.get(panel.tipFor.el);
  return c && c.display === 'none' ? '' : panel.tipFor.say();
}

async function showTip(panel: PanelState, e: BSUIMouseEvent): Promise<void> {
  const text = tipText(panel);
  if (!text || panel.destroyed || !panel.visible || !panel.themeRoot) return;
  // Made for the first tip, so it's the last thing in the panel and is drawn over the rest.
  if (!panel.tipEl) {
    panel.tipEl = await label(panel, panel.themeRoot, '', {
      display: 'none',
      position: 'absolute',
      maxWidth: `${TIP_WIDTH}px`,
      fontSize: '20px',
      whiteSpace: 'normal',
      color: 'rgb(245, 245, 250)',
      backgroundColor: 'rgb(16, 17, 22)',
      borderWidth: '2px',
      borderColor: 'rgb(120, 124, 138)',
      borderRadius: '10px',
      paddingLeft: '12px',
      paddingRight: '12px',
      paddingTop: '6px',
      paddingBottom: '6px'
    });
  }
  if (!panel.tipFor) return;
  panel.setText(panel.tipEl, text);
  // clientX / Y is where the pointer is in the button, screenX / Y where it is on the panel.
  const x = e.screenX || 0;
  const top = (e.screenY || 0) - (e.clientY || 0);
  // Clear of the button, as a tip under the pointer would take the hover from it. On the panel's
  // right half it grows to the left.
  const right = x > panel.W / 2;
  const under = top < ROOM_ABOVE;
  panel.tipEl.SetStyles({
    left: right ? 'auto' : `${Math.round(Math.max(6, x - (e.clientX || 0) - EDGE))}px`,
    right: right ? `${Math.round(Math.max(6, panel.W - EDGE - x - 30))}px` : 'auto',
    top: under ? `${Math.round(top + BELOW - EDGE)}px` : 'auto',
    bottom: under ? 'auto' : `${Math.round(panel.H - EDGE - top + 6)}px`
  });
  panel.display(panel.tipEl, true);
}

/** Takes the tip away: the pointer left, or the button was pressed. */
export function hideTip(panel: PanelState): void {
  if (panel.tipTimer) clearTimeout(panel.tipTimer);
  panel.tipTimer = null;
  panel.tipFor = null;
  if (panel.tipEl) panel.display(panel.tipEl, false);
}

/** After a redraw: the button under the pointer may do something else now, or be gone. */
export function renderTip(panel: PanelState): void {
  if (!panel.tipFor || panel.tipTimer || !panel.tipEl) return;
  const text = tipText(panel);
  if (text) panel.setText(panel.tipEl, text);
  else hideTip(panel);
}
