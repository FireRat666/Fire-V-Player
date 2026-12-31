// What lists.ts and its parts use from other files, read in this order.

import dns = require('dns');
import net = require('net');
import http = require('http');
import https = require('https');
import zlib = require('zlib');
const { Readable } = require('stream') as typeof import('stream');
import MediaSources = require('../../public/media-sources.js');
import media = require('../media.js');
import streaming = require('../streaming.js');
import archive = require('../archive.js');
import radio = require('../radio.js');
import loc = require('../loc.js');
import eso = require('../eso.js');
const { getInnertube } = require('../youtube/youtubeiService.js') as typeof import('../youtube/youtubeiService.js');
import Scraper = require('../youtube/scraper.js');

export {
  dns,
  net,
  http,
  https,
  zlib,
  Readable,
  MediaSources,
  media,
  streaming,
  archive,
  radio,
  loc,
  eso,
  getInnertube,
  Scraper
};
