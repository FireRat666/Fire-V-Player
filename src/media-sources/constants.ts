// Constants, extension patterns, non-channel page lists, trusted sources,
// suitable US ratings, and user-facing policy messages for MediaSources.

/** Regular expression matching supported direct media file extensions. */
export const FILE_EXT = /\.(mp4|webm|ogv|ogg|mov|m4v|mp3|m4a|wav|flac|aac|opus)$/i;

/** A picture, shown on the screen as it is (see ImageSource in media-players.js). */
export const IMAGE_EXT = /\.(jpe?g|png|gif|webp|avif|bmp|svg)$/i;

/** somafm.com's pages that aren't channels. */
export const SOMAFM_PAGES = new Set([
  'about', 'support', 'contact', 'faq', 'news', 'listen', 'player', 'player24', 'merch', 'store',
  'donate', 'privacy', 'legal', 'playlists', 'recent', 'songhistory', 'shop', 'app', 'apps',
  'login', 'search', 'popular', 'archive'
]);

/** Music sites' first and second address parts that aren't an artist's or a song's. */
export const MUSIC_PAGES = new Set([
  'discover', 'explore', 'trending', 'search', 'charts', 'stream', 'you', 'pages', 'settings', 'upload', 'feed',
  'library', 'genres', 'tags', 'jobs', 'legal', 'developers', 'oembed', 'login', 'signup', 'popular', 'world',
  'playlists', 'dashboard', 'signin', 'messages', 'notifications', 'premium', 'pro', 'about', 'blog', 'live'
]);
export const MUSIC_LISTS = new Set([
  'sets', 'albums', 'tracks', 'popular-tracks', 'reposts', 'likes', 'followers', 'following', 'comments', 'playlists',
  'playlist', 'album', 'song', 'songs', 'uploads', 'favorites', 'listens', 'stream', 'spotlight', 'collectibles'
]);

/** Non-channel page segments for twitch.tv. */
export const TWITCH_PAGES = new Set([
  'videos', 'directory', 'p', 'downloads', 'jobs', 'settings', 'subscriptions',
  'inventory', 'wallet', 'search', 'friends', 'messages', 'drops', 'turbo', 'prime',
  'store', 'login', 'signup'
]);

/** streamable.com's pages that aren't clips. */
export const STREAMABLE_PAGES = new Set([
  'login', 'logout', 'signup', 'pricing', 'upload', 'terms', 'privacy', 'about', 'contact', 'help', 'settings', 'videos',
  'support', 'blog', 'jobs', 'press', 'tools', 'faq', 'features', 'enterprise', 'business', 'copyright', 'dmca', 'account',
  'library', 'labels', 'discover', 'guidelines'
]);

/**
 * Set of media source types considered trusted by default. The Internet Archive is trusted too
 * (its links and its files): it is a well-known library hosting public-domain and Creative
 * Commons films, not an arbitrary server, much like Vimeo. So are Tubi (a free, licensed
 * streaming service) and NASA+ (NASA's own videos), whose streams the server looks up, and the
 * Library of Congress's films (its pages and its tile.loc.gov files), and ESO's and ESA/Hubble's
 * videos (their pages and their own servers' files). Shoutcast's and Radio Browser's stations
 * are too, as they come from their directories (by id) rather than from an address anyone typed,
 * and SomaFM's channels, internet-radio.com's, rcast.net's and OndaCast's stations and Radio Monte Carlo's; other radio links aren't. Bilibili's
 * videos play in its own embed player, but have no ratings, so they only play where the world
 * allows titles for adults (see needsRating). BeatSaver's songs come from its own maps, by id, and
 * its moderators remove maps that break its rules. SoundCloud, Audiomack, Mixcloud and Audius
 * are music sites that run their own moderation, played by their pages' links. So is Hayasaka,
 * which plays JioSaavn's songs through its own proxy. am-hook and Fantastic are limited
 * to individual catalog songs on the two recognized hosts. PeerTube's videos are on many sites, and
 * only their links' shape is known here: the server gives streams only from the sites in PeerTube's
 * own directory (server/peertube.js). Owncast's live streams are checked the same way, against its
 * directory (server/owncast.js). Streamable moderates its clips, which play in its own player.
 */
export const TRUSTED = new Set([
  'youtube', 'twitch', 'twitchclip', 'vimeo', 'archive', 'loc', 'tubi', 'nasa', 'eso', 'bilibili', 'beatsaver',
  'soundcloud', 'audiomack', 'mixcloud', 'audius', 'hayasaka', 'monochrome', 'amhook', 'peertube', 'owncast', 'streamable'
]);

/** Rejection message displayed when untrusted direct media links are queued in restricted rooms. */
export const UNTRUSTED_MESSAGE = 'This world only plays YouTube, Twitch, Vimeo, Tubi, NASA+, Internet Archive, Library of Congress, ESO, PeerTube, Owncast, Streamable, BeatSaver, SoundCloud, Audiomack, Mixcloud, Audius, Hayasaka (JioSaavn), Monochrome, am-hook, Fantastic and radio directory (Shoutcast, Radio Browser, SomaFM, internet-radio.com) links. Its owner can allow other links with the untrusted-links snippet setting.';

/**
 * The US film and TV ratings that play without the mature-links setting: up to PG-13 and TV-14.
 * Anything else (R, NC-17, TV-MA, NR, unrated) is for adults, and so is a title with no rating.
 */
export const SUITABLE_RATINGS = new Set([
  'G', 'PG', 'PG-13', 'TV-Y', 'TV-Y7', 'TV-Y7-FV', 'TV-G', 'TV-PG', 'TV-14'
]);

/** Shown when a title for adults is refused because the world doesn't allow them. */
export const MATURE_MESSAGE = "This video is for adults, and this world doesn't allow those. Its owner can allow them with the mature-links snippet setting.";

/** Shown instead for a Bilibili video, which has no rating to check. */
export const UNRATED_SITE_MESSAGE = "Bilibili videos have no ratings, so they only play where the world allows titles for adults. Its owner can allow them with the mature-links snippet setting.";
