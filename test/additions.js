'use strict';
// What was added after the TypeScript conversion, put into the original scripts (test/fixtures/)
// as the tests read them, so the parity tests still compare everything else. The fixtures
// themselves stay as they were. Lyrics and BeatSaver have tests of their own (lyrics.test.js,
// server-lyrics.test.js, server-beatsaver.test.js), as do the music sites (music-sites.test.js,
// server-music.test.js).

const fs = require('node:fs');
const path = require('node:path');

const FIXTURES = path.join(__dirname, 'fixtures');

/** The part of one of the project's files from `from` up to `to`. */
function between(file, from, to) {
  const src = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
  const at = src.indexOf(from);
  const end = src.indexOf(to, at);
  if (at < 0 || end < 0) throw new Error(`${file}: ${JSON.stringify(from)} to ${JSON.stringify(to)} isn't there`);
  return src.slice(at, end);
}

// [the original's text, what's there now]: each must be in the original exactly once.
const ADDED = {
  'commands.orig.txt': [
    ["ADMIN_TAKE_OVER: 'admin-take-over' //", "ADMIN_TAKE_OVER: 'admin-take-over', SET_LYRICS: 'set-lyrics', LYRICS_CHANGED: 'lyrics-changed', LYRICS_LIST: 'lyrics-list', LYRICS_MODE: 'lyrics-mode' //"],
    ["  TOGGLE_VOTE: 'toggle-vote',", "  TOGGLE_VOTE: 'toggle-vote', SET_REPEAT: 'set-repeat', REPEAT_CHANGED: 'repeat-changed',"]
  ],
  'media-sources.orig.txt': [
    ['Library of Congress, ESO and radio directory', 'Library of Congress, ESO, PeerTube, Owncast, Streamable, BeatSaver, SoundCloud, Audiomack, Mixcloud, Audius, Hayasaka (JioSaavn), Monochrome, am-hook, Fantastic and radio directory']
  ],
  // Only the names: what they do is new.
  'core.orig.txt': [
    // Words only: the app isn't named (what the warning leaves out is in update.test.js).
    ['restarting Banter, should', 'restarting the app, should'],
    // The same visit connecting again says so (clear-playlist.test.js).
    ['this.sendMessage({path: Commands.SET_WS_TYPE, data: type})', "this.sendMessage(Object.assign({path: Commands.SET_WS_TYPE, data: type}, this.connectedOnce ? { again: true } : {})); this.connectedOnce = true;"],
    ["'zoom karaoke', 'silence']", "'zoom karaoke', 'edkara', 'silence']"], ['\n  setCaptions(on) {', '\n  updateAvailable() {}\n  updatePlayer() {}\n  setLyrics() {}\n  syncHeadWatch() {}\n  setCaptions(on) {'],
    ['this.setOrDefault("resolution", \'1600\');', "this.setOrDefault('resolution', this.currentScript && this.currentScript.snippet ? '1280' : '1600');"]],
  'player.orig.txt': [['\n    hideCountdown() {', '\n    updateLyrics() {}\n    hideCountdown() {'],
    // Auto Sync off puts the speed back (player-stop-countdown.test.js).
    ["        this.syncTimeout = null;\n        if (this.statusElement) this.statusElement.style.display = 'none';", "        this.syncTimeout = null;\n        try { if (this.player && this.player.getPlaybackRate() !== 1.0) this.player.setPlaybackRate(1.0); } catch (e) {}\n        if (this.statusElement) this.statusElement.style.display = 'none';"]],
  'media-players.orig.txt': [['\n  loadStream(opts, el) {', '\n  loadBeatSaver() {}\n  loadStream(opts, el) {'],
    // Streams no bigger than the page.
    ['{ liveDurationInfinity: true, loader: NoReferrerLoader } : { liveDurationInfinity: true }',
      '{ liveDurationInfinity: true, capLevelToPlayerSize: true, ignoreDevicePixelRatio: true, loader: NoReferrerLoader } : { liveDurationInfinity: true, capLevelToPlayerSize: true, ignoreDevicePixelRatio: true }'],
    ['{ debug: { logLevel: dashjs.Debug.LOG_LEVEL_WARNING } }', '{ debug: { logLevel: dashjs.Debug.LOG_LEVEL_WARNING }, streaming: { abr: { limitBitrateByPortal: true } } }']],
  // The lookup pages close when idle (lighter.test.js).
  'youtube-native.orig.txt': [['\n    whenReady() {', '\n    restWhenIdle() {}\n    whenReady() {']],
  'tubi-native.orig.txt': [['\n    whenReady() {', '\n    restWhenIdle() {}\n    whenReady() {']],
  'playlist-panel.orig.txt': [
    // A site that often doesn't work says so while it's picked (source-warning.test.js).
    ["    for (const chip of [...this.recentBtns, this.clearRecentBtn", "    this.sourceWarning = await this.label(this.mainView, '', { display: 'none', color: '#ffd54f', fontSize: '18px', textAlign: 'center', whiteSpace: 'normal', flexShrink: 0, marginTop: '4px' });\n    for (const chip of [...this.recentBtns, this.clearRecentBtn"],
    ['    this.display(this.searchToolsRow, onSearch);\n', '    this.display(this.searchToolsRow, onSearch);\n    this.display(this.sourceWarning, false);\n'],
    // What the panel's help calls things now, and the picked site's name in the empty Search.
    ['into + Search & Add (or More > + Add by link) and', 'into Search and'],
    ["empty = this.karaoke ? 'Search for a song above, or paste a link.' : 'Search YouTube above, or paste a YouTube, Twitch, Vimeo or video link.';",
      "{ literal = true; empty = this.karaoke ? this.tr('Search for a song above, or paste a link.') : this.tr('Search {site} above, or paste a YouTube, Twitch, Vimeo or video link.', { site: SEARCH_SOURCES[this.searchSource].label }); }"],
    ["literal ? 'videocam' : onSearch ?", "!items.length && onSearch && !this.karaoke && this.searchSource === 'screen' ? 'videocam' : onSearch ?"],
    ['move them in More (', 'move them in Settings ('],
    ['one of these in More (', 'one of these in Settings ('],
    ['restarting Banter, should', 'restarting the app, should'],
    // Not connected is said after the words of whatever was pressed (panel-disconnected.test.js).
    ['    return this.core.sendMessage(msg);\n  }', `    const sent = this.core.sendMessage(msg);
    if (sent === false) Promise.resolve().then(() => { if (!this.destroyed) this.setStatus('Not connected to the server. Reconnecting...', 4000); });
    return sent;
  }`],
    // A video is removed by its link, not only its place.
    // And with voting on too (playlist-row.test.js).
    ["        defs.push({ text: '✕', color: '#c62828', fn: () => this.send(Commands.REMOVE_PLAYLIST_ITEM, i) });\n      }",
      "      }\n      if (host) defs.push({ text: '✕', color: '#c62828', fn: () => this.send(Commands.REMOVE_PLAYLIST_ITEM, { index: i, link: v.link }) });"],
    // The offer to update to the server's newer build (update.test.js).
    ["() => this.dismissReplace(), { backgroundColor: '#c62828' });\n", `() => this.dismissReplace(), { backgroundColor: '#c62828' });
    this.updateRow = await row(rootEl, { display: 'none', marginTop: '6px', backgroundColor: '#1e3a5f', borderRadius: '10px', paddingLeft: '10px', paddingRight: '6px' });
    await this.label(this.updateRow, 'The player has been updated. Update yours now? You stay in the space, and the video restarts on your screen only.', { fontSize: '18px', flexGrow: 1, flexShrink: 1, whiteSpace: 'normal' });
    await this.button(this.updateRow, 'Update Now', () => {}, { backgroundColor: '#2e7d32' });
    await this.button(this.updateRow, '✕', () => {}, { backgroundColor: '#c62828' });\n`],
    ['    this.display(this.replaceConfirmBtn, host);\n', '    this.display(this.replaceConfirmBtn, host);\n    this.display(this.updateRow, false);\n'],
    // Play Next, Find, Repeat and Save Playlist (playlist-tools.test.js).
    ['    for (let b = 0; b < 4; b++) {', '    for (let b = 0; b < (this.karaoke ? 4 : 5); b++) {'],
    ["        if (i > 0) defs.push({ text: '⬆', fn: () => this.send(Commands.MOVE_PLAYLIST_ITEM,", "        if (i !== ((player.currentTrack || 0) + 1) % len) defs.push({ text: '▶|', fn: () => this.send(Commands.MOVE_PLAYLIST_ITEM, { url: v.link, next: true }) });\n        if (i > 0) defs.push({ text: '⬆', fn: () => this.send(Commands.MOVE_PLAYLIST_ITEM,"],
["    this.setButtons(slot, defs.slice(0, 4));\n  }\n\n  // Playlist mode:", "    this.setButtons(slot, defs);\n  }\n\n  // Playlist mode:"],
    ["    await this.div(tabs, { flexGrow: 1 });\n    await this.buildPageNav(tabs);", `    if (!this.karaoke) {
      const round = { round: true, kitSize: 'md', kitVariant: 'outline' };
      this.findBtn = await this.button(tabs, '@search', () => {}, { ...round, marginLeft: '2px', display: 'none' });
      this.findRow = await this.div(tabs, { display: 'none', flexDirection: 'row', alignItems: 'center', flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: '0px', marginRight: '8px' });
      await this.textField(this.findRow, 'Find in the playlist', () => {}, () => {}, true);
      await this.button(this.findRow, '✕', () => {}, round);
    }
    this.tabsSpacer = await this.div(tabs, { flexGrow: 1 });
    await this.buildPageNav(tabs);`],
    ['    if (this.nowBtn) this.display(this.nowBtn,', `    this.display(this.kitTabs, true);
    this.display(this.tabsSpacer, true);
    this.display(this.findRow, false);
    this.display(this.findBtn, !onSearch && !onLists && hasPlaylist);
    if (this.nowBtn) this.display(this.nowBtn,`],
    ["    this.goLiveBtn = await symBtn('Go Live',", "    if (!this.karaoke) this.repeatBtn = await symBtn('@fvp:repeat-one', () => {}, { display: 'none' });\n    this.goLiveBtn = await symBtn('Go Live',"],
    ['    this.display(this.rewBtn, hasPlaylist);', "    this.display(this.repeatBtn, host && hasPlaylist && (!!player.repeat || !(current && current.live)));\n    this.setStyle(this.repeatBtn, 'backgroundColor', '#455a64');\n    this.display(this.rewBtn, hasPlaylist);"],
    ["        this.setStatus('Loading playlist...');\n      }, { backgroundColor: '#2e7d32' });\n", `        this.setStatus('Loading playlist...');\n      }, { backgroundColor: '#2e7d32' });
      this.savePlaylistBtn = await this.button(hostRow, '★ Save Playlist for Now', () => {});
      this.savePlaylistNote = await note(this.hostSection, "Saving puts a copy in Lists, for this room only. It's temporary: any host can remove it, and it goes when nobody has used this room for a week.");\n`],
    ['      this.display(this.shuffleBtn, host && hasPlaylist);\n', '      this.display(this.shuffleBtn, host && hasPlaylist);\n      this.display(this.savePlaylistBtn, host && hasPlaylist);\n      this.display(this.savePlaylistNote, host && hasPlaylist);\n'],
    ["      ['↻', 'Reload the video, for you only, if it froze'],\n", "      ['↻', 'Reload the video, for you only, if it froze'],\n      ...(this.karaoke ? [] : [['@fvp:repeat-one', 'Repeat the playing video until you turn it off (host)'], ['@search', 'Find a video in the playlist'], ['▶|', 'On a video in the list: play it next (host)']]),\n"],
    // 4K can be slow (playlist-panel-parity.test.js).
    ["    const sound = this.kitOption(mine, 'Sound',", `    this.resolutionNote = await this.label(mine, "3840 × 2160 (4K) can make the space run slower for you, mostly with videos that aren't from YouTube.", { fontSize: '16px', color: '#ffd54f', marginTop: '2px', marginBottom: '6px', whiteSpace: 'normal', flexShrink: 0, display: 'none' });\n    const sound = this.kitOption(mine, 'Sound',`],
    ["      const opts = [['default',", "      this.display(this.resolutionNote, Math.max(dw, ...this.core.screenResolutionChoices()) >= 3840);\n      const opts = [['default',"],
    // The default playlist's button on the empty list (clear-playlist.test.js).
    ["    this.emptyLabel.SetStyles({ flexShrink: 0, marginTop: '12px' });\n", `    this.emptyLabel.SetStyles({ flexShrink: 0, marginTop: '12px' });
    if (!this.karaoke) this.emptyDefaultBtn = await this.button(list, '↻ Load Default Playlist', () => {}, { display: 'none', alignSelf: 'center', marginTop: '16px', backgroundColor: '#2e7d32' });\n`],
    ['    this.display(this.madeWithRow, onSearch && !items.length);\n', `    this.display(this.emptyDefaultBtn, !onSearch && !onLists && !this.karaoke && host && !(this.core.player && this.core.player.playlist || []).length && !!this.core.params.playlist);
    this.display(this.madeWithRow, onSearch && !items.length);\n`],
    // A closed panel's contents are hidden, and the head is read for the Singers button too.
    ["    this.built = true;\n    this.render();", "    this.built = true;\n    if (!this.visible) { this.display(this.themeRoot, false); this.display(this.dragBar, false); }\n    this.render();"],
    ["    this.visible = true;\n    this.refresh(false);", "    this.visible = true;\n    this.display(this.themeRoot, true); this.display(this.dragBar, true);\n    this.refresh(false);"],
    ["      await this.setLocal(this.mover, new BS.Vector3(0, -1000, 0), null);\n      this.moverHidden = true;", "      await this.setLocal(this.mover, new BS.Vector3(0, -1000, 0), null);\n      if (!this.visible) { this.display(this.themeRoot, false); this.display(this.dragBar, false); }\n      this.moverHidden = true;"],
    ["    const bar = await barUi.CreateVisualElement();", "    const bar = this.dragBar = await barUi.CreateVisualElement();"],
    ["    let want = 'home';\n    if (where && this.places", "    if (where === 'singer' && !(this.places && this.places[where])) await this.core.freshHeadPose();\n    let want = 'home';\n    if (where && this.places"],
    ["'zoom karaoke', 'silence']", "'zoom karaoke', 'edkara', 'silence']"],
    ["  archive: { label: 'Archive Films'", `  soundcloud: { label: 'SoundCloud' }, audiomack: { label: 'Audiomack' }, audius: { label: 'Audius' }, archiveaudio: { label: 'Archive Music' },
  beatsaver: { label: 'BeatSaver' }, mixcloud: { label: 'Mixcloud' }, hayasaka: { label: 'Hayasaka' }, amhook: { label: 'am-hook' }, fantastic: { label: 'Fantastic' }, twitch: { label: 'Twitch' }, vimeo: { label: 'Vimeo' },
  loc: { label: 'Library of Congress' }, bilibili: { label: 'Bilibili' }, peertube: { label: 'PeerTube' }, owncast: { label: 'Owncast' }, rcast: { label: 'Rcast' }, ondacast: { label: 'OndaCast' },
  archive: { label: 'Archive Films'`],
    ["['shoutcast', 'internetradio', 'tubi'];", `Object.keys(SEARCH_SOURCES_()).filter(k => k !== 'screen');
function SEARCH_SOURCES_() { return { youtube: 1, soundcloud: 1, audiomack: 1, audius: 1, archiveaudio: 1, beatsaver: 1, mixcloud: 1, hayasaka: 1, twitch: 1, vimeo: 1, loc: 1, bilibili: 1, rcast: 1, ondacast: 1, archive: 1, tubi: 1, nasa: 1, eso: 1, esodome: 1, shoutcast: 1, radiobrowser: 1, somafm: 1, internetradio: 1 }; }
// The new words (they're in methods the original has, which music-sites.test.js covers).
var tips = {
${between('src/playlist-panel/tips.ts', '  // The header', '\n};')}
};
var newWords = panel => {
  panel.setStatus('You get the new version the next time you join.');
  panel.setStatus('Updating the player...');
  panel.setStatus("Couldn't load the new version. Try again in a minute.");
  panel.setStatus("SoundCloud is open beside the panel. Press a song's name there to open it, then pick it. Most official uploads there are cut short or copy-protected, so pick another.");
  panel.setStatus("Audiomack is open beside the panel. Press a song's name there to open it, then pick it.");
  panel.tr("Search {site} on its own site, then paste the song's link here.", {});
  panel.tr('Pick This Song');
  panel.tr('Sing "{title}"?', {});
  panel.tr('Song');
  panel.tr('{site} is open beside the panel. Open something there to add it.', {});
  panel.tr('Pick songs from "{title}"?', {});
  panel.setText(null, '♪ Pick Songs');
  panel.tr('Pick Songs');
  panel.tr('Video');
  panel.tr('Live stream');
  panel.tr('JioSaavn');
  panel.tr('Music');
  panel.tr("{site} is unreliable and may not be working right now. If a song doesn't play, try another site.", {});
  panel.tr('Now playing, on repeat');
  panel.tr('Nothing in the playlist has those words.');
  panel.tr('temporary');
  panel.tr('any host can remove it');
  panel.tr('Saved playlist, {time}');
  panel.setStatus('Saving the playlist...');
  panel.setStatus('The playing video repeats until you press this again.');
  panel.setStatus('Repeat is off. The next video plays after this one.');
  panel.tr('Looking for lyrics...');
  panel.tr('No timed lyrics were found for this song.');
  panel.tr('Pick the lyrics everyone sees.');
  panel.tr('Pick the lyrics everyone sees. This video is {length} long.', {});
  panel.tr("Couldn't get the lyrics. Go back and try again.");
};`],
    ["    if (!this.karaoke) this.browseBtn = ", "    this.browseBtn = "],
    ["    if (!this.karaoke) {\n      this.moveBrowseBtn = ", "    {\n      this.moveBrowseBtn = "],
    ["    return !this.karaoke && typeof BS", "    return typeof BS"],
    ["bo.kind !== 'series' && host);", "bo.kind !== 'series' && host && !this.karaoke);"],
    ["bo.kind !== 'series' && (this.canAdd() || this.addWaits()));", "bo.kind !== 'series' && (!!this.karaoke || this.canAdd() || this.addWaits()));"],
    ["    return Object.keys(SEARCH_SOURCES)", "    if (this.karaoke) return ['youtube', 'soundcloud', 'audiomack', 'audius', 'archiveaudio', 'beatsaver', 'hayasaka'];\n    return Object.keys(SEARCH_SOURCES)"],
// What a search says was never shown.
    [", status: 'Searching YouTube.'", ''],
    [", status: 'Searching Internet Archive films and TV.'", ''],
    [", status: 'Searching Tubi. The first search takes a few seconds.'", ''],
    [", status: 'Searching NASA+.'", ''],
    [", status: \"Searching ESO's videos.\"", ''],
    [", status: \"Searching ESO's fulldome videos, for domes.\"", ''],
    [", status: \"Searching Shoutcast's radio stations.\"", ''],
    [", status: \"Searching Radio Browser's radio stations.\"", ''],
    [", status: \"Searching SomaFM's radio channels. Search somafm to see them all.\"", ''],
    [", status: \"Searching internet-radio.com's radio stations.\"", ''],
    [", status: 'Searching screen.sdq.st: type a room code, or paste its link.'", ''],
    // The button that opens the grid of sites (src/playlist-panel/sources.ts), in the drop-down's place.
    [`    if (!this.karaoke) {
      this.sourceDropdown = this.kitDropdown(this.searchRow, [], k => {
        this.searchSource = k;
        this.setStatus(this.tr('Search will look on {source}.', { source: SEARCH_SOURCES[k].label }), 4000);
        // Browse shows for Shoutcast, internet-radio.com and Tubi (and while a window is open, so it can be closed).
        this.render();
      }, { width: '200px', marginRight: '6px' });
      this.fillLookChoices();
    }
`, `    this.sourceBtn = await this.button(this.searchRow, '', () => {}, {
      plain: true, display: 'flex', flexDirection: 'row', alignItems: 'center', width: '230px', height: '48px', backgroundColor: 'rgb(50, 50, 56)',
      borderRadius: '24px', paddingLeft: '10px', paddingRight: '12px', paddingTop: '0px', paddingBottom: '0px', marginLeft: '0px', marginRight: '6px'
    });
    this.sourceBtnIcon = await this.div(this.sourceBtn, { width: '32px', height: '32px', flexShrink: 0, marginRight: '8px' });
    this.sourceBtnLabel = await this.label(this.sourceBtn, '', {
      fontSize: '20px', flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: '0px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', textAlign: 'left'
    });
    const arrow = this.ui.CreateKitIcon(this.sourceBtn);
    arrow.size = 'md';
    arrow.icon = 'chevron-down';
    arrow.SetStyles({ flexShrink: 0 });
`],
    ['    this.setDropdownValue(this.sourceDropdown, this.searchSource);\n  }\n', `    const key = this.searchSource;
    this.setText(this.sourceBtnLabel, SEARCH_SOURCES[key].label, true);
    const file = { esodome: 'eso', archiveaudio: 'archive' }[key] || key;
    const url = \`url("\${this.core.assetUrl(\`source-icons/\${file}.png\`)}?fvp=\${THUMB_VISIT}")\`;
    if (this.sourceBtnIcon && this._changed(this.sourceBtnIcon, 'backgroundImage', url)) this.sourceBtnIcon.SetStyles({ backgroundImage: url });
  }
  toggleSourceGrid() {}
  pickSource(key) {
    this.searchSource = key;
    this.setStatus(this.tr('Search will look on {source}.', { source: SEARCH_SOURCES[key].label }), 4000);
    this.render();
  }
`],
    ["'Pick Shoutcast, internet-radio.com or Tubi in the drop-down to browse its site.'", "'That one has no site to browse. Pick another.'"],
    [`this.core.allowUntrusted === true
        ? 'Search YouTube, Internet Archive, Tubi, NASA+, ESO or a screen share by its room code: pick the source from the drop-down beside the box. Or paste a link.'
        : 'Search YouTube, Internet Archive, Tubi, NASA+ or ESO: pick the source from the drop-down beside the box. Or paste a link.'`,
    "'Search YouTube, or press the button beside the box to pick another site. Or paste a link.'"],
    ['"With Shoutcast, internet-radio.com or Tubi picked, opens its site beside the panel. Play a station, or open a movie or series, and it offers to add it."',
      "'Opens the picked site beside the panel. Open a video or a song there, or play a station, and it offers to add it.'"],
    ["image: 'Image' })", "beatsaver: 'BeatSaver', soundcloud: 'SoundCloud', audiomack: 'Audiomack', mixcloud: 'Mixcloud', audius: 'Audius', hayasaka: 'Hayasaka', monochrome: 'Monochrome', amhook: 'am-hook', fantastic: 'Fantastic', image: 'Image' })"],
    ['for (const option of options) this.kitChip(', 'this.optionChips = [];\n      for (const option of options) this.optionChips[this.optionChips.length] = this.kitChip('],
    ["    // A pasted playlist: what to do with it.\n", `    if (this.karaoke) {
      this.lyricsBar = await row(rootEl, { display: 'none', marginTop: '6px', backgroundColor: '#1e3a5f', borderRadius: '10px', paddingLeft: '10px', paddingRight: '6px', paddingTop: '4px', paddingBottom: '4px' });
      this.lyricsBarLabel = await this.label(this.lyricsBar, '', { fontSize: '20px', flexGrow: 1, flexShrink: 1 });
      await this.button(this.lyricsBar, 'Sooner 0.25s', () => {});
      await this.button(this.lyricsBar, 'Later 0.25s', () => {});
      await this.button(this.lyricsBar, 'Other lyrics', () => {}, { backgroundColor: '#1565c0' });
      await this.button(this.lyricsBar, 'Pick lyrics', () => {}, { backgroundColor: '#1565c0' });
      this.previewLyricsRow = await row(rootEl, { display: 'none', marginTop: '2px', backgroundColor: '#1e3a5f', borderRadius: '10px', paddingLeft: '10px', paddingRight: '6px', paddingTop: '4px', paddingBottom: '4px' });
      await this.label(this.previewLyricsRow, 'Everyone sees them like this when you sing it.', { fontSize: '18px', flexGrow: 1, flexShrink: 1, whiteSpace: 'normal' });
      await this.button(this.previewLyricsRow, 'Sooner 2s', () => {});
      await this.button(this.previewLyricsRow, 'Later 2s', () => {});
      await this.button(this.previewLyricsRow, 'Reset', () => {});
    }
    // A pasted playlist: what to do with it.\n`],
    ['    // ---- Info view: how to use it,', `    this.lyricsView = await this.div(rootEl, { display: 'none', flexDirection: 'column', flexGrow: 1, flexShrink: 1, overflow: 'hidden', marginTop: '6px' });
    // ---- Info view: how to use it,`],
    ['    this.display(this.infoView, info);\n', '    this.display(this.infoView, info);\n    this.display(this.lyricsView, false);\n'],
    // The bar is only up for a viewer with lyrics on, which these runs have none of.
    ["    // More view: its switches and dropdowns.\n", `    const lyr = current && current.lyrics && current.lyrics.offset || 0;
    const lyrText = this.tr('Lyrics timing: {seconds}s', { seconds: (lyr > 0 ? '+' : '') + lyr });
    this.setText(this.lyricsShiftLabel, lyrText, true);
    this.setText(this.lyricsBarLabel, '♪ ' + lyrText, true);
    this.display(this.lyricsBar, false);
    this.display(this.previewLyricsRow, false);
    // More view: its switches and dropdowns.\n`],
    ['    // Just for you\n', `    this.lyricsSection = this.kitSurface(col);
    this.kitHeading(this.lyricsSection, 'Lyrics (everyone)');
    await note(this.lyricsSection, "If the words come too early or too late, or they're another song's.");
    this.lyricsShiftLabel = await this.label(this.lyricsSection, '', { fontSize: '20px', marginTop: '6px' });
    const lyricsRow = await buttons(this.lyricsSection);
    const setLyrics = change => () => this.send(Commands.SET_LYRICS, Object.assign({ link: this.core.player.playlist[this.core.player.currentTrack].link }, change));
    await this.button(lyricsRow, 'Sooner 2s', setLyrics({ shift: -2 }));
    await this.button(lyricsRow, 'Sooner 0.25s', setLyrics({ shift: -0.25 }));
    await this.button(lyricsRow, 'Later 0.25s', setLyrics({ shift: 0.25 }));
    await this.button(lyricsRow, 'Later 2s', setLyrics({ shift: 2 }));
    await this.button(lyricsRow, 'Other lyrics', setLyrics({ next: true }), { backgroundColor: '#1565c0' });
    await this.button(lyricsRow, 'Pick lyrics', () => {}, { backgroundColor: '#1565c0' });
    await this.button(lyricsRow, 'Reset', setLyrics({ reset: true }));
    // Just for you\n`],
    ["    // A YouTube video on the world's video player: which of its sounds", `    this.lyricsDropdown = this.kitDropdown(this.kitOption(mine, 'Lyrics', "The song's words on your screen, from LRCLIB / lrcmux"),
      [['auto', 'Karaoke only'], ['on', 'On'], ['off', 'Off']], k => { this.core.setLyrics(k); this.render(); }, { width: '300px' });
    // A YouTube video on the world's video player: which of its sounds`],
    ['    this.setOnOff(this.captionsBtn, this.core.captions !== false);\n', "    this.setOnOff(this.captionsBtn, this.core.captions !== false);\n    this.setDropdownValue(this.lyricsDropdown, this.core.lyrics || 'auto');\n"],
    ['    this.display(this.hostSection, host);\n', `    this.display(this.hostSection, host);
    const singer = this.karaoke && current && current.user;
    this.display(this.lyricsSection, !!current && !current.live && (singer && singer.id ? !!window.user && singer.id === window.user.id : host));
    (this.optionChips || []).forEach(chip => this.display(chip, this.searchSource === 'youtube'));\n`]
  ],
  // Without YouTube's player script (loading.test.js).
  'server/youtube/youtubeiService.orig.txt': [['      const config = {};\n', '      const config = { retrieve_player: false };\n']],
  'server/app.orig.txt': [
    ["const eso = require('./eso.js');\n", "const eso = require('./eso.js');\nrequire('./beatsaver.js');\nrequire('./music.js');\nrequire('./peertube.js');\nrequire('./owncast.js');\nrequire('./lyrics.js');\nconst LyricsMemory = require('./lyrics-memory.js');\n"],
    ['    this.sharedLogs = new SharedLogs(this, models);', "    this.lyricsMemory = new LyricsMemory(this, models);\n    this.sharedLogs = new SharedLogs(this, models);"],
    ['\n  async search(data, ws) {', '\n  async setLyrics(ws, data) {}\n  async search(data, ws) {'],
    // Repeat, off (playlist-tools.test.js).
    ['        paused: player.paused\n      };', '        paused: player.paused,\n        repeat: false\n      };']
  ],
  'server/handlers/hostHandler.orig.txt': [
    ['    toggleVote,\n', '    toggleVote,\n    setRepeat: async function setRepeat(app, ws, repeat) {},\n']
  ],
  'server/db.orig.txt': [
    ["    await applyRlsPolicy('shared_logs');\n", "    await applyRlsPolicy('shared_logs');\n    await applyRlsPolicy('lyrics_fixes');\n"]
  ],
  'server/media.orig.txt': [
    ["const bilibili = require('./bilibili.js');\n", "const bilibili = require('./bilibili.js');\nrequire('./beatsaver.js');\nrequire('./music.js');\nrequire('./peertube.js');\nrequire('./owncast.js');\nrequire('./streamable.js');\n"]
  ],
  'server/archive.orig.txt': [
    ['module.exports = { search, ', 'const searchAudio = async term => [];\nmodule.exports = { search, searchAudio, ']
  ],
  'site-browser.orig.txt': [
    ['  // internet-radio.com plays a station', `${between('src/site-browser/page-script.ts', '  // New tabs and windows open here', '  // internet-radio.com plays a station')}  // internet-radio.com plays a station`],
    ["name: 'internet-radio.com' }\n", `name: 'internet-radio.com' },\n${between('src/site-browser/constants.ts', '  soundcloud:', '\n};')}\n`],
    // The way back (browse-sites.test.js).
    ["    var label = document.createElement('div');\n    label.style.cssText = 'flex:1;", `${between('src/site-browser/page-script.ts', '    // Back to the search results', "    var label = document").split('\\\\u').join('\\\\u')}    var label = document.createElement('div');\n    label.style.cssText = 'flex:1;`],
    // How the page says where it is: what it sends is in browse-sites.test.js.
    [between('test/fixtures/site-browser.orig.txt', '  // A site that changes page without', '  setInterval(checkPage'),
      between('src/site-browser/page-script.ts', '  // A site that changes page without', '  setInterval(checkPage')],
    // What plays on the page is told too (browse-playing.test.js).
    ['  checkPage();\n  // Shoutcast', `  checkPage();\n${between('src/site-browser/page-script.ts', '  // At once too:', '  // Shoutcast plays')}  // Shoutcast`],
    ['made.shift(); }\n', 'made.shift(); }\n      this.__fvpAt = Date.now();\n'],
    ['if (e.target instanceof HTMLMediaElement) apply(e.target); }, true);', 'if (e.target instanceof HTMLMediaElement) { e.target.__fvpAt = Date.now(); apply(e.target); } }, true);']
  ],
  'native-video.orig.txt': [
    ['      this.want = { play: !!play, volume', "      this.script = '';\n      this.want = { play: !!play, volume"]
  ],
  'scripts/translate-i18n.orig.txt': [["'zoom karaoke', 'Enter'", "'zoom karaoke', 'edkara', 'Enter'"], ["'Google Drive', 'Bilibili',", "'Google Drive', 'Bilibili', 'PeerTube', 'Owncast', 'Streamable',"]],
  'scripts/build.orig.txt': [
    // The snippet's optional 3D screen (screen-3d.test.js).
    ["    outFile: 'public/snippet.js',\n    noBuildMark: true\n  },", "    outFile: 'public/snippet.js',\n    noBuildMark: true\n  },\n  {\n    name: 'screen-3d',\n    sourceDir: 'src/screen-3d/',\n    entry: 'src/screen-3d/index.ts',\n    outFile: 'public/screen-3d.js',\n    noBuildMark: true\n  },"],
    ["  serverTarget('archive'),\n", "  serverTarget('archive'),\n  serverTarget('beatsaver'),\n  serverTarget('music'),\n  serverTarget('peertube'),\n  serverTarget('owncast'),\n  serverTarget('streamable'),\n  serverTarget('lyrics'),\n  serverTarget('lyrics-memory'),\n"],
    ["  serverTarget('models/blockedUser'),\n", "  serverTarget('models/blockedUser'),\n  serverTarget('models/lyricsFix'),\n"],
    // A large server file is in parts, built into its one file.
    ['async function buildServerTarget(', `${between('scripts/build.js', 'function partsDirOf(', 'async function buildServerTarget(')}async function buildServerTarget(`],
    [between('test/fixtures/scripts/build.orig.txt', "  const source = fs.readFileSync(path.join(ROOT, target.entry), 'utf8');", '  const body = result.code'),
      '  const code = hasParts(target) ? await bundleServerParts(target) : await compileServerFile(target);\n'],
    ["  const body = result.code.replace(/\\r\\n/g, '\\n').trimEnd();\n  const output = `${serverBannerFor(target)}", "  const body = code.replace(/\\r\\n/g, '\\n').trimEnd();\n  const output = `${serverBannerFor(target)}"]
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
