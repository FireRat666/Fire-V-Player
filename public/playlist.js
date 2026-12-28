// Generated from src/bootstrap/ by `npm run build`. Do not edit directly.

(() => {
  // src/bootstrap/entry.ts
  function launchEntry(method) {
    const playerScript = document.currentScript;
    const currentScriptUrl = new URL(playerScript.src);
    const start = () => {
      window.FireVPlayer[method](playerScript);
    };
    if (window.FireVPlayer && window.FireVPlayer[method]) {
      start();
      return;
    }
    const s = document.createElement("script");
    s.setAttribute("src", `${currentScriptUrl.origin}/playlist-player.js?r=${Date.now()}`);
    s.addEventListener("load", start, false);
    s.addEventListener("error", () => console.error("Vidya: failed to load playlist-player.js"), false);
    document.body.appendChild(s);
  }

  // src/bootstrap/playlist.ts
  launchEntry("startPlaylistPlayer");
})();
