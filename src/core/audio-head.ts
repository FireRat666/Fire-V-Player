// Head tracking, head attachment marker, spatial distance volume fade,
// and 2D/3D Unity AudioSource speaker configuration.

export {
  trackHead,
  setupHeadMarker,
  syncHeadWatch,
  removeHeadMarker,
  watchWorldPose,
  headPose,
  freshHeadPose
} from './head-tracking';
export {
  setupSpatial,
  updateSpatialVolume,
  audioMode,
  audioWorldPosition,
  audioSidePosition,
  hasAudioPosition,
  canSetSpeakers,
  wantsRealAudio,
  fadeOn,
  fadesVolume,
  loadAudioPref,
  setFade,
  fadeLabel,
  audioFadeRange,
  setAudioMode,
  audioModeLabel
} from './audio-mode';
export { audioScreenObject, applyAudio, setSpeaker, speakerPlaces, speakerTransform } from './audio-speakers';
