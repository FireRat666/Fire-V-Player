// Pasting a link from a phone, by its code.

import type { PasteCodePayload, PasteReceivedPayload } from './external';
import { drawQr } from './logs-qr';
import { doSearch, setSearchText } from './search';
import type { PanelState } from './types';
import { send } from './actions-common';
import { openSearch } from './actions-add';

// ---- paste from phone

// Paste from your phone (see server/paste.js): the server gives this panel a code for the phone
// page, and what the phone sends goes into this search box only.
export function askPasteCode(panel: PanelState): void {
  openSearch(panel);
  send(panel, Commands.PASTE_CODE_REQUEST);
  panel.setStatus('Getting a code for your phone...', 0);
}

// Shows the code big in the search view until it runs out, Done is pressed, or a link arrives.
export function showPasteCode(panel: PanelState, data: PasteCodePayload | null | undefined): void {
  const code = data && data.code;
  if (!code) return;
  const ms = data.expiresIn || 600000;
  panel.pasteCode = code;
  panel.setText(panel.phoneUrlLabel, `${panel.core.hostUrl}/paste`);
  showPasteQr(panel, code);
  panel.setText(panel.phoneCodeLabel, `${code.slice(0, 3)} ${code.slice(3)}`); // two halves, easier to read
  panel.setText(panel.phoneExpiryLabel, `Works for ${Math.round(ms / 60000)} minutes, only for you.`);
  panel.setStatus('');
  if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
  panel.pasteCodeTimer = setTimeout(() => hidePasteCode(panel), ms);
  openSearch(panel);
  panel.render();
}

// The QR opens /p/CODE, which fills the code in. All capitals, so the QR can use its
// alphanumeric mode and stay small with big squares (the server's routes don't mind the case).
export async function showPasteQr(panel: PanelState, code: string): Promise<void> {
  if (panel.destroyed) return;
  // The old code's QR is hidden while the new one is drawn, so the two never show mixed.
  panel.display(panel.phoneQrEl, false);
  if (typeof FireQR === 'undefined') await panel.core.setupScript(null, 'qr');
  if (panel.destroyed || panel.pasteCode !== code) return;
  const rows =
    typeof FireQR !== 'undefined'
      ? FireQR.make(`${panel.core.getProtocol()}://${panel.core.hostUrl}/p/${code}`.toUpperCase())
      : null;
  panel.setText(panel.phoneScanLabel, rows ? 'Scan this with your phone, or go to' : 'On your phone, go to');
  if (!rows || !panel.phoneQrEl || !panel.phoneQrBoxes) return;
  await drawQr(panel, panel.phoneQrEl, rows, panel.phoneQrBoxes);
  if (panel.destroyed || panel.pasteCode !== code) return;
  panel.display(panel.phoneQrEl, true);
}
export function hidePasteCode(panel: PanelState): void {
  if (panel.pasteCodeTimer) clearTimeout(panel.pasteCodeTimer);
  panel.pasteCode = null;
  panel.render();
}
export function pasteFromPhone(panel: PanelState, data: PasteReceivedPayload | null | undefined): void {
  const text = String((data && data.text) || '').trim();
  if (!text) return;
  hidePasteCode(panel);
  openSearch(panel);
  setSearchText(panel, text.slice(0, 500));
  doSearch(panel);
  panel.core.showToast('Got the link from your phone');
}
