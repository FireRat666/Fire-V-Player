// Who controls the player, and its mode.

import type { PlayerStateData } from './external';
import { themeColour } from './theme';
import type { ControlLevel, PanelState } from './types';
import { isHost, send } from './actions-common';

// ---- control level (who may control the player)

// Who may control the player, from the server's two settings (lock and Take Over): 'host'
// (locked, no Take Over), 'everyone' (unlocked, no Take Over: the host stays the host) or
// 'takeover' (anyone can press Take Over and become the host). Take Over on while locked is
// 'takeover' too, as anyone can still become the host and change everything.
export function controlLevel(player: PlayerStateData | null | undefined): ControlLevel {
  if (!player || player.canTakeOver) return 'takeover';
  return player.locked ? 'host' : 'everyone';
}

// The three choices, closed to open: [level, padlock open, colour, name]. The colours are the
// host chip's (see render): the accent, amber, and red for Take Over, so anyone can see at a
// glance that the player can be taken.
export function controlLevels(panel: PanelState): Array<[ControlLevel, boolean, string, string]> {
  return [
    ['host', false, themeColour(panel, 'accent'), 'Only the host'],
    ['everyone', true, 'rgb(200, 150, 40)', 'Everyone'],
    ['takeover', true, 'rgb(190, 64, 64)', 'Everyone + Take Over']
  ];
}
export function controlText(panel: PanelState, level: ControlLevel): string {
  const k = panel.karaoke;
  if (level === 'host') {
    return (
      (k
        ? 'Only the host starts songs, and new songs wait for the host to approve them.'
        : 'Only the host changes videos, and new ones wait for the host to approve them.') +
      ' Nobody can take over while the host is here.'
    );
  }
  if (level === 'everyone') {
    return (
      (k
        ? 'Anyone can join the queue, and the next singer can start their own song.'
        : 'Anyone can add videos. Only the host can play, skip, move or remove them.') +
      ' Nobody can take over while the host is here.'
    );
  }
  return 'Anyone can press Take Over and become the host, and then change anything.';
}

// The host picks who may control the player (see controlLevel): sets lock and Take Over together,
// so a locked player can't be left open to Take Over by mistake.
export function setControl(panel: PanelState, level: ControlLevel): void {
  const p = panel.core.player;
  if (!p) return;
  if (!isHost(panel)) {
    panel.setStatus(
      p.canTakeOver
        ? 'Only the host can change this. Press Take Over to become the host.'
        : 'Only the host can change this. A space admin can press Admin Take Over to become the host.'
    );
    return;
  }
  const locked = level === 'host';
  const takeOver = level === 'takeover';
  // One message for both, so the server changes them together or (refused) not at all; it
  // answers everyone with what they are now.
  if (!!p.locked !== locked || !!p.canTakeOver !== takeOver) {
    send(panel, Commands.SET_CONTROL, { locked, canTakeOver: takeOver });
  }
  panel.setStatus(controlText(panel, level), 6000);
}

// ---- mode switching & admin take over

export function modeName(mode: string | undefined): string {
  return mode === 'karaoke' ? 'Karaoke' : 'Playlist';
}
export function switchMode(panel: PanelState): void {
  const next = panel.karaoke ? 'playlist' : 'karaoke';
  const asked = panel.core.setModeOverride(next);
  if (asked) panel.setStatus(`Switching everyone to ${modeName(next)} mode...`, 0);
  // null: refused with its own reason, already shown (Core.setModeOverride).
  else if (asked === false) panel.setStatus('The mode can only be changed in a Creator SDK world.');
}
export function adminTakeOver(panel: PanelState): void {
  const asked = panel.core.adminTakeOver();
  if (asked) panel.setStatus('Taking control as a space admin...', 0);
  // null: refused with its own reason, already shown (Core.adminTakeOver).
  else if (asked === false) panel.setStatus('Admin Take Over only works in a Creator SDK world.');
}
export function useDefaultMode(panel: PanelState): void {
  const asked = panel.core.setModeOverride(null);
  if (asked) panel.setStatus(`Going back to the snippet's ${modeName(panel.core.defaultMode)} mode...`, 0);
  else if (asked === false) panel.setStatus('The mode can only be changed in a Creator SDK world.');
}
