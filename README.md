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

-   `/src`: TypeScript source modules for frontend scripts built into `/public`.
    -   `/shared`: Shared TypeScript types for the Creator SDK, player state, commands and Core.
    -   `/core`: Modular TypeScript sources for `public/core.js`.
    -   `/playlist-panel`: Modular TypeScript sources for the in-world playlist panel.
    -   `/player`: Modular TypeScript sources for `public/player.js`.
    -   `/native-video`: Modular TypeScript sources for `public/native-video.js`.
    -   `/media-players`: Modular TypeScript sources for `public/media-players.js`.
    -   `/youtube`: Modular TypeScript sources for `public/yt-resolve.js`, `public/yt-potoken.js`, and `public/youtube-native.js`.
    -   `/tubi`: Modular TypeScript sources for `public/tubi-resolve.js` and `public/tubi-native.js`.
-   `/server`: Contains all backend Node.js code.
    -   `app.js`: The main application entry point, handling WebSocket connections, server logic, and the main tick loop.
    -   `/youtube`: Scraper for searching YouTube.
-   `/public`: Contains all frontend assets served to the client.
    -   `core.js`: Built classic script generated from `src/core/`, providing the core in-world player runtime and server communication.
    -   `media-players.js`: Built classic script generated from `src/media-players/`, providing `MediaSwitch` and non-YouTube browser playback adapters (video files, HLS, MPEG-TS, DASH, radio, Twitch and clips, VDO.Ninja, SDQ screen share, Bilibili, Vimeo, images, and notices).
    -   `native-video.js`: Built classic script generated from `src/native-video/`, managing the in-world Unity video player and Bilibili embed page screens, sync, warming, stalls, overlays, captions, and picture sharing.
    -   `playlist.js` & `karaoke.js`: The main entry-point scripts for embedding the player into a 3D scene.
    -   `playlist-panel.js`: Built classic script generated from `src/playlist-panel/` (committed so production deploys only need `npm install` and `npm start`).
    -   `player.js`: Built classic script generated from `src/player/`, managing the YouTube IFrame Player API, other media playback, sync, stall recovery, overlays, and world messaging.
    -   `yt-resolve.js`, `yt-potoken.js` & `youtube-native.js`: Built classic scripts generated from `src/youtube/`, resolving YouTube streams, captions, and BotGuard PO tokens in a hidden `youtube.com` browser for the in-world video player.
    -   `tubi-resolve.js` & `tubi-native.js`: Built classic scripts generated from `src/tubi/`, looking up Tubi search results, streams, ratings, and series episodes in a hidden `tubitv.com` browser.
    -   `/playlist` & `/karaoke`: The HTML, CSS, and JS for the separate management UIs.

## Building the TypeScript Scripts

The core player runtime (`src/core/`), the in-world playlist panel (`src/playlist-panel/`), the browser screen player page (`src/player/`), the in-world native video screen (`src/native-video/`), the browser non-YouTube media players (`src/media-players/`), and the YouTube and Tubi lookup scripts (`src/youtube/` and `src/tubi/`) are written in TypeScript (with shared types under `src/shared/`) and bundled into plain classic scripts under `public/` (`core.js`, `playlist-panel.js`, `player.js`, `native-video.js`, `media-players.js`, `yt-resolve.js`, `yt-potoken.js`, `youtube-native.js`, `tubi-resolve.js`, and `tubi-native.js`; the three page-injected scripts `yt-resolve.js`, `yt-potoken.js`, and `tubi-resolve.js` target ES5 syntax):

```bash
npm run typecheck   # run TypeScript strict type checking
npm run build       # rebuild the bundled public/*.js scripts from src/
npm test            # run the test suite (checks that built scripts match src/)
```

Commit the rebuilt `public/*.js` scripts alongside changes under `src/`.

## License

This project is licensed under the GNU General Public License v3.0 or later (GPL-3.0-or-later). See [LICENSE.md](LICENSE.md) for details.