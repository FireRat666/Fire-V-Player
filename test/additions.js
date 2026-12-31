'use strict';
// What was added after the TypeScript conversion, put into the original scripts (test/fixtures/)
// as the tests read them, so the parity tests still compare everything else. The fixtures
// themselves stay as they were. Lyrics and BeatSaver have tests of their own (lyrics.test.js,
// server-lyrics.test.js, server-beatsaver.test.js), as do the music sites (music-sites.test.js,
// server-music.test.js).

const fs = require('node:fs');
const path = require('node:path');

const FIXTURES = path.join(__dirname, 'fixtures');

// [the original's text, what's there now]: each must be in the original exactly once.
const ADDED = {
  'commands.orig.txt': [
    ["ADMIN_TAKE_OVER: 'admin-take-over' //", "ADMIN_TAKE_OVER: 'admin-take-over', SET_LYRICS: 'set-lyrics', LYRICS_CHANGED: 'lyrics-changed', LYRICS_MODE: 'lyrics-mode' //"]
  ],
  'media-sources.orig.txt': [
    ['Library of Congress, ESO and radio directory', 'Library of Congress, ESO, BeatSaver, SoundCloud, Audiomack, Mixcloud, Audius, Hayasaka (JioSaavn) and radio directory']
  ],
  // Only the names: what they do is new.
  'core.orig.txt': [['\n  setCaptions(on) {', '\n  setLyrics() {}\n  setCaptions(on) {']],
  'player.orig.txt': [['\n    hideCountdown() {', '\n    updateLyrics() {}\n    hideCountdown() {']],
  'media-players.orig.txt': [['\n  loadStream(opts, el) {', '\n  loadBeatSaver() {}\n  loadStream(opts, el) {']],
  'playlist-panel.orig.txt': [
    ["  archive: { label: 'Archive Films'", `  soundcloud: { label: 'SoundCloud', status: 'Searching SoundCloud on its own site.' },
  audiomack: { label: 'Audiomack', status: 'Searching Audiomack on its own site.' },
  audius: { label: 'Audius', status: 'Searching Audius songs.' },
  archiveaudio: { label: 'Archive Music', status: "Searching the Internet Archive's music." },
  beatsaver: { label: 'BeatSaver', status: 'Searching BeatSaver songs.' },
  mixcloud: { label: 'Mixcloud', status: 'Searching Mixcloud shows.' },
  hayasaka: { label: 'Hayasaka', status: 'Searching Hayasaka songs.' },
  archive: { label: 'Archive Films'`],
    ["['shoutcast', 'internetradio', 'tubi'];", `['shoutcast', 'internetradio', 'tubi', 'soundcloud', 'audiomack'];
// The new words (they're in methods the original has, which music-sites.test.js covers).
var newWords = panel => {
  panel.setStatus("SoundCloud is open beside the panel. Press a song's name there to open it, then pick it. Most official uploads there are cut short or copy-protected, so pick another.");
  panel.setStatus("Audiomack is open beside the panel. Press a song's name there to open it, then pick it.");
  panel.tr("Search {site} on its own site, then paste the song's link here.", {});
  panel.tr('Pick This Song');
  panel.tr('Sing "{title}"?', {});
  panel.tr('Song');
};`],
    ["    if (!this.karaoke) this.browseBtn = ", "    this.browseBtn = "],
    ["    if (!this.karaoke) {\n      this.moveBrowseBtn = ", "    {\n      this.moveBrowseBtn = "],
    ["    return !this.karaoke && typeof BS", "    return typeof BS"],
    ["bo.kind !== 'series' && host);", "bo.kind !== 'series' && host && !this.karaoke);"],
    ["bo.kind !== 'series' && (this.canAdd() || this.addWaits()));", "bo.kind !== 'series' && (!!this.karaoke || this.canAdd() || this.addWaits()));"],
    ["    return Object.keys(SEARCH_SOURCES)", "    if (this.karaoke) return ['youtube', 'soundcloud', 'audiomack', 'audius', 'archiveaudio', 'beatsaver', 'hayasaka'];\n    return Object.keys(SEARCH_SOURCES)"],
    ['    if (!this.karaoke) {\n      this.sourceDropdown = ', '    {\n      this.sourceDropdown = '],
    ["image: 'Image' })", "beatsaver: 'BeatSaver', soundcloud: 'SoundCloud', audiomack: 'Audiomack', mixcloud: 'Mixcloud', audius: 'Audius', hayasaka: 'Hayasaka', image: 'Image' })"],
    ['for (const option of options) this.kitChip(', 'this.optionChips = [];\n      for (const option of options) this.optionChips[this.optionChips.length] = this.kitChip('],
    ['    // Just for you\n', `    this.lyricsSection = this.kitSurface(col);
    this.kitHeading(this.lyricsSection, 'Lyrics (everyone)');
    await note(this.lyricsSection, "If the words come too early or too late, or they're another song's.");
    const lyricsRow = await buttons(this.lyricsSection);
    const setLyrics = change => () => this.send(Commands.SET_LYRICS, Object.assign({ link: this.core.player.playlist[this.core.player.currentTrack].link }, change));
    await this.button(lyricsRow, 'Sooner 0.5s', setLyrics({ shift: -0.5 }));
    await this.button(lyricsRow, 'Later 0.5s', setLyrics({ shift: 0.5 }));
    await this.button(lyricsRow, 'Other lyrics', setLyrics({ next: true }), { backgroundColor: '#1565c0' });
    await this.button(lyricsRow, 'Reset', setLyrics({ reset: true }));
    // Just for you\n`],
    ["    // A YouTube video on the world's video player: which of its sounds", `    this.lyricsDropdown = this.kitDropdown(this.kitOption(mine, 'Lyrics', "The song's words on your screen, from LRCLIB"),
      [['auto', 'Karaoke only'], ['on', 'On'], ['off', 'Off']], k => { this.core.setLyrics(k); this.render(); }, { width: '300px' });
    // A YouTube video on the world's video player: which of its sounds`],
    ['    this.setOnOff(this.captionsBtn, this.core.captions !== false);\n', "    this.setOnOff(this.captionsBtn, this.core.captions !== false);\n    this.setDropdownValue(this.lyricsDropdown, this.core.lyrics || 'auto');\n"],
    ['    this.display(this.hostSection, host);\n', `    this.display(this.hostSection, host);
    const singer = this.karaoke && current && current.user;
    this.display(this.lyricsSection, !!current && !current.live && (host || !!(singer && window.user && singer.id === window.user.id)));
    (this.optionChips || []).forEach(chip => this.display(chip, this.searchSource === 'youtube'));\n`]
  ],
  'server/app.orig.txt': [
    ["const eso = require('./eso.js');\n", "const eso = require('./eso.js');\nrequire('./beatsaver.js');\nrequire('./music.js');\nrequire('./lyrics.js');\n"],
    ['\n  async search(data, ws) {', '\n  async setLyrics(ws, data) {}\n  async search(data, ws) {']
  ],
  'server/media.orig.txt': [
    ["const bilibili = require('./bilibili.js');\n", "const bilibili = require('./bilibili.js');\nrequire('./beatsaver.js');\nrequire('./music.js');\n"]
  ],
  'server/archive.orig.txt': [
    ['module.exports = { search, ', 'const searchAudio = async term => [];\nmodule.exports = { search, searchAudio, ']
  ],
  'site-browser.orig.txt': [
    ["name: 'internet-radio.com' }\n", `name: 'internet-radio.com' },
    soundcloud: { url: 'https://soundcloud.com/discover', name: 'SoundCloud', search: 'https://soundcloud.com/search/sounds?q=' },
    audiomack: { url: 'https://audiomack.com/', name: 'Audiomack', search: 'https://audiomack.com/search?q=' }\n`]
  ],
  'native-video.orig.txt': [
    ['      this.want = { play: !!play, volume', "      this.script = '';\n      this.want = { play: !!play, volume"]
  ],
  'scripts/build.orig.txt': [
    ["  serverTarget('archive'),\n", "  serverTarget('archive'),\n  serverTarget('beatsaver'),\n  serverTarget('music'),\n  serverTarget('lyrics'),\n"]
  ]
};

/** A script's source, with the additions when it's an original. In place of fs.readFileSync(file, 'utf8'). */
function readSource(file) {
  let src = fs.readFileSync(file, 'utf8');
  for (const [from, to] of ADDED[path.relative(FIXTURES, path.resolve(file)).replace(/\\/g, '/')] || []) {
    const parts = src.split(from);
    if (parts.length !== 2) throw new Error(`${file}: ${JSON.stringify(from)} is there ${parts.length - 1} times`);
    src = parts.join(to);
  }
  return src;
}

module.exports = { readSource };
