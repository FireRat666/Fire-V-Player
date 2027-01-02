// Script loader and build-version verification helpers installed on window.FireVPlayer
// by public/base-player.js.

import { installOpenPlaylist } from '../shared';

export interface LoadOwnScriptOptions {
  attrs?: Record<string, string | undefined>;
  check?: boolean;
  track?: (el: HTMLScriptElement) => void;
}

// Loading the player's own scripts so that a browser can't mix builds. Banter's browsers can keep a
// script and hand it out again even though the server asks them to check back each time, so a
// page could get core.js from one build and playlist-panel.js from another, which breaks in odd
// ways ("this.core.youtubeTracks is not a function"). Each script says which build it's from (the
// line at its top). This file is always loaded by an address with the time in it (see
// playlist-player.js, player.js), so nothing has kept it and its build is this page's build.
export function installBuildLoader(): void {
  const FVP = (window.FireVPlayer = window.FireVPlayer || {});
  installOpenPlaylist();
  /** Whether a build mark is a real build: not empty, and not the mark itself (a file the server didn't stamp, as in tests). */
  FVP.realBuild = (b: unknown): boolean => typeof b === 'string' && b !== '' && b.indexOf('__FVP') === -1;
  const own = FVP.builds && FVP.builds['base-player'];
  if (FVP.realBuild(own)) FVP.build = own;

  /**
   * Notes a script that is still from another build after loading it again, for the warning the
   * viewer gets (Core.warnStaleFiles, and the panel's own check).
   */
  FVP.addStaleFile = (name: string, build?: string): void => {
    const list = (FVP.staleFiles = FVP.staleFiles || []);
    if (list.some(x => x.name === name)) return;
    list.push({ name, build: build || '' });
    console.error(`Vidya: ${name}.js is still from ${build ? `build ${build}` : 'an older build'}, not ${FVP.build}: this device keeps handing out an old copy, so parts of the player may not work.`);
  };

  /** An own script's address with this page's build in it (?v=), and the time too (&r=) for one nothing has kept. */
  const address = (url: string, fresh = false): string => {
    const build = FVP.realBuild!(FVP.build) ? FVP.build! : '';
    const query = [build && `v=${encodeURIComponent(build)}`, fresh && `r=${Date.now()}`].filter(Boolean).join('&');
    return query ? `${url}?${query}` : url;
  };

  /**
   * Has the browser fetch scripts that are needed soon, without running them, so they arrive
   * together while something else is waited for instead of one after the other. loadOwnScript then
   * asks for the same addresses. Nothing waits on these, and one that fails is fetched again then.
   */
  FVP.preloadScripts = (urls: string[], own = true): void => {
    urls.forEach(url => {
      const link = document.createElement('link');
      link.setAttribute('rel', 'preload');
      link.setAttribute('as', 'script');
      link.setAttribute('href', own ? address(url) : url);
      document.body.appendChild(link);
    });
  };

  /**
   * Loads one of the player's own scripts by an address with this page's build in it (?v=), which
   * no browser has kept from another build. A script that still says it's from another build is
   * loaded once more by an address with the time in it (&r=), and if it's still from another
   * build it goes in FVP.staleFiles.
   */
  FVP.loadOwnScript = async (
    url: string,
    name: string,
    { attrs, check = true, track }: LoadOwnScriptOptions = {}
  ): Promise<boolean> => {
    const build = FVP.realBuild!(FVP.build) ? FVP.build! : '';
    const builds = (FVP.builds = FVP.builds || {});
    const load = (fresh: boolean): Promise<boolean> => new Promise(resolve => {
      const s = document.createElement('script');
      s.setAttribute('src', address(url, fresh));
      if (attrs) Object.keys(attrs).forEach(k => s.setAttribute(k, attrs[k] as string));
      s.addEventListener('load', () => resolve(true), false);
      s.addEventListener('error', () => resolve(false), false);
      if (track) track(s);
      document.body.appendChild(s);
    });
    // Its mark goes first, so a copy from before builds were marked (which sets none) shows.
    if (check) delete builds[name];
    if (!(await load(false))) return false;
    // Up to date now: an earlier note that it wasn't (an earlier load of it) goes.
    const fresh = (): boolean => {
      if (FVP.staleFiles) FVP.staleFiles = FVP.staleFiles.filter(x => x.name !== name);
      return true;
    };
    if (!check || !build) return true;
    if (builds[name] === build) return fresh();
    const first = builds[name];
    console.warn(`Vidya: ${name}.js came from ${first ? `build ${first}` : 'an older build'}, not ${build}, so it's loaded again.`);
    delete builds[name];
    const again = await load(true);
    if (builds[name] === build) {
      console.log(`Vidya: ${name}.js is from build ${build} now.`);
      return fresh();
    }
    // Not loaded again: the first copy is still the one here. One that loaded without a mark is older than marks.
    if (!again && first !== undefined) builds[name] = first;
    FVP.addStaleFile!(name, builds[name]);
    return true;
  };
}
