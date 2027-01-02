// Base player bootstrap class for loading configuration, core runtime,
// and initializing in-world widgets or standalone players (public/base-player.js).

import { installBuildLoader } from './build-loader';
import type { BasePlayerCore, BasePlayerInstance, PlayerScriptSource } from './types';

installBuildLoader();

/**
 * Abstract foundation class for specialized players (e.g. PlaylistPlayer, KaraokePlayer).
 * Handles host URL resolution, protocol determination, script injection, and core initialization.
 */
export class BasePlayer implements BasePlayerInstance {
  currentScript: PlayerScriptSource | null;
  core!: BasePlayerCore;

  constructor(currentScript: PlayerScriptSource | null) {
    // The 'currentScript' is passed in from the child class (e.g., PlaylistPlayer)
    // because document.currentScript would be null for this dynamically loaded script.
    this.currentScript = currentScript;
  }

  /**
   * Resolves the authoritative backend host URL from APP_CONFIG or script origin.
   */
  getHostUrl(): string {
    let host: string | string[] | undefined = window.APP_CONFIG ? window.APP_CONFIG.HOST_URL : '';
    if (window.APP_CONFIG && typeof window.APP_CONFIG.resolveHostUrl === 'function') {
      host = window.APP_CONFIG.resolveHostUrl(host);
    } else if (Array.isArray(host)) {
      let currentScriptHost = '';
      if (this.currentScript && this.currentScript.src) {
        try {
          currentScriptHost = new URL(this.currentScript.src).host;
        } catch (_) {}
      }
      const clean = (h: string): string => String(h).replace(/^[a-zA-Z]+:\/\//, '').replace(/\/+$/, '').trim();
      host = host.find(h => clean(h) === currentScriptHost) || host[0];
    }
    if (typeof host === 'string') {
      host = host.replace(/^[a-zA-Z]+:\/\//, '').replace(/\/+$/, '').trim();
    }
    return host as string;
  }

  /**
   * Determines the network protocol ('http' or 'https') for connecting to the host.
   */
  getProtocol(host?: string): 'http' | 'https' {
    const targetHost = host || this.getHostUrl();
    if (this.currentScript && this.currentScript.src) {
      try {
        const scriptProto = new URL(this.currentScript.src).protocol;
        if (scriptProto === 'http:' || scriptProto === 'https:') {
          return scriptProto.replace(':', '') as 'http' | 'https';
        }
      } catch (_) {}
    }
    if (targetHost && (targetHost.startsWith('localhost') || targetHost.startsWith('127.0.0.1'))) {
      return 'http';
    }
    if (typeof location !== 'undefined' && location.protocol === 'http:') {
      return 'http';
    }
    return 'https';
  }

  /**
   * Executes the common bootstrapping sequence: loads config, injects core.js,
   * configures parameters, and initiates core engine.
   */
  async init(): Promise<void> {
    // This is the common initialization sequence shared by all player types.
    await this.setupConfigScript();
    const hostUrl = this.getHostUrl();
    if (window.APP_CONFIG) {
      window.APP_CONFIG.HOST_URL = hostUrl;
    }
    await this.setupCoreScript();
    if (!window.videoPlayerCore) throw new Error('core.js did not load.');
    this.core = window.videoPlayerCore as BasePlayerCore;
    this.core.hostUrl = hostUrl;
    this.core.hostProtocol = this.getProtocol(hostUrl);
    this.core.parseParams(this.currentScript);
    await this.core.setupCommandsScript();
    await this.core.init();
  }

  /**
   * Injects the `core.js` engine script element into the document.
   */
  setupCoreScript(): Promise<boolean> {
    const host = this.getHostUrl();
    const proto = this.getProtocol(host);
    return window.FireVPlayer!.loadOwnScript!(`${proto}://${host}/core.js`, 'core');
  }

  /**
   * Injects the `config.js` script element into the document.
   */
  setupConfigScript(): Promise<boolean> {
    const currentScriptUrl = new URL(this.currentScript!.src);
    return window.FireVPlayer!.loadOwnScript!(`${currentScriptUrl.origin}/config.js`, 'config');
  }
}
