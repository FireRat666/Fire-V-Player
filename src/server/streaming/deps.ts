// What streaming.ts and its parts use from other files, read in this order.

const { TtlCache } = require('../cache.js') as typeof import('../cache.js');
import MediaSources = require('../../public/media-sources.js');

export { TtlCache, MediaSources };
