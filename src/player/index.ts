// Bundle entry point for public/player.js.
// Exposes bootstrapPlayer so the built footer starts the player with the exact
// `window.playerInstance = new Player();` line expected by tests.

export { bootstrapPlayer } from './bootstrap';
