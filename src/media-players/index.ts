// Bundle entry point for public/media-players.js.
// Registers window.MediaSwitch and then attaches the two fullscreen exit listeners.

import { installFullscreenGuard } from './fullscreen';
import { MediaSwitch } from './media-switch';

window.MediaSwitch = MediaSwitch;
installFullscreenGuard();
