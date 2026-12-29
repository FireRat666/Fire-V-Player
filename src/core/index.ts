// Bundle entry point for public/core.js.
// Exposes Core, FireLog, and the screen/layer constants referenced by native-video.js.

import { installOpenPlaylist } from '../shared';

installOpenPlaylist();

export { LAYER_UI, SCREEN_PIXELS_PER_M, SCREEN_WIDTH_M } from './constants';
export { fireLog } from './fire-log';
export { Core } from './core';
