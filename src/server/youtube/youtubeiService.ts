/**
 * @fileoverview Dynamic loader and singleton manager for the Innertube (`youtubei.js`) library.
 * Configures YouTube authentication cookies, custom AST runtime parsers, playlist continuation patches,
 * and initialization timeouts with retry support.
 * @module server/youtube/youtubeiService
 */

import type InnertubeType from 'youtubei.js';
import type { Helpers, Types, YT, YTNodes } from 'youtubei.js';

type YouTubeiModule = typeof import('youtubei.js') & {
  InnertubeError?: new (message: string) => Error;
};

interface ContinuationItemViewRaw {
  trigger?: unknown;
  continuationCommand?: unknown;
}

interface VerticalProductCardRaw {
  title?: unknown;
  thumbnail?: unknown;
  navigationEndpoint?: unknown;
  price?: unknown;
  accessibilityTitle?: unknown;
  merchantName?: unknown;
  fromMerchantText?: unknown;
  showOpenInNewIcon?: unknown;
  useNewStyle?: unknown;
  dealsData?: { currentPrice?: unknown };
  priceReplacementText?: unknown;
}

interface ContinuationNodeLike {
  endpoint?: {
    call(actions: unknown, options: { parse: boolean }): Promise<unknown>;
  };
}

interface PatchedPlaylistInstance extends YT.Playlist {
  _isPatched?: boolean;
}

interface FeedPrototypeLike {
  has_continuation?: boolean;
  getContinuationData: (this: PatchedPlaylistInstance) => Promise<unknown>;
}

let innertubePromise: Promise<InnertubeType> | null = null;
const INIT_TIMEOUT_MS = 20000;
let libraryPromise: Promise<YouTubeiModule> | null = null;

/**
 * Dynamically imports the `youtubei.js` ESM package, memoizing the import promise.
 * Resets the cache on error to allow subsequent callers to retry.
 *
 * @returns {Promise<any>} The imported `youtubei.js` module.
 * @throws {Error} If importing the package fails.
 */
async function getLibrary(): Promise<YouTubeiModule> {
  if (!libraryPromise) {
    libraryPromise = import('youtubei.js').catch((err: unknown) => {
      console.error('Failed to import youtubei.js:', err);
      libraryPromise = null; // Reset so next caller can retry
      throw err;
    });
  }
  return libraryPromise;
}

/**
 * Returns the singleton Innertube client. A call that joins an initialization already under way
 * (such as the server's warmup at start, see app.js) starts a fresh one, once, if that one fails:
 * YouTube may be reachable again by then, and the request shouldn't fail with the warmup. One that
 * succeeds is shared as before.
 *
 * @returns {Promise<any>} The initialized Innertube client instance.
 * @throws {Error} If initialization fails or exceeds timeout.
 */
async function getInnertube(): Promise<InnertubeType> {
  const joined = innertubePromise;
  if (!joined) return startInnertube();
  try {
    return await joined;
  } catch (err) {
    // Its catch has cleared innertubePromise: the first caller here starts the new one, the rest join it.
    return startInnertube();
  }
}

/**
 * Initializes (or joins the initialization of) the singleton Innertube client.
 * Registers custom node parsers (`ContinuationItemView`, `VerticalProductCard`), applies
 * prototype patches for playlist items and continuations, and configures authentication cookies.
 *
 * @returns {Promise<any>} The initialized Innertube client instance.
 * @throws {Error} If initialization fails or exceeds timeout.
 */
function startInnertube(): Promise<InnertubeType> {
  if (!innertubePromise) {
    innertubePromise = (async () => {
      console.log('Loading youtubei.js dynamically...');
      const library = await getLibrary();
      const { Innertube, Parser, Helpers, YTNodes, YT, InnertubeError, Log, Misc } = library;
      const { YTNode } = Helpers;
      const { NavigationEndpoint } = YTNodes;

      // Suppress JIT parser warnings by setting log level to ERROR
      if (Log && Log.setLevel && Log.Level) {
        Log.setLevel(Log.Level.ERROR);
        console.log('Configured YouTube.js log level to ERROR.');
      }

      if (!Parser.hasParser('ContinuationItemView')) {
        class ContinuationItemView extends YTNode {
          static type = 'ContinuationItemView';
          trigger: unknown;
          endpoint: YTNodes.NavigationEndpoint;
          constructor(data: ContinuationItemViewRaw) {
            super();
            this.trigger = data.trigger;
            this.endpoint = new NavigationEndpoint(data.continuationCommand as Record<string, unknown>);
          }
        }
        Parser.addRuntimeParser('ContinuationItemView', ContinuationItemView);
        console.log('Registered custom parser for ContinuationItemView.');
      }

      if (!Parser.hasParser('VerticalProductCard')) {
        const { Thumbnail } = Misc;
        class VerticalProductCard extends YTNode {
          static type = 'VerticalProductCard';
          title: unknown;
          thumbnail: ReturnType<typeof Thumbnail.fromResponse>;
          endpoint: YTNodes.NavigationEndpoint;
          price: unknown;
          accessibility_title: unknown;
          merchant_name: unknown;
          from_merchant_text: unknown;
          show_open_in_new_icon: unknown;
          use_new_style: unknown;
          deals_data: { current_price: unknown };
          price_replacement_text: unknown;

          constructor(data: VerticalProductCardRaw) {
            super();
            this.title = data.title;
            this.thumbnail = Thumbnail.fromResponse(data.thumbnail as Record<string, unknown>);
            this.endpoint = new NavigationEndpoint(data.navigationEndpoint as Record<string, unknown>);
            this.price = data.price;
            this.accessibility_title = data.accessibilityTitle;
            this.merchant_name = data.merchantName;
            this.from_merchant_text = data.fromMerchantText;
            this.show_open_in_new_icon = data.showOpenInNewIcon;
            this.use_new_style = data.useNewStyle;
            this.deals_data = {
              current_price: data.dealsData ? data.dealsData.currentPrice : undefined
            };
            this.price_replacement_text = Reflect.has(data, 'priceReplacementText') ? data.priceReplacementText : undefined;
          }
        }
        Parser.addRuntimeParser('VerticalProductCard', VerticalProductCard);
        console.log('Registered custom parser for VerticalProductCard.');
      }

      // Runtime prototype patches to support LockupView and ContinuationItemView in playlists
      const playlistProto = YT && YT.Playlist ? (YT.Playlist.prototype as PatchedPlaylistInstance) : null;
      if (YT && YT.Playlist && playlistProto && !playlistProto._isPatched) {
        const { observe } = Helpers;

        Object.defineProperty(YT.Playlist.prototype, 'videos', {
          get(this: PatchedPlaylistInstance) {
            return observe(
              this.memo.getType(
                YTNodes.Video,
                YTNodes.GridVideo,
                YTNodes.ReelItem,
                YTNodes.ShortsLockupView,
                YTNodes.CompactVideo,
                YTNodes.LockupView,
                YTNodes.PlaylistVideo,
                YTNodes.PlaylistPanelVideo,
                YTNodes.WatchCardCompactVideo
              ).filter((item) => {
                return item.constructor.name !== 'LockupView' ||
                  ('content_type' in item && typeof item.content_type === 'string' && ['VIDEO', 'MOVIE', 'SHORT'].includes(item.content_type));
              })
            );
          },
          configurable: true
        });

        Object.defineProperty(YT.Playlist.prototype, 'items', {
          get(this: PatchedPlaylistInstance) {
            const playlistVideo = YTNodes.PlaylistVideo;
            const reelItem = YTNodes.ReelItem;
            const shortsLockupView = YTNodes.ShortsLockupView;
            const lockupView = YTNodes.LockupView;

            return observe(
              this.videos.as(playlistVideo, reelItem, shortsLockupView, lockupView)
                .filter((video) => ('style' in video ? video.style : undefined) !== 'PLAYLIST_VIDEO_RENDERER_STYLE_RECOMMENDED_VIDEO')
            );
          },
          configurable: true
        });

        Object.defineProperty(YT.Playlist.prototype, 'has_continuation', {
          get(this: PatchedPlaylistInstance) {
            const section_list = this.memo.getType(YTNodes.SectionList)[0];
            if (!section_list) {
              const descriptor = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(YT.Playlist.prototype), 'has_continuation');
              return descriptor!.get!.call(this);
            }
            const continuation_items = [
              ...this.memo.getType(YTNodes.ContinuationItem),
              ...(this.memo.get('ContinuationItemView') || [])
            ];
            return !!continuation_items.find((node) => !section_list.contents.includes(node));
          },
          configurable: true
        });

        playlistProto.getContinuationData = async function (this: PatchedPlaylistInstance) {
          const section_list = this.memo.getType(YTNodes.SectionList)[0];
          if (!section_list) {
            const superGetContinuationData = (Object.getPrototypeOf(YT.Playlist.prototype) as FeedPrototypeLike).getContinuationData;
            return await superGetContinuationData.call(this);
          }

          const continuation_items = [
            ...this.memo.getType(YTNodes.ContinuationItem),
            ...(this.memo.get('ContinuationItemView') || [])
          ];
          const playlist_contents_continuation = continuation_items.find((node) => !section_list.contents.includes(node)) as ContinuationNodeLike | undefined;

          if (!playlist_contents_continuation) {
            throw new InnertubeError!('There are no continuations.');
          }

          if (playlist_contents_continuation.endpoint) {
            return await playlist_contents_continuation.endpoint.call(this.actions, { parse: true });
          }

          throw new InnertubeError!('Continuation endpoint is missing.');
        } as YT.Playlist['getContinuationData'];

        playlistProto._isPatched = true;
        console.log('Applied runtime prototype patches to YT.Playlist.');
      }

      const cookieString = process.env.YOUTUBE_COOKIE_STRING;
      // Without YouTube's own player script: reading it took most of the time it takes to get ready
      // (over a second of work on a fast computer, 18 s seen on a small host, with every other visitor
      // waiting) and 200 MB of memory, and only playing a video needs it. The server looks up names,
      // lengths and playlists, which are the same without it.
      const config: Types.InnerTubeConfig = { retrieve_player: false };

      if (cookieString) {
        config.cookie = cookieString;
        console.log('Found YOUTUBE_COOKIE_STRING. Initializing Innertube with cookies.');
      } else {
        console.log('No YOUTUBE_COOKIE_STRING found. Initializing Innertube with default settings.');
      }

      // Innertube.create() fetches from YouTube. If that never answers, every search would wait
      // forever, so give up after a while and let the next search try again.
      const started = Date.now();
      let timer: ReturnType<typeof setTimeout> | undefined;
      const yt = await Promise.race([
        Innertube.create(config),
        new Promise<never>((_, reject) => {
          timer = setTimeout(() => reject(new Error(`Innertube.create() timed out after ${INIT_TIMEOUT_MS / 1000}s`)), INIT_TIMEOUT_MS);
        })
      ]).finally(() => clearTimeout(timer));
      console.log(`Innertube ready in ${Date.now() - started}ms.`);
      return yt;
    })().catch((err: unknown) => {
      console.error('Failed to initialize Innertube:', err);
      innertubePromise = null; // Reset promise so next caller can retry
      throw err;
    });
  }
  return innertubePromise;
}

export = {
  getInnertube,
  getLibrary
};
