// Votes on videos, and the order they give.

import { Commands } from './deps.js';
import type { PlaylistSocket, PlaylistAppLike } from './types.js';

/**
 * Records an upvote or downvote on a playlist item by a connected user.
 * Cannot vote on the currently playing track. Triggers re-sorting if voting mode is active.
 *
 * @param {Object} app - Express application and state controller.
 * @param {Object} ws - Client WebSocket casting the vote.
 * @param {string} link - URL link of the target video.
 * @param {boolean} isDown - True for downvote, false for upvote.
 * @returns {Promise<void>}
 */
export async function setVote(app: PlaylistAppLike, ws: PlaylistSocket, link: unknown, isDown: boolean): Promise<void> {
  const player = app.videoPlayers[ws.i];
  const videoObject = player ? player.playlist.find(v => v.link === link) : null;

  if (player && videoObject && player.canVote) {
    // Prevent voting on the currently playing track
    const playing = player.playlist[player.currentTrack];
    if (playing && playing.link === link) {
      return;
    }
    // Remove any previous vote from this user for this video
    player.votes = player.votes.filter(d => !(d.u.id === ws.u!.id && d.video.link === link));
    // Add the new vote
    player.votes.push({ u: ws.u!, isDown, video: videoObject });
    updateVotes(app, ws.i);
    player.sockets.forEach(socket => {
      app.send(socket, Commands.PLAYLIST_UPDATED, { playlist: player.playlist, currentTrack: player.currentTrack });
    });
  }
}

/**
 * Recalculates vote tallies for all upcoming tracks and sorts the playlist in descending order of votes.
 * Preserves the current active track at index 0.
 *
 * @param {Object} app - Express application and state controller.
 * @param {string} instanceId - Room/instance identifier.
 * @returns {void}
 */
export function updateVotes(app: PlaylistAppLike, instanceId: string): void {
  const player = app.videoPlayers[instanceId];
  // Only sort if voting is on and there's something to sort.
  if (player && player.canVote && player.playlist.length > 1) {
    // Identify and temporarily remove the currently playing track.
    const playing = player.playlist.splice(player.currentTrack, 1);

    // Calculate votes for the rest of the playlist.
    player.playlist.forEach(d => {
      const downVotes = player.votes.filter(v => v.video === d && v.isDown).length;
      const upVotes = player.votes.filter(v => v.video === d && !v.isDown).length;
      d.votes = upVotes - downVotes;
    });

    // Sort the rest of the playlist based on votes.
    player.playlist.sort((a, b) => b.votes! - a.votes!);

    // Add the currently playing track back to the top, at index 0. There's none when it was the
    // last one and was just removed: the room then stays past the end of the list.
    if (playing.length) {
      player.playlist.unshift(playing[0]);
      player.currentTrack = 0;
    }
  }
}
