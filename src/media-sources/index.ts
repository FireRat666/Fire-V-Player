// Entry point for public/media-sources.js: exports MediaSources for classic browser scripts
// and Node.js CommonJS consumers.

import type { MediaSourcesApi } from '../shared';
import { MATURE_MESSAGE, UNTRUSTED_MESSAGE } from './constants';
import { detect, nameFromLink, parseUrl, youtubeId } from './detect';
import { isTrusted, matureMessage, needsRating, tubiMature } from './policy';

export const MediaSources: MediaSourcesApi = {
  detect,
  nameFromLink,
  parseUrl,
  isTrusted,
  youtubeId,
  tubiMature,
  needsRating,
  matureMessage,
  UNTRUSTED_MESSAGE,
  MATURE_MESSAGE
};
