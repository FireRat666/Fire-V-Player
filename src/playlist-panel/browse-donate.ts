// The Donate page, in a window of its own.

import { DONATE_FRONT_M, DONATE_PAGE_H, DONATE_PAGE_W, DONATE_SAFE_HOSTS, DONATE_URL } from './constants';
import { openLink } from './elements';
import type { BSBrowserMessageEvent, BSGameObject } from './external';
import type { PanelState } from './types';

// The donate panel (firer.at/donate) in a window in front of this panel, only for this viewer.
// A second press, or the page's own close button, closes it.
export async function toggleDonate(panel: PanelState): Promise<void> {
  if (panel.donateWindow || panel.donateOpening) {
    closeDonate(panel);
    return;
  }
  if (typeof BS === 'undefined' || (typeof BS.Browser !== 'function' && typeof BS.BanterBrowser !== 'function')) {
    openLink(panel, DONATE_URL.replace('?embed=1', ''));
    return;
  }
  const token = (panel.donateOpening = {});
  const core = panel.core;
  let go: BSGameObject | null = null; // once made, so a failure after can take it away again
  try {
    // The same size as Browse's window: 1.6 m wide. Level with the panel's middle, just in front
    // of it (DONATE_FRONT_M), so it covers the panel rather than hanging below it.
    const k = (1.6 * 1300) / DONATE_PAGE_W;
    go = await core.makeObject('FireVPlayer_DonateWindow', {
      parent: panel.mover,
      position: new BS.Vector3(0, panel.handleDrop || 0, -DONATE_FRONT_M),
      rotation: new BS.Vector3(0, 0, 0),
      scale: new BS.Vector3(k, k, 1),
      layer: 5
    });
    if (panel.donateOpening !== token || panel.destroyed) {
      core.destroyObject(go);
      return;
    }
    go.On('browser-message', e => onDonateMessage(panel, e));
    const component = await core.addComponent(
      go,
      core.bsComponent(
        'Browser',
        { url: DONATE_URL, pageWidth: DONATE_PAGE_W, pageHeight: DONATE_PAGE_H, pixelsPerUnit: 1300 },
        'BanterBrowser',
        [DONATE_URL, false, 1300, DONATE_PAGE_W, DONATE_PAGE_H, null]
      )
    );
    if (panel.donateOpening !== token || panel.destroyed) {
      core.destroyObject(go);
      return;
    }
    try {
      if (typeof component.ToggleInteraction === 'function') component.ToggleInteraction(true);
    } catch (e) {}
    panel.donateWindow = go;
    panel.donateOpening = false;
    panel.setText(panel.donateBtn, '✕ Close Donate');
  } catch (e) {
    console.warn('[PlaylistPanel] Could not open the donate window:', e);
    if (go && go !== panel.donateWindow) {
      try {
        core.destroyObject(go);
      } catch (err) {}
    }
    // Only for the opening still wanted: closed meanwhile (or the panel gone), nothing opens.
    if (panel.donateOpening !== token || panel.destroyed) return;
    panel.donateOpening = false;
    openLink(panel, DONATE_URL.replace('?embed=1', ''));
  }
}
export function onDonateMessage(panel: PanelState, e: BSBrowserMessageEvent): void {
  let msg: { from?: string; action?: string; url?: string } | null = null;
  try {
    msg = JSON.parse(String(e.detail)) as { from?: string; action?: string; url?: string };
  } catch (err) {
    return;
  }
  if (!msg || msg.from !== 'donate-panel') return;
  if (msg.action === 'close') closeDonate(panel);
  else if (msg.action === 'open') {
    try {
      const url = new URL(String(msg.url));
      if (url.protocol === 'https:' && DONATE_SAFE_HOSTS.test(url.hostname)) openLink(panel, url.href);
    } catch (err) {}
  }
}
export function closeDonate(panel: PanelState): void {
  panel.donateOpening = false;
  const go = panel.donateWindow;
  panel.donateWindow = null;
  if (go) {
    try {
      panel.core.destroyObject(go);
    } catch (e) {}
  }
  if (panel.donateBtn) panel.setText(panel.donateBtn, '♥ Donate');
}
