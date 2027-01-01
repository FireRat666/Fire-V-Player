// What app.ts and its parts use from other files, read in this order.

const { WebSocketServer } = require('ws') as typeof import('ws');
const { roomForLog, errorForLog } = require('../room-log.js') as typeof import('../room-log.js');
import express = require('express');
import compression = require('compression');
import http = require('http');
import path = require('path');
const { searchVideos, videoById } = require('../youtube/search.js') as typeof import('../youtube/search.js');
import youtubeHls = require('../youtube/hls.js');
const { getInnertube } = require('../youtube/youtubeiService.js') as typeof import('../youtube/youtubeiService.js');
import archive = require('../archive.js');
import streaming = require('../streaming.js');
import eso = require('../eso.js');
import beatsaver = require('../beatsaver.js');
import music = require('../music.js');
import peertube = require('../peertube.js');
import owncast = require('../owncast.js');
import lyrics = require('../lyrics.js');
import LyricsMemory = require('../lyrics-memory.js');
import radio = require('../radio.js');
import media = require('../media.js');
import MediaSources = require('../../public/media-sources.js');
import Commands = require('../../public/commands.js');
import playlistHandler = require('../handlers/playlistHandler.js');
import karaokeHandler = require('../handlers/karaokeHandler.js');
import hostHandler = require('../handlers/hostHandler.js');
const { Op } = require('sequelize') as typeof import('sequelize');
const { initializeDatabase } = require('../db.js') as typeof import('../db.js');
const models = require('../models') as typeof import('../models/index.js'); // Sequelize models
const { Blacklist } = require('../blacklist.js') as typeof import('../blacklist.js');
import PasteCodes = require('../paste.js');
import SharedLogs = require('../logs.js');
import VERSION = require('../version.js'); // this build, shown in the panel (see version.js)
import buildStamp = require('../build-stamp.js');
import traffic = require('../traffic.js');

export {
  WebSocketServer,
  roomForLog,
  errorForLog,
  express,
  compression,
  http,
  path,
  searchVideos,
  videoById,
  youtubeHls,
  getInnertube,
  archive,
  streaming,
  eso,
  beatsaver,
  music,
  peertube,
  owncast,
  lyrics,
  LyricsMemory,
  radio,
  media,
  MediaSources,
  Commands,
  playlistHandler,
  karaokeHandler,
  hostHandler,
  Op,
  initializeDatabase,
  models,
  Blacklist,
  PasteCodes,
  SharedLogs,
  VERSION,
  buildStamp,
  traffic
};
