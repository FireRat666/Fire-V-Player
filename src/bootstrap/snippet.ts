// Creator SDK / Banter snippet entry point for Fire-V-Player (<bs-snippet>) (public/snippet.js).
// Adapts Unity Inspector coordinate systems, transforms Euler rotations, handles
// control-follow-screen offsets, and launches the player instance.

import { installOpenPlaylist } from '../shared';
import type { Vec3Tuple } from '../shared';
import {
  KIND,
  baseName,
  convert,
  fmt,
  qEuler,
  qMul,
  qRotate,
  qToEuler,
  round,
  vec
} from './snippet-math';
import type { TransformKind } from './snippet-math';
import type { PlayerMode, PlayerScriptSource } from './types';

function initSnippet(): void {
  installOpenPlaylist();
  const SNIPPET_NAME = 'fire-v-player';
  // Read synchronously as the script loads (never after an await or DOMContentLoaded).
  const thisScript = document.currentScript;

  /**
   * Adapts a `<bs-snippet>` DOM element to provide the interface expected by `BasePlayer` / `playlist-player.js`.
   */
  const adapter = (el: Element): PlayerScriptSource & { mode: PlayerMode } => {
    const ownSrc = thisScript && 'src' in thisScript ? thisScript.src : '';
    const scriptUrl = new URL(el.getAttribute('script') || ownSrc || 'https://vidya.firer.at/snippet.js', location.href);
    const attr = (name: string): string => (el.getAttribute(name) || '').trim();

    // controls-follow-screen: button-position / playlist-panel-position (and their rotations) are
    // offsets from the screen instead of world values, so they move with it. Their gizmos then
    // don't line up, as a gizmo can only show a setting's own value.
    const follow = attr('controls-follow-screen') === 'true';
    // The screen's own, as core.js setOrDefault reads it: the snippet's, else the page address's
    // (in the script tag's convention, which convert turns back, as it's its own inverse).
    const screenVec = (name: string, kind: TransformKind): Vec3Tuple => {
      if (el.getAttribute(name)) return vec(attr(name), [0, 0, 0]); // untrimmed, as core.js sees it
      const q = new URLSearchParams(location.search).get(name);
      return q ? vec(convert(q, kind), [0, 0, 0]) : [0, 0, 0];
    };
    const screenPos = screenVec('position', 'pos');
    const screenQ = qEuler(screenVec('rotation', 'rot'));

    /**
     * Parses a 3D vector and returns it only if at least one component is non-zero (non-default).
     */
    const setVec = (name: string): Vec3Tuple | null => {
      const v = vec(attr(name), null);
      return v && v.some(n => n !== 0) ? v : null;
    };

    /**
     * Computes relative attribute value when controls-follow-screen is active.
     */
    const relative = (name: string): string | null | undefined => {
      if (name === 'playlist-panel-position') return null; // the panel's own offset mode handles it
      if (name === 'playlist-panel-offset') {
        const v = attr('playlist-panel-position') || attr('playlist-panel-offset');
        return v ? convert(v, 'pos') : null;
      }
      const base = baseName(name);
      // A panel's place for another button follows the screen like a row of buttons does.
      if (base === 'button-position' || base === 'own-panel-position') {
        // "0 0 0" counts as empty (see below), so the buttons go under the screen (the first row)
        // or the row isn't made (the others, see core.js parseParams).
        const off = setVec(name);
        if (!off) return null;
        const r = qRotate(screenQ, off);
        return convert(fmt(round([screenPos[0] + r[0], screenPos[1] + r[1], screenPos[2] + r[2]])), 'pos');
      }
      if (base === 'button-rotation' || base === 'own-panel-rotation') {
        const rot = vec(attr(name), null);
        if (!rot) return null;
        // A panel's unset turn is its row's (core's default), not the screen's.
        if (base === 'own-panel-rotation' && rot.every(n => n === 0)) return null;
        const e = qToEuler(qMul(screenQ, qEuler(rot)));
        // A row set to undo the screen's turn comes out as no turn at all, "0 0 0", which core.js
        // reads as unset (and turns the row with the screen): 360 is the same and isn't.
        // Only for a row with a rotation of its own; "0 0 0" stays the screen's rotation.
        if (e.every(n => n === 0) && rot.some(n => n !== 0)) e[0] = 360;
        return convert(fmt(e), 'rot');
      }
      return undefined;
    };

    // The singer button (karaoke). With a position it's placed in the world (or from the screen,
    // with controls-follow-screen) instead of from the buttons. Its rotation then defaults to
    // the script tag's tilt (-30 180 0 in A-Frame, 30 -180 0 in Unity) turned with the screen.
    // "0 0 0" counts as empty, like button-position: snippets default these to 0 0 0 so Unity
    // shows X, Y and Z fields (an empty value shows as a single text box).
    const SINGER_TILT: Vec3Tuple = [30, -180, 0];
    /**
     * Resolves position, rotation, or coordinate space for karaoke's Singers button.
     */
    const singer = (name: string): string | null | undefined => {
      const pos = setVec('singer-button-position');
      if (!pos) return name === 'singer-button-space' ? null : setVec(name) ? undefined : null; // the default, from the buttons
      if (name === 'singer-button-space') return 'world';
      if (name === 'singer-button-position') {
        if (!follow) return convert(fmt(pos), 'pos');
        const r = qRotate(screenQ, pos);
        return convert(fmt(round([screenPos[0] + r[0], screenPos[1] + r[1], screenPos[2] + r[2]])), 'pos');
      }
      const rot = setVec('singer-button-rotation');
      if (rot && !follow) return convert(fmt(rot), 'rot');
      return convert(fmt(qToEuler(qMul(screenQ, qEuler(rot || SINGER_TILT)))), 'rot');
    };

    const karaoke = attr('karaoke').toLowerCase() === 'true' || attr('mode').toLowerCase() === 'karaoke';
    const mode: PlayerMode = karaoke ? 'karaoke' : 'playlist';
    return {
      mode,
      src: `${scriptUrl.origin}/${karaoke ? 'karaoke' : 'playlist'}.js`,
      snippet: el,
      getAttribute(name: string): string | null {
        // Not the element's own "instance" (BSSnippet's per-placement id): without a room the
        // player falls back to the space URL.
        if (name === 'instance') return el.getAttribute('room') || null;
        // That per-placement id, for a room of its own in Unity play mode (core.js setRoom).
        if (name === 'placement-id') return el.getAttribute('instance') || null;
        // Whether a row's offset is set, with controls-follow-screen, for core.js: one set to put
        // the row exactly at the world's origin comes out as "0 0 0", which alone reads as unset.
        const isSet = /^(button(?:-\d+)?-position|playlist-panel-\d+-position|singer-panel-position)-is-set$/.exec(name);
        if (isSet) return follow && setVec(isSet[1]) ? 'true' : null;
        if (name === 'singer-button-space' || name === 'singer-button-position' || name === 'singer-button-rotation') {
          const v = singer(name);
          if (v !== undefined) return v;
        }
        if (follow) {
          const v = relative(name);
          if (v !== undefined) return v;
        }
        const v = el.getAttribute(name);
        const kind = KIND[baseName(name)];
        if (v == null || v === '' || !kind) return v;
        return convert(v, kind);
      }
    };
  };

  /** Dynamically loads external script. */
  const loadScript = (src: string): Promise<boolean> => new Promise(resolve => {
    const s = document.createElement('script');
    s.setAttribute('src', src);
    s.addEventListener('load', () => resolve(true), false);
    s.addEventListener('error', () => { console.error(`Vidya (snippet): failed to load ${src}`); resolve(false); }, false);
    document.body.appendChild(s);
  });

  /** Finds snippet elements, constructs adapted source, and launches player. */
  const run = async (): Promise<void> => {
    // altvr.app accepts the slug in any case and the Unity SDK names the element after what was
    // typed (e.g. "Fire-V-Player"), so match the name without caring about case.
    const els = Array.from(document.querySelectorAll('bs-snippet'))
      .filter(el => (el.getAttribute('name') || '').trim().toLowerCase() === SNIPPET_NAME);
    if (!els.length) {
      console.warn(`Vidya (snippet): no <bs-snippet name="${SNIPPET_NAME}"> found.`);
      return;
    }
    if (els.length > 1) {
      console.warn('Vidya (snippet): only one Fire-V-Player per world is supported; using the first.');
    }
    const source = adapter(els[0]);
    if (!(window.FireVPlayer && window.FireVPlayer.startPlayer)) {
      // By an address no browser has kept (see base-player.js).
      const ok = await loadScript(`${new URL(source.src).origin}/playlist-player.js?r=${Date.now()}`);
      if (!ok) return;
    }
    console.log(`Vidya (snippet): starting in ${source.mode} mode.`);
    window.FireVPlayer!.startPlayer!(source, source.mode);

    // The optional 3D screen, which shows what the player plays. It's only fetched when it's on.
    if ((els[0].getAttribute('screen-3d') || '').trim().toLowerCase() === 'true') {
      const ok = await loadScript(`${new URL(source.src).origin}/screen-3d.js?r=${Date.now()}`);
      if (ok) window.FireVPlayer!.startScreen3d!(els[0]);
    }
  };

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run);
  else run();
}

initSnippet();
