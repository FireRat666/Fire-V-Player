// World/BS SDK object helpers, transforms, icon buttons, notices/toasts, build marks,
// script loading, and page-shared volume scale.

import type {
  BSGameObject,
  BSGameObjectConfig,
  BSMaterialComponent,
  BSVector3,
  BSVector4,
  SingerLayoutParent,
  Vec3Tuple
} from '../shared';
import { ASSETS_URL, LAYER_UI, NOTICE_MS, STALE_NOTICE_MS } from './constants';
import type { CoreVolumeShare } from './external';
import type { CoreState, MakeImageOpts, MakeObjectOpts } from './types';

type ComponentCtor = new (...args: unknown[]) => unknown;

// The world's own volume scale, 0 to 1 (see setVolumeScale), shared by every player on the page.
// It's kept on the window so a player made later (or by a reloaded core.js) starts with it.
export function volumeShare(): CoreVolumeShare {
  return window.__fvpVolume || (window.__fvpVolume = { scale: 1, used: false, cores: new Set() });
}

export function getProtocol(core: CoreState): string {
  if (core.hostProtocol) return core.hostProtocol;
  if (core.hostUrl && (core.hostUrl.startsWith('localhost') || core.hostUrl.startsWith('127.0.0.1'))) {
    return 'http';
  }
  if (typeof location !== 'undefined' && location.protocol === 'http:') {
    return 'http';
  }
  return 'https';
}

export function getWsProtocol(core: CoreState): string {
  return core.getProtocol() === 'http' ? 'ws' : 'wss';
}

/**
 * The player's files on this page that came from another build than the page's, which
 * FireVPlayer.loadOwnScript couldn't load fresh, or that were loaded before core.js (such as
 * player.js or config.js) and say another build. Notes them and tells the viewer.
 */
export function checkBuildMarks(core: CoreState): void {
  const FVP = window.FireVPlayer || {};
  if (typeof FVP.addStaleFile !== 'function' || !FVP.realBuild || !FVP.realBuild(FVP.build)) return;
  const builds = FVP.builds || {};
  Object.keys(builds).forEach(name => {
    if (FVP.realBuild!(builds[name]) && builds[name] !== FVP.build) FVP.addStaleFile!(name, builds[name]);
  });
  core.warnStaleFiles();
}

/** The words for the warning about files from another build, or '' when there are none. */
export function staleFilesText(): string {
  const list = ((window.FireVPlayer || {}).staleFiles || []).map(x => `${x.name}.js`);
  if (!list.length) return '';
  return `Parts of the player on this device are out of date (${list.join(', ')}), so some things may not work. Rejoining, or restarting Banter, should fix it.`;
}

/** Tells the viewer about files from another build (on the panel, the screen and a toast), once for each new list. */
export function warnStaleFiles(core: CoreState): void {
  const text = core.staleFilesText();
  if (!text || text === core.staleWarned) return;
  core.staleWarned = text;
  core.notice(text, STALE_NOTICE_MS);
}

// ---------------------------------------------------------------- world objects (BS SDK)
//
// Everything in the world is a BS SDK GameObject. Script-tag positions and rotations use
// A-Frame's axes, where Z is mirrored from Unity's (the player once ran on the A-Frame bridge,
// and existing worlds still use those values), so they're converted here.

export function inWorld(core: CoreState): boolean {
  return !!(window.isBanter && window.BS && BS.GameObject && core.banterScene());
}

export function vec3<T extends Vec3Tuple | null>(str: unknown, def: T): Vec3Tuple | T {
  const p = String(str || '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
  if (p.length === 1 && !isNaN(p[0])) return [p[0], p[0], p[0]];
  return p.length >= 3 && !p.slice(0, 3).some(isNaN) ? [p[0], p[1], p[2]] : def;
}

export function toUnityPos([x, y, z]: Vec3Tuple): BSVector3 {
  return new BS.Vector3(x, y, -z);
}

export function toUnityEuler([x, y, z]: Vec3Tuple): BSVector3 {
  return new BS.Vector3(-x, -y, z);
}

export function toVector3([x, y, z]: Vec3Tuple): BSVector3 {
  return new BS.Vector3(x, y, z);
}

// The screen's world position, rotation and scale, in Unity values.
export function screenTransform(core: CoreState): SingerLayoutParent {
  return {
    position: core.toUnityPos(core.vec3(core.params.position, [0, 0, 0])),
    rotation: core.toUnityEuler(core.vec3(core.params.rotation, [0, 0, 0])),
    scale: core.toVector3(core.vec3(core.params.scale, [1, 1, 1]))
  };
}

// The SDK's components take a settings object (BS.Browser, BS.Plane, ...). Clients from before
// it only have the Banter* versions, which take the same settings in order.
export function modernSdk(): boolean {
  return !!BS.Scene && typeof BS.Browser === 'function';
}

export function bsComponent(
  core: CoreState,
  name: string,
  settings: Record<string, unknown>,
  oldName: string,
  oldArgs?: unknown[]
): unknown {
  const modernCtor = BS[name];
  if (core.modernSdk() && typeof modernCtor === 'function') return new (modernCtor as ComponentCtor)(settings);
  const oldCtor = BS[oldName];
  if (typeof oldCtor === 'function') return new (oldCtor as ComponentCtor)(...(oldArgs || []));
  throw new Error(`This client has neither BS.${name} nor BS.${oldName}.`);
}

export async function addComponent<T>(go: BSGameObject, component: T): Promise<T> {
  return (await go.AddComponent(component)) || component;
}

export async function makeObject(core: CoreState, name: string, opts: MakeObjectOpts = {}): Promise<BSGameObject> {
  const config: BSGameObjectConfig = { name };
  if (opts.parent) config.parent = opts.parent;
  if (opts.position) config.localPosition = opts.position;
  if (opts.rotation) config.localEulerAngles = opts.rotation;
  if (opts.quaternion) config.localRotation = opts.quaternion;
  if (opts.scale) config.localScale = opts.scale;
  if (opts.layer !== undefined) config.layer = opts.layer;
  const go = await new BS.GameObject(config).Async();
  // Cleaned up while this was being made: don't leave it in the world, and stop the build.
  if (core.destroyed) {
    try {
      if (go.Destroy) go.Destroy();
    } catch (e) {}
    throw new Error('The player was removed.');
  }
  core.worldObjects.push(go);
  return go;
}

// Takes objects off the world's list without destroying them (children whose parent is, or
// was, destroyed: they go with it).
export function forgetObjects(core: CoreState, list: Array<BSGameObject | null | undefined>): void {
  const gone = new Set(list.filter((o): o is BSGameObject => Boolean(o)));
  if (gone.size) core.worldObjects = core.worldObjects.filter(o => !gone.has(o));
}

// Destroying an object destroys everything under it too.
export function destroyObject(core: CoreState, go: BSGameObject | null | undefined): void {
  if (!go) return;
  core.worldObjects = core.worldObjects.filter(o => o !== go);
  if (go.destroyed) return;
  try {
    if (go.Destroy) go.Destroy();
  } catch (e) {
    console.warn(`[Core] Could not destroy ${go.name}:`, e);
  }
}

export function white(): BSVector4 {
  return new BS.Vector4(1, 1, 1, 1);
}

// A picture you click: a plane with the icon on it, and a thin collider on the UI layer.
// `alive`, when given, says whether the button is still wanted: once it isn't (its parent was
// removed meanwhile), no more parts are added, as the client fails on objects that are gone.
export async function makeIconButton(
  core: CoreState,
  name: string,
  parent: BSGameObject,
  position: BSVector3,
  size: number,
  iconUrl: string | undefined,
  callback: () => void,
  rotation?: BSVector3,
  alive?: () => boolean
): Promise<BSGameObject> {
  const go = await core.makeImage(name, parent, position, size, size, iconUrl, { rotation, layer: LAYER_UI, alive });
  if (alive && !alive()) return go;
  await core.addColliderBox(go, new BS.Vector3(size, size, 0.01), true);
  go.On('click', () => {
    if (core.blocked) return;
    // A swap button's pictures all take the look, so it shows on the one the press swaps to.
    (go.fvpPressGroup || [go]).forEach(g => core.pressLook(g));
    callback();
  });
  return go;
}

// A press on a world button shows: it shrinks a little and takes the accent picked in the
// panel's Settings for a moment (a world button has no hover look to go by).
export function pressLook(core: CoreState, go: BSGameObject): void {
  clearTimeout(go.fvpPressTimer);
  const material = go.fvpMaterial;
  const tint = core.accentTint();
  // Clients without SetActive hide a button by its scale (see setActive), so there the scale is
  // left alone.
  const scale = typeof go.SetActive === 'function' && typeof go.SetLocalScale === 'function';
  try {
    if (material) material.color = tint;
    if (scale) go.SetLocalScale!(new BS.Vector3(0.86, 0.86, 0.86));
  } catch (e) {}
  go.fvpPressTimer = setTimeout(() => {
    if (go.destroyed) return;
    try {
      if (material) material.color = core.white();
      if (scale) go.SetLocalScale!(new BS.Vector3(1, 1, 1));
    } catch (e) {}
  }, 220);
}

// The panel's accent (its light shade, as the white icons are tinted by it), from the panel, or
// as saved on this device before the panel is made. Teal when neither is there.
export function accentTint(core: CoreState): BSVector4 {
  let key: string | null | undefined = core.playlistPanel && core.playlistPanel.accent;
  if (!key) {
    try {
      key = localStorage.getItem('fvpPanelAccent');
    } catch (e) {}
  }
  const accents = typeof ACCENTS !== 'undefined' ? ACCENTS : null;
  const accent = accents && ((key ? accents[key] : undefined) || accents.teal);
  const m = /rgb\((\d+),\s*(\d+),\s*(\d+)\)/.exec(accent ? accent.bright : 'rgb(120, 220, 222)')!;
  return new BS.Vector4(Number(m[1]) / 255, Number(m[2]) / 255, Number(m[3]) / 255, 1);
}

// A flat picture, seen from -Z. Words are pictures too (assets/*Label.png): the world's own
// text shows as pink blocks on some clients.
export async function makeImage(
  core: CoreState,
  name: string,
  parent: BSGameObject,
  position: BSVector3,
  width: number,
  height: number,
  url: string | undefined,
  opts: MakeImageOpts = {}
): Promise<BSGameObject> {
  const go = await core.makeObject(name, { parent, position, rotation: opts.rotation, layer: opts.layer });
  if (opts.made) opts.made.push(go);
  const shader = 'Unlit/DiffuseTransparent';
  if (opts.alive && !opts.alive()) return go; // see makeIconButton
  await core.addComponent(go, core.bsComponent('Plane', { width, height }, 'BanterPlane', [width, height]));
  if (opts.alive && !opts.alive()) return go;
  // Kept for a button's press look (see pressLook).
  go.fvpMaterial = (await core.addComponent(
    go,
    core.bsComponent(
      'Material',
      { shaderName: shader, texture: url, color: core.white() },
      'BanterMaterial',
      [shader, url, core.white(), 0, true]
    )
  )) as BSMaterialComponent;
  return go;
}

export function assetUrl(file: string): string {
  return `${ASSETS_URL}/${file}`;
}

export function addColliderBox(core: CoreState, go: BSGameObject, size: BSVector3, isTrigger: boolean): Promise<unknown> {
  const center = new BS.Vector3(0, 0, 0);
  return core.addComponent(
    go,
    core.bsComponent('BoxCollider', { isTrigger, center, size }, 'BoxCollider', [isTrigger, center, size])
  );
}

export function setActive(go: BSGameObject | null | undefined, on: boolean): void {
  if (!go) return;
  try {
    if (typeof go.SetActive === 'function') Promise.resolve(go.SetActive(!!on)).catch(() => {});
    // Clients without SetActive: shrunk to nothing, collider and all, so it can't be clicked.
    else if (typeof go.SetLocalScale === 'function') {
      go.SetLocalScale(on ? new BS.Vector3(1, 1, 1) : new BS.Vector3(0.0001, 0.0001, 0.0001));
    }
  } catch (e) {
    console.warn(`[Core] Could not ${on ? 'show' : 'hide'} ${go.name}:`, e);
  }
}

// Something a viewer should know (a video moved to the browser, a quality drop): in the log, on
// the panel's status line, and on the screen, whichever screen is up or comes next (the world's
// player's words over the picture, or the screen page's, which gets it in its address).
export function notice(core: CoreState, text: string, ms: number = NOTICE_MS): void {
  console.log(`[Notice] ${text}`);
  core.screenNotice = { text, until: performance.now() + ms };
  if (core.playlistPanel) core.playlistPanel.setStatus(text, ms);
  core.showToast(text, ms);
}

/** The notice the screen should show now, or ''. */
export function currentNotice(core: CoreState): string {
  const n = core.screenNotice;
  return n && performance.now() < n.until ? n.text : '';
}

export function showToast(core: CoreState, text: string, duration: number = 3000): void {
  if (typeof Toastify !== 'undefined') {
    Toastify({
      text: text,
      duration: duration,
      // close: true,
      gravity: 'bottom', // `top` or `bottom`
      position: 'right', // `left`, `center` or `right`
      offset: {
        y: '3em' // Moves the toast up from the bottom edge
      },
      // stopOnFocus: true, // Prevents dismissing of toast on hover
      style: {
        background: `url(${core.assetUrl('Button_bg.png')}) center center no-repeat`,
        backgroundSize: 'cover',
        opacity: 0.7,
        fontSize: '2em',
        fontFamily: "'Roboto', sans-serif"
      }
      // onClick: function(){} // Callback after click
    }).showToast();
  }
}

export function generateGuestUser(core: CoreState): void {
  const id = core.getUniquId();
  window.user = { id, name: 'Guest ' + id };
  localStorage.setItem('user', JSON.stringify(window.user));
}

export function getUniquId(): string {
  return (Math.random() + 1).toString(36).substring(7);
}

export function makeAndAddElement<K extends keyof HTMLElementTagNameMap>(
  type: K,
  style?: Partial<CSSStyleDeclaration> | null,
  parent?: HTMLElement | null
): HTMLElementTagNameMap[K] {
  const element = document.createElement(type);
  // Pictures (thumbnails) are asked for without saying which page wants them: Bilibili's picture
  // server refuses ones asked for from other sites.
  if (type === 'img') (element as HTMLImageElement).referrerPolicy = 'no-referrer';
  Object.assign(element.style, style || {});
  (parent ? parent : document.body).appendChild(element);
  return element;
}

export async function setupToastify(core: CoreState): Promise<void> {
  if (typeof Toastify === 'undefined') {
    // Load CSS
    const cssLink = document.createElement('link');
    cssLink.rel = 'stylesheet';
    cssLink.type = 'text/css';
    cssLink.href = 'https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.css';
    document.head.appendChild(cssLink);
    core.createdElements.push(cssLink);

    // Load JS
    await core._loadExternalScript('https://cdn.jsdelivr.net/npm/toastify-js/src/toastify.min.js');
  }
}

export function _loadExternalScript(core: CoreState, url: string): Promise<void> {
  // Optional third-party scripts (e.g. Toastify) must never block start-up,
  // so resolve on error or after a timeout as well as on load.
  return new Promise(resolve => {
    const myScript = document.createElement('script');
    myScript.setAttribute('src', url);
    const timeout = setTimeout(() => {
      console.warn(`[Core] Timed out loading ${url}, continuing without it.`);
      resolve();
    }, 10000);
    myScript.addEventListener(
      'load',
      () => {
        clearTimeout(timeout);
        resolve();
      },
      false
    );
    myScript.addEventListener(
      'error',
      () => {
        clearTimeout(timeout);
        console.warn(`[Core] Failed to load ${url}, continuing without it.`);
        resolve();
      },
      false
    );
    document.body.appendChild(myScript);
    core.createdElements.push(myScript);
  });
}

export function setupSayNamesScript(core: CoreState, callback?: null): Promise<unknown> {
  return core.setupScript(callback, 'say-names', {
    'four-twenty': core.params['announce-four-twenty'] as string | undefined
  });
}

export function setupCommandsScript(core: CoreState, callback?: null): Promise<unknown> {
  return core.setupScript(callback, 'commands');
}

/**
 * Loads one of the player's own scripts, public/<name>.js. Through base-player.js's
 * FireVPlayer.loadOwnScript where there is one: by an address with this page's build in it, and
 * again by a new address if it came from another build (see there). The viewer is told if it
 * still did (warnStaleFiles). Language files aren't checked, nor say-names.js and
 * media-players.js, which can't run twice.
 */
export function setupScript(
  core: CoreState,
  _callback: null | undefined,
  name: string,
  attrs?: Record<string, string | undefined>
): Promise<unknown> {
  const FVP = window.FireVPlayer || {};
  if (typeof FVP.loadOwnScript === 'function') {
    // Nor media-players.js, which has no build mark (so it would always look out of date) and
    // can't run twice either.
    const check = !name.includes('/') && name !== 'say-names' && name !== 'media-players';
    return FVP.loadOwnScript(`${core.getProtocol()}://${core.hostUrl}/${name}.js`, name, {
      attrs,
      check,
      track: s => core.createdElements.push(s)
    }).then(ok => {
      if (!ok) console.error(`[Core] Failed to load ${name}.js`);
      core.warnStaleFiles();
    });
  }
  return new Promise(resolve => {
    const myScript = document.createElement('script');
    myScript.setAttribute('src', `${core.getProtocol()}://${core.hostUrl}/${name}.js`);
    if (attrs) {
      Object.keys(attrs).forEach(k => {
        myScript.setAttribute(k, attrs[k] as string);
      });
    }
    myScript.addEventListener('load', resolve, false);
    myScript.addEventListener(
      'error',
      () => {
        console.error(`[Core] Failed to load ${name}.js`);
        resolve(undefined);
      },
      false
    );
    core.createdElements.push(myScript);
    document.body.appendChild(myScript);
  });
}
