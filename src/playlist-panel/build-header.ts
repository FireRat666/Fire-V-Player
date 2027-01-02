// The panel's header.

import { setView } from './actions';
import { button, label } from './elements';
import type { PanelElement } from './external';
import { close } from './placement';
import type { PanelState } from './types';
import { GREY } from './build-common';
import type { RowBuilder } from './build-common';
import { tip, TIPS } from './tips';

// The header: the name and version, the host, and Back, Info, More and close.
export async function buildHeader(panel: PanelState, rootEl: PanelElement, row: RowBuilder): Promise<void> {
  // Header
  const header = await row(rootEl);
  // Just Fire-V-Player on Settings and Info, where the page's name comes after it (see render).
  panel.titleLabel = await label(panel, header, panel.karaoke ? 'Fire-V-Player Karaoke' : 'Fire-V-Player', {
    fontSize: '26px',
    fontWeight: 'bold',
    flexShrink: 0
  });
  // The server's build (see server/version.js), so people can tell an old version from a new one.
  // On Settings and Info it names the page instead, big and in the accent colour, so it's plain
  // which page is up (Info still shows the version).
  // It gives way first (cut short) when a long host name needs the room.
  panel.versionLabel = await label(panel, header, '', {
    fontSize: '18px',
    color: '#888888',
    marginLeft: '12px',
    flexGrow: 1,
    flexShrink: 1,
    minWidth: '0px',
    whiteSpace: 'nowrap',
    overflow: 'hidden',
    textOverflow: 'ellipsis'
  });
  // Who runs the player: a padlock and the host's name, in the look for who may control it (see
  // controlLevel and render). Pressing it opens More, where that's set, and Take Over and Admin
  // Take Over.
  panel.hostChip = tip(panel, await button(panel, header, '', () => setView(panel, panel.view === 'more' ? 'main' : 'more'), {
    backgroundColor: '#2e7d32',
    maxWidth: '340px',
    flexShrink: 1,
    minWidth: '0px',
    kitSize: 'lg'
  }), TIPS.host);
  // The kit's round buttons: info, settings (More) and close.
  const headIcon = { backgroundColor: GREY, round: true, kitSize: 'lg', marginLeft: '6px' };
  // On Settings and Info: a Back pill in the accent colour, easier to find than a round arrow.
  // It takes the place of the open page's own round button (see render).
  panel.backBtn = tip(panel, await button(panel, header, '↩ Back', () => setView(panel, 'main'), {
    kitSize: 'lg',
    kitVariant: 'primary',
    marginLeft: '6px'
  }), TIPS.back);
  panel.display(panel.backBtn, false);
  panel.infoBtn = tip(panel, await button(
    panel,
    header,
    'ⓘ',
    () => setView(panel, panel.view === 'info' ? 'main' : 'info'),
    Object.assign({}, headIcon, { kitVariant: 'secondary' })
  ), TIPS.info);
  panel.moreBtn = tip(panel, await button(
    panel,
    header,
    '@settings',
    () => setView(panel, panel.view === 'more' ? 'main' : 'more'),
    Object.assign({}, headIcon, { backgroundColor: '#2e7d32', kitVariant: 'secondary' })
  ), TIPS.more);
  tip(panel, await button(panel, header, '✕', () => { close(panel); }, Object.assign({}, headIcon, { marginLeft: '14px', kitVariant: 'ghost' })), TIPS.close);
}
