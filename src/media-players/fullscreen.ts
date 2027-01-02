// Exits fullscreen immediately whenever any embedded player enters it, because fullscreen
// breaks the in-world screen until the space is rejoined.

export function installFullscreenGuard(): void {
  // Fullscreen breaks the in-world screen until the space is rejoined, so leave it at once if any
  // embedded player (or its controls) asks for it.
  ['fullscreenchange', 'webkitfullscreenchange'].forEach(name =>
    document.addEventListener(name, () => {
      const el = document.fullscreenElement || document.webkitFullscreenElement;
      if (!el) return;
      console.log('Fire-V-Player: leaving fullscreen');
      try {
        (document.exitFullscreen || document.webkitExitFullscreen)!.call(document);
      } catch (e) {}
    })
  );
}
