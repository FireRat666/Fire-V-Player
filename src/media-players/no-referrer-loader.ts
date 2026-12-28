// Fetch-based hls.js loader that omits the Referer header for servers that refuse
// cross-origin requests with a Referer (such as NASA+).

import type {
  HlsLoaderCallbacks,
  HlsLoaderConfig,
  HlsLoaderContext,
  HlsLoaderStats
} from './external';

/**
 * An hls.js loader that loads with fetch and sends no Referer, for streams whose servers refuse
 * requests from other sites' pages (NASA+). hls.js's own loader uses XHR, which always sends one.
 */
export class NoReferrerLoader {
  stats: HlsLoaderStats;
  controller: AbortController | null;
  timer?: ReturnType<typeof setTimeout>;

  constructor() {
    this.stats = {
      aborted: false,
      loaded: 0,
      retry: 0,
      total: 0,
      chunkCount: 0,
      bwEstimate: 0,
      loading: { start: 0, first: 0, end: 0 },
      parsing: { start: 0, end: 0 },
      buffering: { start: 0, first: 0, end: 0 }
    };
    this.controller = null;
  }

  load(
    context: HlsLoaderContext,
    config: HlsLoaderConfig | null | undefined,
    callbacks: HlsLoaderCallbacks
  ): void {
    const stats = this.stats;
    stats.loading.start = performance.now();
    const controller = (this.controller = new AbortController());
    const headers: Record<string, string> = {};
    if (context.rangeEnd) headers.Range = `bytes=${context.rangeStart || 0}-${context.rangeEnd - 1}`;
    // A request ends once: by timing out, failing or loading. Whatever comes after (the fetch
    // failing because the timeout aborted it, say) is ignored, as is everything after abort().
    let settled = false;
    const settle = (): boolean => {
      if (settled || stats.aborted) return false;
      settled = true;
      clearTimeout(timer);
      return true;
    };
    const timer = setTimeout(() => {
      if (!settle()) return;
      controller.abort();
      callbacks.onTimeout(stats, context, null);
    }, (config && config.timeout) || 20000);
    this.timer = timer;
    fetch(context.url, { referrerPolicy: 'no-referrer', credentials: 'omit', signal: controller.signal, headers })
      .then(res => {
        if (settled || stats.aborted) return null;
        stats.loading.first = Math.max(performance.now(), stats.loading.start);
        if (!res.ok) {
          if (settle()) callbacks.onError({ code: res.status, text: res.statusText }, context, res, stats);
          return null;
        }
        const read: Promise<string | ArrayBuffer> =
          context.responseType === 'arraybuffer' ? res.arrayBuffer() : res.text();
        return read.then(data => {
          if (!settle()) return;
          stats.loading.end = Math.max(performance.now(), stats.loading.first);
          stats.loaded = stats.total = typeof data === 'string' ? data.length : data.byteLength;
          callbacks.onSuccess({ url: res.url, data, code: res.status }, stats, context, res);
        });
      })
      .catch((err: Error) => {
        if (settle()) callbacks.onError({ code: 0, text: err.message }, context, null, stats);
      });
  }

  abort(): void {
    this.stats.aborted = true;
    clearTimeout(this.timer);
    if (this.controller) this.controller.abort();
  }

  destroy(): void {
    this.abort();
  }
}
