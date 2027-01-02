# Fire-V-Player

## [Setup Guide](https://firer.at/pages/FireVPlayer/)

A collaborative, embeddable YouTube video player designed for virtual worlds inside Banter VR. It allows users to create shared playlists, vote on songs, and watch together in a synchronized real-time environment.

It features a persistent state using a PostgreSQL database, making it suitable for platforms like Render where instances may sleep and restart.

## Features

-   **Two Distinct Modes:** Choose between a collaborative **Playlist Mode** or a turn-based **Karaoke Mode**.
-   **Real-time Sync:** High-precision synchronization of video playback using playback rate adjustments for smooth, sub-second corrections.
-   **Persistent State:** Shared playlists and player settings are saved to a database, surviving server restarts.
-   **Robust Host Controls:** A host can lock the playlist, reorder songs, skip, and manage permissions.
-   **Flexible Permissions:** Features a "Take Over" mode for hostless rooms and a democratic voting system for song selection.
-   **Rich Content:** Easily search YouTube or import entire playlists.
-   **VR-Ready:** Designed for 3D environments with features like volume that fades with distance, in-world UI, and hand controls.
-   **Automated Maintenance:** Stale, inactive instances are automatically purged from the database to keep it lean.

## Documentation

-   **[Usage & Embedding Guide](USAGE.md)**: Learn how to embed the player and see a full reference of all available parameters.
-   **[Deployment Guide](DEPLOYMENT.md)**: Instructions for setting up a local development environment and deploying to production on Render.

## Project Structure

-   `/src`: TypeScript source modules for frontend scripts built into `/public`, backend server modules built into `/server`, and CLI scripts built into `/scripts`.
    -   `/shared`: Shared TypeScript types for the Creator SDK, player state, commands, Core, server modules, and helper scripts.
    -   `/bootstrap`: Modular TypeScript sources for `public/playlist-player.js`, `public/snippet.js`, `public/base-player.js`, `public/playlist.js`, and `public/karaoke.js`.
    -   `/commands`: TypeScript source for `public/commands.js`.
    -   `/core`: Modular TypeScript sources for `public/core.js`.
    -   `/helpers`: TypeScript sources for `public/fit-screen.js` and `public/say-names.js`.
    -   `/i18n`: Modular TypeScript sources for `public/i18n.js`.
    -   `/media-players`: Modular TypeScript sources for `public/media-players.js`.
    -   `/media-sources`: Modular TypeScript sources for `public/media-sources.js`.
    -   `/native-video`: Modular TypeScript sources for `public/native-video.js`.
    -   `/player`: Modular TypeScript sources for `public/player.js`.
    -   `/playlist-panel`: Modular TypeScript sources for the in-world playlist panel.
    -   `/qr`: Modular TypeScript sources for `public/qr.js`.
    -   `/screen-3d`: Source for `public/screen-3d.js`, the snippet's optional 3D screen (its Unity file, `3d-screen.bee`, is in the GitHub releases).
    -   `/scripts`: TypeScript sources for `scripts/build.js` and `scripts/translate-i18n.js`.
    -   `/server`: TypeScript sources for the Node.js server modules compiled into `/server` (including `app.ts`, `/config`, `/handlers`, `/models`, and `/youtube`).
    -   `/site-browser`: Modular TypeScript sources for `public/site-browser.js`.
    -   `/lyrics`: When timed lyrics (LRCLIB) show and which line is sung now, shared by `public/player.js` and `public/native-video.js`.
    -   `/tubi`: Modular TypeScript sources for `public/tubi-resolve.js` and `public/tubi-native.js`.
    -   `/youtube`: Modular TypeScript sources for `public/yt-resolve.js`, `public/yt-potoken.js`, and `public/youtube-native.js`.
-   `/scripts`: Compiled Node.js CommonJS CLI scripts generated from `/src/scripts/` (plus hand-edited `i18n-fixes.json`).
    -   `build.js`: Rebuilds `/public`, `/server`, and `/scripts` from `/src`.
    -   `translate-i18n.js`: Extracts playlist panel strings and updates `/public/i18n/` with LibreTranslate.
-   `/server`: Contains the compiled backend Node.js CommonJS modules generated from `/src/server/` (plus `/migrations`), committed so production deploys only need `npm install` and `npm start`.
    -   `app.js`: The main application entry point, handling WebSocket connections, server logic, and the main tick loop.
    -   `/youtube`: Scraper for searching YouTube.
-   `/public`: Contains all frontend assets served to the client (built scripts are committed so production deploys only need `npm install` and `npm start`).
    -   `base-player.js`, `playlist-player.js`, `snippet.js`, `playlist.js` & `karaoke.js`: Built classic scripts generated from `src/bootstrap/`, handling script-tag and Creator SDK `<bs-snippet>` entry points, build-mark checking, and player startup.
    -   `commands.js`: Built classic script (also loaded by the server via `require`) generated from `src/commands/`.
    -   `core.js`: Built classic script generated from `src/core/`, providing the core in-world player runtime and server communication.
    -   `fit-screen.js` & `say-names.js`: Built classic scripts generated from `src/helpers/`, handling screen viewport scaling and in-world TTS announcer loading.
    -   `i18n.js`: Built classic script generated from `src/i18n/`, managing the panel's language selection and translations in `/public/i18n/`.
    -   `screen-3d.js`: Built classic script generated from `src/screen-3d/`, the optional 3D screen, loaded only for `screen-3d="true"`.
    -   `media-players.js`: Built classic script generated from `src/media-players/`, providing `MediaSwitch` and non-YouTube browser playback adapters (video files, HLS, MPEG-TS, DASH, radio, Twitch and clips, VDO.Ninja, SDQ screen share, Bilibili, Vimeo, images, BeatSaver and Audius songs, SoundCloud, Mixcloud, and notices).
    -   `media-sources.js`: Built classic script (also loaded by the server via `require`) generated from `src/media-sources/`, classifying media links and trust/maturity rules.
    -   `native-video.js`: Built classic script generated from `src/native-video/`, managing the in-world Unity video player and Bilibili and Audiomack embed page screens, sync, warming, stalls, overlays, captions, lyrics, and picture sharing.
    -   `playlist-panel.js`: Built classic script generated from `src/playlist-panel/`.
    -   `player.js`: Built classic script generated from `src/player/`, managing the YouTube IFrame Player API, other media playback, sync, stall recovery, overlays, and world messaging.
    -   `qr.js`: Built classic script (also usable via `require`) generated from `src/qr/`, generating alphanumeric QR codes for short links.
    -   `site-browser.js`: Built classic script generated from `src/site-browser/`, managing the in-world Browse window and injected page helper script.
    -   `yt-resolve.js`, `yt-potoken.js` & `youtube-native.js`: Built classic scripts generated from `src/youtube/`, resolving YouTube streams, captions, and BotGuard PO tokens in a hidden `youtube.com` browser for the in-world video player.
    -   `tubi-resolve.js` & `tubi-native.js`: Built classic scripts generated from `src/tubi/`, looking up Tubi search results, streams, ratings, and series episodes in a hidden `tubitv.com` browser.
    -   `config.js`: Hand-edited deployment configuration.
    -   `/i18n`: Per-language translation dictionaries loaded by `i18n.js`.

## Building the TypeScript Scripts

All classic runtime scripts under `public/` (except the hand-edited `config.js` and the translation files under `public/i18n/`) are written in TypeScript under `src/` (with shared types under `src/shared/`) and bundled into plain classic scripts under `public/` (`playlist-panel.js`, `core.js`, `player.js`, `native-video.js`, `media-players.js`, `yt-resolve.js`, `yt-potoken.js`, `youtube-native.js`, `tubi-resolve.js`, `tubi-native.js`, `media-sources.js`, `commands.js`, `site-browser.js`, `playlist-player.js`, `snippet.js`, `base-player.js`, `qr.js`, `i18n.js`, `fit-screen.js`, `say-names.js`, `playlist.js`, and `karaoke.js`; `commands.js`, `yt-resolve.js`, `yt-potoken.js`, and `tubi-resolve.js` target ES5 syntax). All Node.js server modules under `server/` (except `server/migrations/`) are written in TypeScript under `src/server/` and compiled standalone to plain CommonJS under `server/`. The build and translation scripts under `scripts/` (`build.js` and `translate-i18n.js`; `scripts/i18n-fixes.json` is hand-edited) are written in TypeScript under `src/scripts/` and compiled standalone to plain CommonJS under `scripts/`:

```bash
npm run typecheck   # run TypeScript strict type checking (frontend, server, and scripts)
npm run build       # rebuild public/*.js, server/**/*.js, and scripts/*.js from src/
npm test            # run the test suite (checks that built files match src/)
```

Commit the rebuilt `public/*.js`, `server/**/*.js`, and `scripts/*.js` files alongside changes under `src/`. Because `scripts/build.js` builds itself last (and only writes after every source compiles), if `scripts/build.js` ever gets broken you can restore it with `git checkout -- scripts/build.js`.

## License

This project is licensed under the GNU General Public License v3.0 or later (GPL-3.0-or-later). See [LICENSE.md](LICENSE.md) for details.