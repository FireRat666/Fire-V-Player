/**
 * @fileoverview Main server entry point and application controller for Fire-V-Player.
 * Orchestrates Express web server, WebSocket real-time synchronization, YouTube integration,
 * room instances state tracking, debounced database persistence, and playback ticker loops.
 * @module server/app
 */

import { getInnertube, initializeDatabase, VERSION } from './app/deps.js';
import { App } from './app/app-class.js';

const app = new App();

/**
 * Boots the application: connects database, initiates cleanup loops,
 * starts ticker interval, and binds HTTP / WebSocket listeners.
 * @returns {Promise<void>}
 */
async function start(): Promise<void> {
  try {
    // Initialize the database connection, run migrations, and apply policies.
    // This single function call replaces all the previous setup logic.
    const { dbConnected } = await initializeDatabase();
    app.dbConnected = dbConnected;
    await app.blacklist.load();
    await app.lyricsMemory.load();

    // Schedule the periodic cleanup of old database records.
    const cleanupIntervalMs = 24 * 60 * 60 * 1000; // 24 hours in milliseconds
    app.cleanupLoop = setInterval(() => app.cleanupInactiveInstances(), cleanupIntervalMs);

    app.setupWebserver();
    app.mainLoop = setInterval(() => app.tickAllInstances(), 1000);

    const port = process.env.PORT || 3000;
    app.server.listen(port, () => {
      // Attach the connection handlers only AFTER the server is successfully listening.
      app.attachWebsocketListeners();
      console.log(`Video Player started and listening on port ${port}.${VERSION ? ` Version ${VERSION}.` : ''}`);
      // YouTube.js now, not when the first room needs it: getting it ready takes a while (19 s
      // seen), and while it did, a first visitor's short name for the world's video player
      // (/yt-hls/keep) came too late and their video fell back to the browser. A failure is logged there, and the next use tries again.
      setTimeout(() => getInnertube().catch(() => {}), 1000);
    });
  } catch (err) {
    console.error("Failed to start application:", err);
    process.exit(1);
  }
}

start();
export = app;
