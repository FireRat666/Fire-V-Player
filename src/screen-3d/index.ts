// The 3D screen that comes with the player's snippet (public/screen-3d.js): a flat or curved screen, a dome or all
// round, showing what the player plays, in 2D or 3D, with a panel to choose. snippet.ts loads it only for
// screen-3d="true". The screen itself is a Unity asset bundle, 3d-screen.bee, in this repo's GitHub releases.

import './panel-kit.js';
import type { FireVPlayerBuildInfo } from '../shared/player';

// The app keeps files by address. Add one here after uploading a new 3d-screen.bee, so everyone gets it.
const VERSION = 4;
const FILE = `https://github.com/FireRat666/Fire-V-Player/releases/download/3DScreenAsset01/3d-screen.bee?v=${VERSION}`;
const GUIDE = 'https://firer.at/pages/FireVPlayer/';
const DISTANCE = 5, BOTTOM = 0.6, EYES = 1.5; // metres: to the flat screen, up to it, and up to the middle of a dome
const PANEL_AT = [-1.5, 1.15, 1];             // to the left of the watching spot, clear of the screen

// The settings, in the order they are saved.
const ON = 0, SHAPE = 1, PICTURE = 2, STEREO = 3, SWAP = 4, ONE_EYE = 5, TRIM = 6, SIZE = 7, TURN = 8;
const LOW = [0, 0, 0, 0, 0, 0, 0, 50, -180], HIGH = [1, 4, 3, 2, 1, 1, 1, 200, 180];
const SHAPES = ['Flat', 'Curved', 'Half dome', 'Dome', '360'], FLAT = 0, HALF_DOME = 2, DOME = 3, ROUND = 4;
const PICTURES = ['Big screen', 'Fisheye', '180', '360'], BIG = 0, FISHEYE = 1;
const STEREOS = ['2D', 'Side by side', 'Over-under'];
const PICTURE_FOR = [0, 0, 0, 1, 3]; // what each shape starts with

function start(kit: any, el: Element): void {
  const { C } = kit;
  const position = kit.three(el, 'screen-3d-position', [0, 0, 0]), rotation = kit.three(el, 'screen-3d-rotation', [0, 180, 0]);
  const word = (name: string): string => kit.read(el, name).toLowerCase().replace(/[\s_]+/g, '-');
  const pick = (name: string, words: string[], other: number): number => { const i = words.indexOf(word(name)); return i < 0 ? other : i; };
  const shape = pick('screen-3d-shape', ['flat', 'curved', 'half-dome', 'dome', '360'], FLAT);
  const first: number[] = [1, shape, pick('screen-3d-picture', ['big-screen', 'fisheye', '180', '360'], PICTURE_FOR[shape]), pick('screen-3d-video', ['off', 'side-by-side', 'over-under'], 0),
    kit.flag(el, 'screen-3d-swap-eyes', false) ? 1 : 0, 0, kit.flag(el, 'screen-3d-trim-bars', false) ? 1 : 0, Math.round(kit.number(el, 'screen-3d-width', 6, 3, 12) / 6 * 100), 0];
  const spot = (local: number[]): number[] => kit.placed(local, position, rotation, [1, 1, 1]);

  let space = first.slice(), mine = first.slice(), following = true, admin = false, everyone = false, open = true, problem = '';
  const all = (): boolean => everyone && admin;
  const now = (): number[] => all() || following ? space : mine; // choosing for everyone shows just what is chosen; your own comes back after

  // What the graph needs: on, mesh, size %, height and distance in cm, then the shader's numbers.
  const screen = new kit.Part({
    key: '3d-screen', url: FILE, position: spot([0, 0, 0]), rotation, onReady: send
  });
  function send(): void {
    const s = now(), round = s[SHAPE] >= HALF_DOME;
    // The middle of the picture: the big screen a little up, a dome show overhead (in front on the half dome).
    const up = !round ? 0 : s[PICTURE] === BIG ? (s[SHAPE] === ROUND ? 10 : 30) : s[PICTURE] === FISHEYE ? (s[SHAPE] === DOME ? 90 : s[SHAPE] === HALF_DOME ? 45 : 0) : 0;
    screen.send([s[ON], s[SHAPE], round ? 100 : s[SIZE], Math.round((round ? EYES : BOTTOM) * 100), round ? 0 : DISTANCE * 100,
      round ? s[PICTURE] + 1 : 0, s[STEREO], s[SWAP], s[ONE_EYE], s[TRIM], round ? s[TURN] : 0, up, round ? 2 : 0].join(','));
  }
  const saved = kit.shared('fire-v-player-3d-screen', (value: string | null) => {
    const n = value ? value.split(',').map(Number) : [];
    space = n.length === first.length && n.every(Number.isInteger) ? n.map((v, i) => Math.min(HIGH[i], Math.max(LOW[i], v))) : first.slice();
    if (following || all()) send();
    render();
  });
  function change(edit: (s: number[]) => void): void {
    problem = '';
    if (all()) {
      space = space.slice();
      edit(space);
      saved.save(space.join(',')).catch((e: unknown) => { problem = "Couldn't save that for everyone"; console.warn('3D Screen: could not save for everyone', e); render(); });
    } else {
      mine = now().slice();
      following = false;
      edit(mine);
    }
    send();
    render();
  }
  const toggle = (i: number) => (): void => change(s => { s[i] = s[i] ? 0 : 1; });

  // ---- the panel

  const u: any = {};
  let panel: any = null;
  function render(): void {
    if (!panel || !panel.up) return;
    const p = panel, both = all(), s = now(), lit = both ? C.orange : C.blue;
    const on = s[ON] === 1, round = s[SHAPE] >= HALF_DOME, threeD = s[STEREO] > 0;
    p.visible(u.card, open);
    p.visible(u.small, !open);
    u.scope(admin, both);
    p.write(u.on, on ? 'Screen: On' : 'Screen: Off');
    p.lit(u.on, on, C.green);
    p.visible(u.body, on);
    u.shapes.forEach((b: any, i: number) => p.lit(b, s[SHAPE] === i, lit));
    p.visible(u.pictureRow, round);
    u.pictures.forEach((b: any, i: number) => p.lit(b, s[PICTURE] === i, lit));
    u.stereos.forEach((b: any, i: number) => p.lit(b, s[STEREO] === i, lit));
    p.visible(u.fixRow, threeD || (round && s[PICTURE] !== BIG)); // the fixes that could help
    p.visible(u.swap, threeD);
    p.visible(u.oneEye, threeD);
    p.lit(u.swap, s[SWAP], lit);
    p.lit(u.oneEye, s[ONE_EYE], lit);
    p.lit(u.trim, s[TRIM], lit);
    p.visible(u.sizeRow, !round);
    p.visible(u.turnRow, round);
    p.visible(u.follow, !both && !following);
    p.write(u.note, problem || (both ? "For everyone who hasn't chosen their own" : !on ? 'The screen is off' : threeD ? 'In VR each eye sees its own picture. Without a headset you see one of them.'
      : "Seeing two pictures? It's a 3D video: pick side by side or over-under."));
  }
  async function fill(p: any): Promise<{ card: any; header: any }> {
    const root = await p.div(undefined, { width: '100%', height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' });
    const card = u.card = await p.div(root, Object.assign({}, kit.CARD, { paddingBottom: '20px' }));
    const head = await p.row(card, '66px', '0px', { alignItems: 'center' });
    await p.label(head, '36px', C.text, '0px', '3D Screen', { marginRight: '20px' });
    u.on = await p.button(head, '', toggle(ON), { width: '210px', height: '60px' });
    await p.button(head, 'Hide panel', () => { open = false; render(); }, { width: '170px', height: '60px' });
    await p.div(head, { flexGrow: '1' });
    u.scope = await p.scope(head, (on: boolean) => { everyone = on; problem = ''; send(); render(); });
    const body = u.body = await p.div(card, { flexDirection: 'column', width: '100%' });
    const named = async (name: string, names: string[], click: (i: number) => void): Promise<[any, any[]]> => {
      const row = await p.row(body, '74px', '10px', { alignItems: 'center' });
      await p.label(row, '26px', C.dim, '0px', name, { width: '125px' });
      const box = await p.div(row, { flexDirection: 'row', flexGrow: '1', height: '74px' });
      return [row, await p.buttons(box, names, click)];
    };
    [, u.shapes] = await named('Screen', SHAPES, i => change(s => { s[SHAPE] = i; s[PICTURE] = PICTURE_FOR[i]; s[TURN] = 0; }));
    [u.pictureRow, u.pictures] = await named('Show as', PICTURES, i => change(s => { s[PICTURE] = i; }));
    [, u.stereos] = await named('Video', STEREOS, i => change(s => { s[STEREO] = i; }));
    [u.fixRow, [u.swap, u.oneEye, u.trim]] = await named('Fixes', ['Swap eyes', 'View without 3D', 'Trim black bars'], i => toggle([SWAP, ONE_EYE, TRIM][i])());
    [u.sizeRow] = await named('Size', ['Smaller', 'Bigger'], i => change(s => { s[SIZE] = Math.min(HIGH[SIZE], Math.max(LOW[SIZE], s[SIZE] + (i ? 10 : -10))); }));
    // Round and round, in steps of 30 degrees.
    [u.turnRow] = await named('Turn', ['Left', 'Right'], i => change(s => { const t = s[TURN] + (i ? 30 : -30); s[TURN] = t > 180 ? t - 360 : t <= -180 ? t + 360 : t; }));
    const foot = await p.row(card, '60px', '14px', { alignItems: 'center' });
    u.note = await p.label(foot, '23px', C.dim, '0px', '', { flexGrow: '1', width: '0px' });
    u.follow = await p.button(foot, "Use everyone's settings", () => { following = true; problem = ''; send(); render(); }, { width: '340px', height: '60px', display: 'none' });
    const small = u.small = await p.row(root, '80px', '0px', { justifyContent: 'center', display: 'none' });
    await p.button(small, '3D Screen', () => { open = true; render(); }, { width: '260px', fontSize: '32px' });
    return { card, header: head };
  }
  if (kit.flag(el, 'screen-3d-panel', true)) panel = new kit.Panel({
    name: 'Fire-V-Player 3D Screen Panel', title: '3D Screen', width: 1000, height: 640, size: 0.1 * kit.number(el, 'screen-3d-panel-scale', 1, 0.2, 10),
    place: kit.three(el, 'screen-3d-panel-position', null) || spot(PANEL_AT), guide: GUIDE,
    blurb: 'Drag the grey bar to move it. Free for your own world.', fill, show: render
  });
  setInterval(() => {
    const is = kit.isAdmin();
    if (is !== admin) { admin = is; if (!is) everyone = false; send(); render(); }
  }, 1000);
}

const win = window as unknown as { FireVPlayer?: FireVPlayerBuildInfo; FireRatSnippets?: any };
const FVP = (win.FireVPlayer = win.FireVPlayer || {});
// Only the first copy counts, so a page that loads the snippet twice still gets one screen.
if (!FVP.startScreen3d) {
  let started = false;
  /** Makes the screen for the player's <bs-snippet>, once the world has loaded. */
  FVP.startScreen3d = (el: Element): void => {
    if (started) return;
    started = true;
    const kit = win.FireRatSnippets;
    kit.ready.then(() => start(kit, el)).catch((e: unknown) => console.warn('[3D Screen] could not start:', e));
  };
}
