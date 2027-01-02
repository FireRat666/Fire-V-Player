// The Info view: how to use the player, what its symbols mean, who controls it, and its log.

import { controlLevels, controlText } from './actions';
import { toggleDonate } from './browse';
import { QR_MARGIN, QR_MODULE_PX, SETUP_GUIDE_QR, SETUP_GUIDE_URL } from './constants';
import { button, div, label, link, openLink, scrollColumn } from './elements';
import type { BSStyleMap, PanelElement } from './external';
import { kitHeading, kitIcons, kitScrollColumn, kitSurface, lockIcon } from './kit';
import { shareLog, showLog, showLogSoon } from './logs-qr';
import type { PanelState } from './types';
import { checkAlive } from './build-common';
import type { RowBuilder } from './build-common';
import { tip, TIPS } from './tips';

// The Info view.
export async function buildInfo(panel: PanelState, rootEl: PanelElement, row: RowBuilder): Promise<void> {
  // ---- Info view: how to use it, what the symbols mean, who controls the player, and where to
  // get it for a world. It scrolls.
  panel.infoView = await div(panel, rootEl, {
    display: 'none',
    flexDirection: 'column',
    flexGrow: 1,
    flexShrink: 1,
    overflow: 'hidden',
    marginTop: '6px'
  });
  const infoCol = await scrollColumn(panel, panel.infoView);
  const infoBox = async () => kitSurface(panel, infoCol);
  const colText = (parent: PanelElement, text: string, styles?: BSStyleMap) =>
    label(panel, parent, text, Object.assign({ fontSize: '21px', whiteSpace: 'normal', marginTop: '6px' }, styles || {}));
  const heading = (parent: PanelElement, text: string) => kitHeading(panel, parent, text);
  // Tips on the left, each a button and what it's for; the setup guide's QR code on the right.
  panel.infoIntroBox = await infoBox();
  const infoCols = await row(panel.infoIntroBox as PanelElement, { alignItems: 'flex-start' });
  const howCol = await div(panel, infoCols, { display: 'flex', flexDirection: 'column', flexGrow: 1, flexShrink: 1, marginRight: '24px' });
  await heading(howCol, 'How to use it');
  const hand = 'Your hand controls: move them in Settings (the gear at the top). The ✕ button folds them away to one button.';
  const tips: Array<[string, string]> = panel.karaoke
    ? [
        ['+ Search Songs', 'Find a song, or paste a video link. + karaoke and + lyrics help find versions with words on screen.'],
        ['▶ Preview', 'Plays the song on the screen just for you, so you can check it has lyrics before adding it.'],
        ['♪ Sing It', 'Puts you in the singer queue with that song. You can be in the queue once.'],
        ['▶ Sing', 'When it is your turn and no song is playing, press it on your name to start.'],
        ['☎ Phone', 'Shows a code. Send a link from your phone into your search, no typing in VR.'],
        ['♛ Host', 'Runs the karaoke. Press the host name at the top to see who can start songs, or to take over.'],
        ['☚ Hand', hand]
      ]
    : [
        // Whole sentences, each its own key, so each is translated as one.
        [
          '+ Search & Add',
          'Search YouTube, or press the button beside the box to pick another site. Or paste a link.'
        ],
        [
          'Browse',
          'Opens the picked site beside the panel. Open a video or a song there, or play a station, and it offers to add it.'
        ],
        ['☎ Phone', 'Shows a code. Send a link from your phone into your search, no typing in VR.'],
        ['☰ Lists', 'Saved playlists for this room. + All puts a whole list on the end.'],
        ['♛ Host', 'Runs the player for everyone. Press the host name at the top to see who else can control it, or to take over.'],
        ['☚ Hand', hand]
      ];
  // Each name has the icon its button shows, as the button shows it. Search and Lists are tabs,
  // which have no icon, so they are just their tab's name.
  const TABS: Record<string, string> = { '+ Search Songs': 'Search Songs', '+ Search & Add': 'Search', '☰ Lists': 'Lists' };
  // The host is the padlock at the top (the crown is Take Over, in More).
  const TIP_ICONS: Record<string, string> = { '♪ Sing It': '@mic', '♛ Host': '@lock', Browse: '@fvp:web' };
  for (const [name, text] of tips) {
    const tip = await row(howCol, { alignItems: 'flex-start', marginTop: '8px' });
    const nameBox = await row(tip, { width: '190px', flexShrink: 0, alignItems: 'center' });
    const tabName = TABS[name];
    if (!tabName) await kitIcons(panel, nameBox, TIP_ICONS[name] || name.split(' ')[0]);
    const word = tabName || name.replace(/^[^\p{L}\p{N}]+\s/u, '');
    await label(panel, nameBox, word, {
      fontSize: '21px',
      fontWeight: 'bold',
      color: '#80deea',
      marginLeft: tabName ? '0px' : '6px',
      flexShrink: 1,
      whiteSpace: 'normal'
    });
    await label(panel, tip, text, { fontSize: '21px', whiteSpace: 'normal', flexGrow: 1, flexShrink: 1 });
  }
  const guideCol = await div(panel, infoCols, { display: 'flex', flexDirection: 'column', alignItems: 'center', width: '320px', flexShrink: 0 });
  await colText(guideCol, 'Want this player in your own world?', { fontSize: '24px', fontWeight: 'bold', textAlign: 'center', marginTop: '0px' });
  // A white square; its dark boxes are added the first time Info opens (see showQr).
  const qrSize = (SETUP_GUIDE_QR.length + 2 * QR_MARGIN) * QR_MODULE_PX;
  panel.qrEl = await div(panel, guideCol, { width: `${qrSize}px`, height: `${qrSize}px`, flexShrink: 0, backgroundColor: '#ffffff', marginTop: '10px' });
  await colText(guideCol, 'Scan with your phone for the setup guide, or go to', {
    fontSize: '19px',
    textAlign: 'center',
    color: '#bbbbbb',
    marginTop: '8px'
  });
  tip(panel, await link(panel, guideCol, SETUP_GUIDE_URL.replace(/^https:\/\//, ''), SETUP_GUIDE_URL, {
    fontSize: '30px',
    fontWeight: 'bold',
    color: '#80deea',
    marginTop: '2px'
  }), TIPS.guide);
  await colText(
    guideCol,
    'Move this panel by clicking the bar under it, then clicking again to put it down, or by grabbing the ball under the bar. Scroll down for more.',
    { fontSize: '19px', color: '#999999', marginTop: '16px', textAlign: 'center' }
  );
  await colText(guideCol, 'Made by FireRat', { fontSize: '19px', color: '#999999', marginTop: '8px', textAlign: 'center' });
  panel.donateBtn = tip(panel, await button(panel, guideCol, '♥ Donate', () => { toggleDonate(panel); }, {
    kitVariant: 'primary',
    backgroundColor: '#ff7a1a',
    marginTop: '8px',
    alignSelf: 'center'
  }), TIPS.donate);
  panel.infoVersionLabel = await colText(guideCol, '', { fontSize: '17px', color: '#888888', marginTop: '4px', textAlign: 'center' });

  // What each symbol means, two to a line.
  const legendBox = (panel.infoLegendBox = await infoBox());
  await heading(legendBox as PanelElement, 'What the buttons mean');
  const legend: Array<[string, string]> = [
    ['|◀', panel.karaoke ? 'Start the song again (host or singer)' : 'Previous video (host)'],
    panel.karaoke ? ['■', 'Stop the song (host or singer)'] : ['▶|', 'Next video (host)'],
    ['❚❚ ▶', 'Pause and play, for everyone (host)'],
    ['◀◀ ▶▶', panel.karaoke ? 'Nudge your screen a little, to match the singer' : 'Skip back or forward, for you (the host: everyone)'],
    ['↻', 'Reload the video, for you only, if it froze'],
    ...(panel.karaoke ? [] : [
      ['@fvp:repeat-one', 'Repeat the playing video until you turn it off (host)'],
      ['@search', 'Find a video in the playlist'],
      ['▶|', 'On a video in the list: play it next (host)']
    ] as Array<[string, string]>),
    ['Go Live', 'A live video: everyone to where it is live now (host)'],
    panel.karaoke
      ? ['♪', 'Sing: join the queue, or start your song']
      : ['▲ ▼', 'Vote a video up or down, when voting is on. Then the most votes play first, and a video leaves the playlist once it has played.'],
    ['@fvp:volume-down @volume-up', 'Your volume (only what you hear)'],
    ['@volume-off', 'Mute or unmute, for you'],
    ['⬆ ⬇', 'Move up or down the list'],
    ['✕', 'Remove, close, or turn off'],
    ['+', 'Add'],
    ['✓', 'On, or approve'],
    ['@lock', 'The host, who runs the player'],
    ['@settings', 'More: settings and host controls']
  ];
  let legendRow: PanelElement | null = null;
  for (let k = 0; k < legend.length; k++) {
    if (k % 2 === 0) legendRow = await row(legendBox as PanelElement, { marginTop: '6px', alignItems: 'center' });
    const [icon, text] = legend[k];
    const chip = await div(panel, legendRow!, {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
      width: '96px',
      height: '44px',
      backgroundColor: 'rgba(0, 0, 0, 0)',
      borderRadius: '22px',
      // Outlined, as the buttons are.
      borderWidth: '2px',
      borderColor: 'rgb(120, 124, 138)'
    });
    chip.fvpNoTheme = true; // on the dark card in either theme
    await kitIcons(panel, chip, icon);
    await label(panel, legendRow!, text, {
      fontSize: '20px',
      whiteSpace: 'normal',
      width: '390px',
      flexShrink: 1,
      marginLeft: '12px',
      marginRight: '12px'
    });
  }

  // Who controls the player: the three choices in ☰ (see controlLevel).
  const controlBox = await infoBox();
  await heading(controlBox as PanelElement, 'Who controls the player');
  await colText(controlBox as PanelElement, 'The host picks one of these in Settings (the gear at the top). The padlock at the top shows which is on.', {
    color: '#bbbbbb'
  });
  panel.infoLevelChips = {};
  for (const [level, isOpen, color, name] of controlLevels(panel)) {
    const line = await row(controlBox as PanelElement, { marginTop: '8px', alignItems: 'center' });
    const chip = await div(panel, line, {
      display: 'flex',
      flexDirection: 'row',
      alignItems: 'center',
      flexShrink: 0,
      width: '300px',
      height: '48px',
      backgroundColor: color,
      borderRadius: '24px',
      paddingLeft: '14px'
    });
    chip.fvpNoTheme = true; // white on its colour in either theme
    panel.infoLevelChips[level] = chip;
    await lockIcon(panel, chip, isOpen);
    await label(panel, chip, name, { fontSize: '21px', marginLeft: '10px' });
    await label(panel, line, controlText(panel, level), {
      fontSize: '20px',
      whiteSpace: 'normal',
      flexGrow: 1,
      flexShrink: 1,
      marginLeft: '12px'
    });
  }
  await colText(
    controlBox as PanelElement,
    'When the host leaves the space, Take Over turns on after 42 seconds, so the player is never stuck. A space admin can become the host at any time: press the host button at the top, then Admin Take Over.',
    { color: '#bbbbbb', fontSize: '19px' }
  );

  // The player's log (core.js FireLog), for viewers without the developer tools: its last lines,
  // and Share Log, which keeps it on the server at a short address to send to whoever helps.
  const logBox = await infoBox();
  await heading(logBox as PanelElement, 'What the player is doing');
  await colText(
    logBox as PanelElement,
    'The last things the player did, newest at the top. If something goes wrong, press Share Log and send the address it shows to whoever is helping you.',
    { color: '#bbbbbb', fontSize: '19px' }
  );
  const logButtons = await row(logBox as PanelElement, { marginTop: '8px', alignItems: 'center' });
  tip(panel, await button(panel, logButtons, '↻ Refresh', () => showLog(panel)), TIPS.logRefresh);
  panel.shareLogBtn = tip(panel, await button(panel, logButtons, 'Share Log', () => { shareLog(panel); }, { kitVariant: 'primary', marginLeft: '8px' }), TIPS.logShare);
  panel.logOpenBtn = tip(panel, await button(
    panel,
    logButtons,
    'Open',
    () => {
      if (panel.logUrl) openLink(panel, panel.logUrl);
    },
    { marginLeft: '8px', display: 'none' }
  ), TIPS.logOpen);
  panel.logLinkLabel = await label(panel, logButtons, '', {
    fontSize: '22px',
    color: '#80deea',
    marginLeft: '12px',
    flexGrow: 1,
    flexShrink: 1,
    whiteSpace: 'normal'
  });
  // In a box of its own that scrolls, so the page ends just under it: scrolling the page can't
  // carry Share Log out of sight above a long log.
  const logScroll = await kitScrollColumn(panel, logBox, { flexGrow: 0, flexBasis: 'auto', height: '300px', marginTop: '10px' });
  panel.logLabel = await colText(logScroll.col, '', { fontSize: '16px', color: '#cccccc', marginTop: '0px' });
  // Not on a panel destroyed while this was being built: destroy has already run, so nothing
  // would stop the listener.
  checkAlive(panel);
  if (typeof FireLog !== 'undefined') panel.stopLogListen = FireLog.listen(() => showLogSoon(panel));
}
