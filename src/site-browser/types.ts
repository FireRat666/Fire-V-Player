// Types for public/site-browser.js and its Banter SDK globals.

import type {
  BSBrowserComponent,
  BSGameObject,
  BSVector3,
  SiteBrowserMessage,
  SiteBrowserOffer
} from '../shared';

export type { SiteBrowserMessage, SiteBrowserOffer };

export interface SiteDef {
  url: string;
  name: string;
  /** Its search page's address, which the words go on the end of. */
  search?: string;
}

export interface SiteBrowserOptions {
  parent: BSGameObject | null | undefined;
  position: BSVector3;
  onMessage: (msg: SiteBrowserMessage) => void;
  getVolume: () => number;
}

export interface SiteBrowserCore {
  makeObject(name: string, opts?: Record<string, unknown>): Promise<BSGameObject>;
  destroyObject(go: BSGameObject): void;
  addComponent<T>(go: BSGameObject, component: T): Promise<T>;
  bsComponent(name: string, settings: Record<string, unknown>, oldName: string, oldArgs: unknown[]): BSBrowserComponent;
}
