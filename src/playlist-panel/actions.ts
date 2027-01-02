// Playback controls, permission levels, tab/page navigation, karaoke preview, speech-to-text, and phone paste.

export {
  isHost,
  addWaits,
  isInQueue,
  currentSinger,
  canSetLyrics,
  setLyrics,
  setPreviewLyrics,
  lyricsSong,
  followLyrics,
  canAdd,
  send,
  sendMine,
  refresh
} from './actions-common';
export {
  finding,
  findFor,
  listItems,
  shownItems,
  toggleFind,
  pageSize,
  tabStart,
  setTabStart,
  tabItems,
  maxStart,
  changePage,
  showFrom,
  currentStart,
  showCurrent,
  setTab,
  setView
} from './actions-pages';
export {
  controlLevel,
  controlLevels,
  controlText,
  setControl,
  modeName,
  switchMode,
  adminTakeOver,
  useDefaultMode
} from './actions-control';
export {
  changeTrack,
  toggleRepeat,
  trackLength,
  currentPlaybackTime,
  liveRange,
  doSeek,
  goLive,
  seekBy,
  confirmReplace,
  dismissReplace,
  ytVideoNow
} from './actions-playback';
export {
  addVideo,
  addLink,
  openSearch,
  pulseSearchNudge,
  closeSearch,
  toggleSpeech,
  isPreviewing,
  previewSong,
  stopPreview,
  singIt
} from './actions-add';
export { askPasteCode, showPasteCode, showPasteQr, hidePasteCode, pasteFromPhone } from './actions-phone';
