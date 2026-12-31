// What the panel's builders share.

import type { BSStyleMap, PanelElement } from './external';
import type { PanelState } from './types';

export const GREY = '#455a64';
export type RowBuilder = (parent: PanelElement, styles?: BSStyleMap) => Promise<PanelElement>;

// Stops a build that is still running when the panel is destroyed.
export function checkAlive(panel: PanelState): void {
  if (panel.destroyed) throw new Error('Panel destroyed during build');
}
