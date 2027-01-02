'use strict';
// Every button in the playlist panel says what it does while the pointer rests on it.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const esbuild = require('esbuild');

const DIR = path.join(__dirname, '../src/playlist-panel');
const { outputFiles } = esbuild.buildSync({
  stdin: { contents: "export * from './tips'; export { bindClick } from './kit';", resolveDir: DIR, loader: 'ts' },
  bundle: true, write: false, format: 'cjs', platform: 'node'
});

function setup() {
  const mod = { exports: {} };
  const timers = new Map();
  let id = 0;
  vm.runInNewContext(outputFiles[0].text, {
    module: mod, exports: mod.exports, console, window: {}, localStorage: { getItem: () => null }, URL,
    setTimeout: fn => { timers.set(++id, fn); return id; }, clearTimeout: n => timers.delete(n)
  });
  const made = [];
  const element = () => {
    const el = { styles: {}, on: {}, SetStyles(s) { Object.assign(el.styles, s); } };
    for (const k of ['MouseEnter', 'MouseLeave', 'Click']) el[`On${k}`] = fn => { el.on[k] = fn; };
    return el;
  };
  const panel = {
    W: 1080, H: 855, visible: true, themeRoot: element(), cache: new Map(), themedEls: new Set(), core: {},
    ui: { CreateLabel: () => { const el = element(); made.push(el); return el; } },
    setText(el, t) { el.text = t; },
    display(el, on) { el.styles.display = on ? 'flex' : 'none'; panel.cache.set(el, { display: el.styles.display }); }
  };
  const wait = async () => { const all = [...timers.values()]; timers.clear(); all.forEach(fn => fn()); await new Promise(r => setImmediate(r)); };
  return { ...mod.exports, panel, element, made, wait, timers };
}
const at = (screenX, screenY) => ({ clientX: 10, clientY: 20, screenX, screenY });

test('a tip shows after a moment, clear of its button, and goes when the pointer does', async () => {
  const { tip, panel, element, made, wait } = setup();
  const el = tip(panel, element(), 'Play this next');
  el.on.MouseEnter(at(100, 400));
  assert.equal(made.length, 0, 'not at once');
  await wait();
  const [box] = made;
  assert.equal(box.text, 'Play this next');
  assert.equal(box.styles.display, 'flex');
  assert.equal(box.styles.left, '87px', "at the button's left edge");
  assert.equal(855 - 3 - parseFloat(box.styles.bottom), 380 - 6, 'ends just above the button, whose top is at 380');
  el.on.MouseLeave();
  assert.equal(box.styles.display, 'none');
  el.on.MouseEnter(at(1000, 30));
  await wait();
  assert.equal(made.length, 1, 'the same box again');
  assert.equal(box.styles.left, 'auto', 'on the right it grows to the left');
  assert.equal(box.styles.bottom, 'auto', 'and at the top it goes under the button');
  assert.equal(box.styles.top, '69px');
});

test('a pointer passing over shows nothing, and the next button keeps its own tip', async () => {
  const { tip, panel, element, made, wait, timers } = setup();
  const a = tip(panel, element(), 'A');
  const b = tip(panel, element(), 'B');
  a.on.MouseEnter(at(100, 400));
  a.on.MouseLeave();
  assert.equal(timers.size, 0);
  a.on.MouseEnter(at(100, 400));
  b.on.MouseEnter(at(200, 400));
  a.on.MouseLeave(); // late
  await wait();
  assert.equal(made[0].text, 'B');
});

test('a press takes the tip away, and a redraw keeps it true to the button', async () => {
  const { tip, renderTip, bindClick, panel, element, made, wait } = setup();
  let says = 'Pause';
  const el = tip(panel, element(), () => says);
  bindClick(panel, el, () => {});
  el.on.MouseEnter(at(100, 400));
  await wait();
  says = 'Play';
  renderTip(panel);
  assert.equal(made[0].text, 'Play');
  el.on.Click();
  assert.equal(made[0].styles.display, 'none');
  el.on.MouseEnter(at(100, 400));
  await wait();
  panel.display(el, false);
  renderTip(panel);
  assert.equal(made[0].styles.display, 'none', 'a button that went takes its tip along');
});

test('no button or chip is made without a tip, and every tip is used', () => {
  let used = '';
  for (const file of fs.readdirSync(DIR)) {
    if (['tips.ts', 'kit.ts', 'elements.ts', 'panel.ts'].includes(file)) continue;
    const src = fs.readFileSync(path.join(DIR, file), 'utf8');
    used += src;
    for (const m of src.matchAll(/(?:await (?:button|link|symBtn)|(?<!import .*)\bkitChip)\(/g)) {
      const line = src.slice(0, m.index).split('\n').length;
      assert.ok(src.slice(0, m.index).endsWith('tip(panel, '), `${file}:${line} has no tip`);
    }
  }
  const { TIPS } = setup();
  for (const key of Object.keys(TIPS)) assert.match(used, new RegExp(`TIPS\\.${key}\\b`), `${key} is not used`);
});
