// The bar that offers the server's newer build to this viewer (see src/core/update.ts).

import type { PanelState } from './types';

/** Whether to offer it: there is one, and the viewer hasn't put that one off. */
export function updateOffered(panel: PanelState): boolean {
  const build = panel.core.updateAvailable ? panel.core.updateAvailable() : '';
  return !!build && build !== panel.updatePutOff;
}

/** Hides the offer until the server has yet another build. */
export function updateLater(panel: PanelState): void {
  panel.updatePutOff = panel.core.updateAvailable!();
  panel.setStatus('You get the new version the next time you join.', 4000);
  panel.render();
}

/** Updates this viewer's player. This panel goes, and the new one opens in its place. */
export async function updateNow(panel: PanelState): Promise<void> {
  panel.setStatus('Updating the player...', 30000);
  const ok = await panel.core.updatePlayer!();
  if (!ok && !panel.destroyed) panel.setStatus("Couldn't load the new version. Try again in a minute.", 6000);
}
