// Native video player screen handoffs, YouTube native & embed tracks/captions,
// Tubi local resolver, previews, screen switching, reload, and closed captions.

export {
  wantsNativeScreen,
  playFileInBrowser,
  wantsNativeYouTube,
  needsClickableScreen,
  currentLink,
  defaultLink,
  askDefaultPlaylist,
  screenLink,
  startPreview,
  stopPreview
} from './native-choice';
export {
  youtubeResolver,
  tubiResolver,
  answerTubiStream,
  youtubeMaxHeight,
  dropYouTubeQuality,
  youtubeNativePlayed,
  forgetNativeFailures,
  nativeAnotherGo,
  youtubeGetsClickableScreen,
  browserYouTubeStuck,
  sendUnavailable
} from './native-streams';
export { rebuildNativeScreen, updateScreen, carryCaptions, handOver, reloadScreen } from './native-update';
export {
  youtubeTrackChoice,
  youtubeTracks,
  youtubeCaptionsMissing,
  embedCaptionTracks,
  chooseYouTubeTrack,
  setYouTubeAudio,
  youtubeSoundTrial,
  youtubeSoundSettled,
  setYouTubeCaptions,
  loadCaptionsPref,
  setCaptions,
  setLyrics
} from './native-tracks';
