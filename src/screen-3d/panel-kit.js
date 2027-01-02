// The same as panel.js in the AudioLink and 3D Screen snippets, which is why it isn't TypeScript: change all three.
// What snippet.js stands on: loading its .bee files, and its panel. The AudioLink and 3D Screen snippets and Fire-V-Player's
// 3D screen have the same copy, and share whichever loads first when more than one is in a world.
//
// Loading: the .bee files are encrypted asset bundles with a small Visual Scripting graph each. Visual Scripting skips a
// graph that loads while another is loading, and says nothing, so they are loaded one at a time, after the world itself,
// and each graph says hello. One that doesn't is taken away and loaded again. The panels are made here, so they are
// there whatever happens to a .bee file.
(() => {
  if (window.FireRatSnippets) return;
  const LOG = 'FireRat snippets';
  const wait = ms => new Promise(r => setTimeout(r, ms));
  const scene = () => (BS.Scene || BS.BanterScene).GetInstance();
  const V = a => new BS.Vector3(...a);

  // Once the SDK is there.
  const sdk = new Promise(done => { if (window.BS) done(); else window.addEventListener('bs-loaded', () => done(), { once: true }); });
  // Once the world itself has loaded, or has had long enough.
  const ready = sdk.then(() => new Promise(done => {
    if (scene().unityLoaded) return done();
    scene().On('unity-loaded', done);
    setTimeout(done, 20000);
  }));

  // ---- settings on the <bs-snippet>

  const read = (el, name) => String(el.getAttribute(name) || '').trim();
  const flag = (el, name, other) => read(el, name) === '' ? other : read(el, name).toLowerCase() === 'true';
  const number = (el, name, other, lo, hi) => { const n = parseFloat(read(el, name)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : other; };
  // "x y z"; for a size, one number will do.
  const three = (el, name, other) => {
    const n = read(el, name).split(/[\s,]+/).map(Number);
    if (n.length === 3 && n.every(Number.isFinite)) return n;
    return n.length === 1 && n[0] > 0 && name.endsWith('scale') ? [n[0], n[0], n[0]] : other;
  };
  // Where a place in something's own space is in the world.
  const placed = (local, position, rotation, scale) => {
    const rig = moveRig();
    return rig.qRotate(rig.qEuler(rotation), local.map((v, i) => v * scale[i])).map((v, i) => v + position[i]);
  };

  // Calls start(element) for each <bs-snippet name="..."> with a script, now and later, and what it returned when it goes.
  function snippets(name, start) {
    const running = new Map();
    const scan = () => {
      for (const [el, stop] of running) if (!el.isConnected) { running.delete(el); if (stop) stop(); }
      for (const el of document.querySelectorAll(`bs-snippet[name="${name}"][script]`)) if (!running.has(el)) {
        running.set(el, null);
        const stop = start(el);
        running.set(el, stop);
      }
    };
    const run = () => { scan(); new MutationObserver(scan).observe(document.body, { childList: true, subtree: true }); };
    sdk.then(() => { if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', run); else run(); });
  }

  // ---- the .bee files

  const parts = new Map(); // those loading or loaded, by the name of their object
  const listeners = {};
  let count = 0, queue = ready;

  class Part {
    // key: what its graph listens for;  onReady: called each time its graph has started
    constructor({ key, url, position, rotation, scale, onReady }) {
      Object.assign(this, { key, url, position, rotation, scale: scale || [1, 1, 1], onReady, alive: false, gone: false, tries: 0, obj: null, id: null });
      this.load();
    }
    load() { queue = queue.then(() => this.attempt()).catch(e => console.warn(`${LOG}: ${this.key}`, e)); }
    async attempt() {
      if (this.gone) return;
      this.tries++;
      const id = this.id = `${this.key}-${++count}`;
      const hello = new Promise(done => { this.hello = done; });
      parts.set(id, this);
      const obj = this.obj = new BS.GameObject({ name: id, localPosition: V(this.position), localEulerAngles: V(this.rotation), localScale: V(this.scale) });
      (async () => {
        await obj.Async();
        const url = this.url;
        await obj.AddComponent(new BS.AssetBundle({ windowsUrl: url, osxUrl: url, linuxUrl: url, androidUrl: url, iosUrl: url, vosUrl: url, isScene: false }));
        // "*" = the first prefab in the AssetBundle on this same object.
        const item = new BS.KitItem({ path: '*' });
        // Once it's there, its graph says hello at once, or never will.
        item.On('loaded', () => setTimeout(() => this.id === id && this.hello(false), 5000));
        await obj.AddComponent(item);
      })().catch(e => console.warn(`${LOG}: ${this.key} did not load`, e));
      // A slow download has longer, but doesn't hold up the next file.
      const settled = Promise.race([hello, wait(30000 + this.tries * 10000).then(() => false)]).then(ok => {
        if (this.gone || this.id !== id) return;
        if (ok) {
          this.alive = true;
          this.onReady();
          return;
        }
        this.unload();
        if (this.tries >= 6) { console.error(`${LOG}: ${this.key} would not load`); return; }
        console.log(`${LOG}: ${this.key} came up empty, loading it again`);
        setTimeout(() => this.load(), 500 * this.tries);
      });
      await Promise.race([settled, wait(12000)]);
    }
    // Text for its graph, twice: it may only just have started listening.
    send(text) {
      const go = () => {
        if (this.alive) Promise.resolve(scene().SendToVisualScripting(this.key, `${this.id};${text}`)).catch(e => console.warn(`${LOG}: ${this.key}`, e));
      };
      go();
      clearTimeout(this.again);
      this.again = setTimeout(go, 700);
    }
    unload() {
      this.alive = false;
      parts.delete(this.id);
      try { this.obj.Destroy(); } catch (e) { }
    }
    remove() {
      this.gone = true;
      if (this.obj) this.unload();
    }
  }

  // ---- settings an admin makes for everyone: protected space state, which only admins can write

  function shared(key, changed) {
    // After saving, what was there before can still arrive for a moment: it mustn't undo what was just chosen.
    let last, sent = null;
    const take = value => {
      if (sent && value !== sent.value && Date.now() < sent.until) return;
      sent = null;
      if (typeof value === 'string' || value == null) { last = value; changed(value || null); }
    };
    const now = () => ((scene().spaceStateJson || {}).protected || {})[key];
    scene().On('space-state', e => {
      for (const c of (e && e.detail && e.detail.changes) || []) if (c.path === key && c.scope === 'protected') take(c.deleted ? null : c.value);
    });
    const look = () => { const v = now(); if (v !== undefined && v !== last) take(v); };
    const timer = setInterval(look, 2000);
    look();
    return {
      save: value => { last = value; sent = { value, until: Date.now() + 6000 }; return Promise.resolve(scene().SpaceStateSet(key, value, { protected: true })); },
      stop: () => clearInterval(timer)
    };
  }
  const isAdmin = () => !!(scene().localUser && scene().localUser.isSpaceAdmin);

  // ---- panels

  const C = { blue: '#1565c0', orange: '#b84300', green: '#2e7d32', normal: '#2a2a36', tab: '#5a5a78', text: '#f2f2f5', dim: '#b4b4c2', clear: 'rgba(0, 0, 0, 0)' };
  const CARD = { backgroundColor: 'rgba(15, 18, 26, 0.96)', display: 'flex', flexDirection: 'column', width: '100%', paddingTop: '18px', paddingBottom: '14px', paddingLeft: '22px',
    paddingRight: '22px', borderRadius: '24px', borderWidth: '3px', borderColor: 'rgba(80, 95, 125, 0.85)' };

  let infoScript = null;
  const gameInfo = () => infoScript = infoScript || new Promise(resolve => {
    if (window.FireGameInfo) return resolve(window.FireGameInfo);
    const s = document.createElement('script');
    s.src = 'https://firer.at/donate/game-info.js';
    s.onload = () => resolve(window.FireGameInfo || null);
    s.onerror = () => resolve(null);
    document.head.appendChild(s);
  });

  // A panel that turns to face you, with the games' bar under it to move it and their (i) button.
  //   fill(p): makes what is in it, and returns { card: the element the info card covers, header: where (i) goes }
  class Panel {
    constructor(o) {
      Object.assign(this, o, { up: false, gone: false, all: [], styles: new Map() });
      ready.then(() => this.make());
    }
    async make() {
      for (let tries = 0; tries < 5 && !this.gone; tries++) {
        try { await this.build(); return; } catch (e) {
          console.warn(`${LOG}: the ${this.name} panel could not be made, trying again`, e);
          this.clear();
          await wait(3000);
        }
      }
    }
    async build() {
      const s = this.size;
      this.mover = await new BS.GameObject({ name: this.name + ' Mover', localPosition: V(this.place), localEulerAngles: V([0, 0, 0]), localScale: V([s, s, s]) }).Async();
      this.obj = await new BS.GameObject({ name: this.name, parent: this.mover, localPosition: V([0, 0, 0]), localEulerAngles: V([0, 0, 0]), localScale: V([1, 1, 1]) }).Async();
      const billboard = await this.mover.AddComponent(new BS.BanterBillboard({ smoothing: 1, enableXAxis: false, enableYAxis: true }));
      billboard.enableXAxis = false;
      this.ui = await this.obj.AddComponent(new BS.BanterUI(new BS.Vector2(this.width, this.height), false));
      const made = await this.fill(this);
      if (this.gone) { this.clear(); return; }
      this.up = true;
      this.show();
      console.log(`${LOG}: ${this.name} ready`);
      gameInfo().then(info => info && !this.gone && info.attach({
        panel: this.ui, root: made.card, header: made.header, anchor: this.obj, anchorScale: s, panelPixels: [this.width, this.height], fontScale: 1.55,
        mount: { position: this.place, parentScale: 1 }, game: this.title, guideUrl: this.guide, blurb: this.blurb
      })).catch(e => console.warn(`${LOG}: no info button`, e));
      // The panel works without its bar.
      addMoveBar({ title: this.name, mover: this.mover, place: this.place, scale: [s, s, s], panelHeight: this.height })
        .then(bar => { if (this.gone) bar.remove(); else this.bar = bar; }, e => console.warn(`${LOG}: could not add the bar that moves the panel`, e));
    }
    clear() {
      this.up = false;
      if (this.bar) { try { this.bar.remove(); } catch (e) { } this.bar = null; }
      for (const el of this.all.reverse()) { try { el.Destroy(); } catch (e) { } }
      this.all = [];
      this.styles.clear();
      if (this.mover) { try { this.mover.Destroy(); } catch (e) { } this.mover = null; }
    }
    remove() { this.gone = true; this.clear(); }

    async element(kind, parent, styles, words) {
      const el = kind === 'button' ? this.ui.CreateButton(parent) : kind === 'label' ? this.ui.CreateLabel(undefined, parent) : this.ui.CreateVisualElement(parent);
      await el.Async();
      this.all.push(el);
      if (words !== undefined) this.write(el, words);
      this.style(el, Object.assign({ backgroundColor: C.clear }, styles));
      if (!parent && el.parent && el.parent.SetStyles) el.parent.SetStyles({ backgroundColor: C.clear });
      return el;
    }
    div(parent, styles) { return this.element('div', parent, styles); }
    row(parent, height, top, styles) {
      return this.div(parent, Object.assign({ flexDirection: 'row', alignItems: 'stretch', width: '100%', height, marginTop: top, flexShrink: '0' }, styles));
    }
    label(parent, size, colour, top, words, styles) { return this.element('label', parent, Object.assign({ color: colour, fontSize: size, marginTop: top, whiteSpace: 'normal' }, styles), words); }
    async button(parent, words, click, styles) {
      const el = await this.element('button', parent, Object.assign({ backgroundColor: C.normal, backgroundImage: 'none', color: C.text, fontSize: '27px', borderWidth: '0px', borderRadius: '14px',
        marginLeft: '4px', marginRight: '4px', paddingLeft: '6px', paddingRight: '6px', paddingTop: '0px', paddingBottom: '0px', textAlign: 'center', whiteSpace: 'normal' }, styles), words);
      el.OnClick(() => { try { click(); } catch (e) { console.error(LOG, e); } });
      return el;
    }
    // A row of buttons of the same width.
    async buttons(parent, names, click) {
      const made = [];
      for (let i = 0; i < names.length; i++) made.push(await this.button(parent, names[i], () => click(i), { flexGrow: '1', width: '0px' }));
      return made;
    }
    // For You | Everyone for admins, and a plain Just You for everyone else.
    async scope(parent, chosen) {
      const both = await this.div(parent, { flexDirection: 'row', height: '56px', display: 'none' });
      const you = await this.button(both, 'For You', () => chosen(false), { width: '140px', height: '56px', fontSize: '25px', marginRight: '2px' });
      const all = await this.button(both, 'Everyone', () => chosen(true), { width: '140px', height: '56px', fontSize: '25px', marginLeft: '2px' });
      const just = await this.label(parent, '24px', C.text, '0px', 'Just You', { backgroundColor: '#0d3c73', borderRadius: '10px', paddingLeft: '14px', paddingRight: '14px', paddingTop: '8px', paddingBottom: '8px' });
      return (admin, everyone) => {
        this.visible(both, admin);
        this.visible(just, !admin);
        this.style(you, { backgroundColor: everyone ? C.normal : C.blue });
        this.style(all, { backgroundColor: everyone ? C.orange : C.normal });
      };
    }
    style(el, styles) { // only what changed
      const was = this.styles.get(el) || {}, diff = {};
      let any = false;
      for (const k in styles) if (was[k] !== styles[k]) { diff[k] = was[k] = styles[k]; any = true; }
      this.styles.set(el, was);
      if (any) el.SetStyles(diff);
    }
    write(el, value) { if (el.__said !== value) el.text = el.__said = value; }
    visible(el, on) { this.style(el, { display: on ? 'flex' : 'none' }); }
    lit(el, on, colour) { this.style(el, { backgroundColor: on ? colour || C.blue : C.normal }); }
  }

  // The move bar is the board games' own code (from Chess.js), which places things in a board's space.
  const config = { boardPosition: [0, 0, 0], boardRotation: [0, 0, 0], boardScale: [1, 1, 1] };
  // --- The bar under the panel, which moves it ---
  // The same code is in each of the board games, and works as the one under Fire-V-Player's playlist
  // panel. A click on the bar picks the panel up and takes it along until the next click puts it down:
  // - In VR it is held by the hand that clicked, as if on the end of its pointer.
  // - On desktop an invisible screen goes up just in front of the eyes, so the cursor is always on
  //   something that says where it is. The panel stays on the cursor's line, and the scroll wheel
  //   brings it closer or sends it further.
  // Each player moves only their own copy of the panel. It stays there until they reload the world.
  const MOVE_BAR = { width: 300, height: 40, gap: 4, idle: '#9a9aa0', hover: '#d8d8de', held: '#4CAF50' };

  // What every game in the world shares for this: where the head and hands are, the invisible screen,
  // and the one drag there can be at a time.
  function moveRig() {
      if (window.__firerMoveRig3) return window.__firerMoveRig3;
      const scene = BS.BanterScene.GetInstance();
      const PN = BS.PN || BS.PropertyName;
      const wait = ms => new Promise(r => setTimeout(r, ms));
      const v3 = p => Array.isArray(p) ? p.slice() : [p.x, p.y, p.z];
      const q4 = q => Array.isArray(q) ? q.slice() : [q.x, q.y, q.z, q.w];
      const add = (a, b) => a.map((v, i) => v + b[i]);
      const sub = (a, b) => a.map((v, i) => v - b[i]);
      // Rotations in Unity's convention: Euler degrees applied Z, then X, then Y.
      const qMul = (a, b) => [
          a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
          a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
          a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
          a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
      ];
      const qInv = q => [-q[0], -q[1], -q[2], q[3]];
      const qRotate = (q, v) => qMul(qMul(q, [v[0], v[1], v[2], 0]), qInv(q)).slice(0, 3);
      const qEuler = e => {
          const ax = (i, deg) => { const q = [0, 0, 0, Math.cos(deg * Math.PI / 360)]; q[i] = Math.sin(deg * Math.PI / 360); return q; };
          return qMul(qMul(ax(1, e[1]), ax(0, e[0])), ax(2, e[2]));
      };
      const qToEuler = q => {
          const [x, y, z, w] = q, R = 180 / Math.PI;
          const sx = Math.max(-1, Math.min(1, 2 * (w * x - y * z)));
          if (Math.abs(sx) > 1 - 1e-9) return [Math.sign(sx) * 90, 2 * Math.atan2(y, w) * R, 0];
          return [Math.asin(sx) * R, Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y)) * R, Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)) * R];
      };
      async function setLocal(go, pos, euler) {
          if (pos) {
              if (typeof go.SetLocalPosition === 'function') await go.SetLocalPosition(new BS.Vector3(...pos));
              else go.transform.localPosition = new BS.Vector3(...pos);
          }
          if (euler) {
              if (typeof go.SetLocalEulerAngles === 'function') await go.SetLocalEulerAngles(new BS.Vector3(...euler));
              else go.transform.localEulerAngles = new BS.Vector3(...euler);
          }
      }
      const rig = window.__firerMoveRig3 = { vr: null, drag: null, endedAt: 0, start, end, v3, qRotate, qInv, qEuler, setLocal };

      // --- Where the head and hands are, in the world ---
      // Empty objects on them, whose places Unity reports. The SDK drops attachments when the player
      // leaves, so they are made again when they come back.
      const poses = {}; // head, left, right: { pos, q }
      let markers = [], gen = 0, updateHead = null;
      const headPose = () => poses.head || updateHead;
      scene.On('pose-update', e => {
          const h = e && e.detail && e.detail.head;
          if (h && h.position && h.rotation) updateHead = { pos: v3(h.position), q: q4(h.rotation) };
      });
      function dropMarkers() {
          gen++;
          if (rig.drag) end(); // any drag, the desktop one too: its timer stops and its screen goes out of sight
          for (const go of markers) { try { go.Destroy(); } catch (e) { } }
          markers = [];
          for (const k of Object.keys(poses)) delete poses[k];
      }
      async function follow(part, attach) {
          const mine = gen;
          let go = null;
          try {
              go = await new BS.GameObject(`MoveBar_${part}`).Async();
              if (gen !== mine) { go.Destroy(); return; }
              markers.push(go);
              await attach(go);
              if (gen !== mine || typeof go.WatchTransform !== 'function' || !PN) return;
              await go.WatchTransform([PN.position, PN.rotation], t => {
                  if (gen === mine && t && t.position && t.rotation) poses[part] = { pos: v3(t.position), q: q4(t.rotation) };
              });
          } catch (e) { console.warn(`Move bar: could not follow the ${part}`, e); }
      }
      async function makeMarkers() {
          dropMarkers();
          const mine = gen;
          while (!scene.localUser || scene.localUser.uid === undefined) await wait(500);
          await wait(1000); // so the SDK is ready to attach
          if (gen !== mine) return;
          const uid = scene.localUser.uid;
          const LAP = BS.LegacyAttachmentPosition || {};
          const legacy = typeof scene.LegacyAttachObject === 'function';
          if (typeof BS.AttachedObject === 'function') {
              await follow('head', async go => {
                  const attached = await go.AddComponent(new BS.AttachedObject({ uid, avatarAttachmentPoint: BS.AvatarBoneName ? BS.AvatarBoneName.HEAD : 0 }));
                  await attached.Attach(uid);
              });
          } else if (legacy && LAP.HEAD !== undefined) await follow('head', go => scene.LegacyAttachObject(go, uid, LAP.HEAD));
          if (!rig.vr || !legacy) return;
          for (const [side, part] of [['left', LAP.LEFT_HAND !== undefined ? LAP.LEFT_HAND : 2], ['right', LAP.RIGHT_HAND !== undefined ? LAP.RIGHT_HAND : 3]]) {
              if (gen !== mine) return;
              await follow(side, go => scene.LegacyAttachObject(go, uid, part));
          }
      }
      scene.On('user-left', e => { if (e && e.detail && e.detail.isLocal) dropMarkers(); });
      scene.On('user-joined', e => { if (e && e.detail && e.detail.isLocal && !markers.length) setTimeout(() => { if (!markers.length) makeMarkers(); }, 5000); });

      // Which hand clicked: the client's trigger events say so. The holding hand's next press puts the
      // panel down, wherever it points.
      let trigger = null;
      scene.On('button-pressed', e => {
          const b = e && e.detail;
          if (!b || !BS.ButtonType || b.button !== BS.ButtonType.TRIGGER) return;
          const HS = BS.HandSide || {};
          const side = b.side === 'left' || (HS.LEFT !== undefined && b.side === HS.LEFT) ? 'left'
              : b.side === 'right' || (HS.RIGHT !== undefined && b.side === HS.RIGHT) ? 'right' : null;
          if (!side) return;
          trigger = { side, at: Date.now() };
          if (rig.drag && rig.drag.hand === side && Date.now() - rig.drag.at > 400) end();
      });
      // The hand whose trigger just went down, else the one pointing most nearly at `grab`.
      function pickHand(grab, pressed, at) {
          if (pressed && at - pressed.at < 800) return poses[pressed.side] ? pressed.side : null;
          let best = null, bestDot = -2;
          for (const side of ['left', 'right']) {
              const h = poses[side];
              if (!h) continue;
              const f = qRotate(h.q, [0, 0, 1]), v = sub(grab, h.pos);
              const dot = (f[0] * v[0] + f[1] * v[1] + f[2] * v[2]) / (Math.hypot(...v) || 1);
              if (dot > bestDot) { bestDot = dot; best = side; }
          }
          return best;
      }

      // --- Dragging ---
      // `bar`: { place, toWorld, toLocal, mover, metresPerPx, dropM, showGrip } (see addMoveBar).
      let writes = Promise.resolve(); // the drag's writes still on their way
      // The panel turns to face the player (its billboard): its turn about the vertical, seen from `head`.
      const facing = (pos, head) => {
          const x = pos[0] - head[0], z = pos[2] - head[2];
          return qEuler([0, Math.hypot(x, z) > 0.05 ? Math.atan2(x, z) * 180 / Math.PI : 0, 0]);
      };
      function start(bar, e) {
          if (rig.drag) return;
          const d = rig.drag = { bar, at: Date.now(), trigger, busy: true, from: bar.place.slice() };
          bar.showGrip();
          writes = writes.then(() => begin(d, e)).catch(err => {
              console.warn('Move bar: could not pick the panel up', err);
              if (rig.drag === d) end();
          }).then(() => { d.busy = false; });
      }
      function begin(d, e) {
          if (rig.drag !== d) return;
          const { bar } = d, head = headPose();
          if (!head) { end(); return; } // not known yet
          const centre = bar.toWorld(bar.place);
          // The point on the bar that was clicked, from the panel's middle.
          const x = e && Number(e.clientX);
          const px = e && e.clientX != null && Number.isFinite(x) ? Math.max(0, Math.min(MOVE_BAR.width, x)) : MOVE_BAR.width / 2;
          d.grabOff = [(px - MOVE_BAR.width / 2) * bar.metresPerPx, -bar.dropM, 0];
          const grab = add(centre, d.bar.offset(facing(centre, head.pos), d.grabOff));
          d.hand = rig.vr ? pickHand(grab, d.trigger, d.at) : null;
          if (d.hand) {
              const h = poses[d.hand];
              d.local = qRotate(qInv(h.q), sub(grab, h.pos));
          } else {
              const v = sub(grab, head.pos), len = Math.hypot(...v);
              d.dist = len > 1e-6 ? len : 0.3;
              d.dir = len > 1e-6 ? qRotate(qInv(head.q), v.map(c => c / len)) : [0, 0, 1];
              makeScreen().catch(err => console.warn('Move bar: could not make the drag screen', err));
          }
          d.centre = centre;
          d.timer = setInterval(() => tick(d), 33);
      }
      // Puts the panel where the hand or the cursor's line has it now. One round of writes at a time.
      function tick(d) {
          const head = headPose();
          if (rig.drag !== d || d.busy || !head) return;
          let target, plane = null;
          if (d.hand) {
              const h = poses[d.hand];
              if (!h) return;
              target = add(h.pos, qRotate(h.q, d.local));
          } else {
              target = add(head.pos, qRotate(head.q, d.dir).map(c => c * d.dist));
              // The invisible screen stays just in front of the eyes, square to them.
              if (screen) plane = { pos: add(head.pos, qRotate(head.q, [0, 0, SCREEN.depth])), q: head.q, head };
          }
          // Where the panel's middle goes so that the clicked point is at `target`, once it has turned to
          // face the player from there.
          let centre = d.centre;
          // Right above or below the head (about the grab point's distance from the panel's middle, or nearer)
          // the turn to face the player swings round, so the middle has no steady place: it keeps the last one
          // across and only follows up and down.
          const across = Math.hypot(target[0] - head.pos[0], target[2] - head.pos[2]);
          const off = d.bar.offset(facing(d.centre, head.pos), d.grabOff);
          if (across <= Math.hypot(off[0], off[2]) + 0.1) centre = [d.centre[0], target[1] - off[1], d.centre[2]];
          else for (let i = 0; i < 6; i++) centre = sub(target, d.bar.offset(facing(centre, head.pos), d.grabOff));
          const jobs = [];
          if (d.failed || Math.hypot(...sub(centre, d.centre)) >= 0.002) {
              const local = d.bar.toLocal(centre);
              jobs.push(setLocal(d.bar.mover, local).then(() => {
                  d.failed = false;
                  d.centre = centre;
                  if (!d.cancelled) d.bar.place.splice(0, 3, ...local);
              }, () => { d.failed = true; }));
          }
          // The screen's place is used for the cursor only once Unity has taken it.
          if (plane) jobs.push(setLocal(screen, plane.pos, qToEuler(plane.q)).then(() => { d.plane = plane; }, () => { d.plane = null; }));
          if (!jobs.length) return;
          d.busy = true;
          writes = Promise.all(jobs).then(() => { d.busy = false; });
      }
      // Puts the panel down; with `cancel`, back where it was picked up (for when it is next built).
      function end(cancel) {
          const d = rig.drag;
          if (!d) return;
          rig.drag = null;
          rig.endedAt = Date.now();
          clearInterval(d.timer);
          d.bar.showGrip();
          if (cancel) {
              d.cancelled = true;
              d.bar.place.splice(0, 3, ...d.from);
          }
          // The screen goes out of sight after the writes still on their way, unless another drag has it.
          writes = writes.then(async () => {
              const gone = screen;
              if (!gone || (rig.drag && !rig.drag.hand)) return;
              try { await setLocal(gone, [0, -1000, 0]); } catch (e) {
                  // It can't be left in front of the eyes, catching clicks: the next drag makes a new one.
                  screen = null;
                  try { gone.Destroy(); } catch (err) { }
              }
          });
      }

      // --- The invisible screen for desktop ---
      // `px` pixels and `width` metres wide, `depth` metres from the eyes: the cursor can't leave it.
      const SCREEN = { px: 512, width: 3, depth: 0.3 };
      let screen = null, making = false;
      async function makeScreen() {
          if (screen || making) return;
          making = true;
          let go = null;
          try {
              const k = SCREEN.width / (SCREEN.px / 100); // a UI is 100 pixels per metre at scale 1
              go = await new BS.GameObject({ name: 'MoveBar_Screen', localPosition: new BS.Vector3(0, -1000, 0), localScale: new BS.Vector3(k, k, k) }).Async();
              const UI = BS.BanterUI || BS.UI;
              const ui = await go.AddComponent(new UI(new BS.Vector2(SCREEN.px, SCREEN.px), false));
              if (typeof ui.SetBackgroundColor === 'function') ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
              const el = ui.CreateVisualElement();
              await el.Async();
              // All but invisible: still something for the pointer to land on.
              el.SetStyles({ width: '100%', height: '100%', backgroundColor: 'rgba(0, 0, 0, 0.01)' });
              const m = SCREEN.width / SCREEN.px;
              el.OnMouseMove(e => {
                  const d = rig.drag, p = d && d.plane;
                  const x = e ? Number(e.clientX) : NaN, y = e ? Number(e.clientY) : NaN;
                  if (!p || d.hand || !Number.isFinite(x) || !Number.isFinite(y)) return;
                  // The cursor's place in the world, then as a line from the eyes.
                  const at = add(p.pos, qRotate(p.q, [(x - SCREEN.px / 2) * m, -(y - SCREEN.px / 2) * m, 0]));
                  const v = sub(at, p.head.pos), len = Math.hypot(...v);
                  if (len > 1e-6) d.dir = qRotate(qInv(p.head.q), v.map(c => c / len));
              });
              // The next click, wherever the cursor is, puts the panel down.
              el.OnMouseDown(e => {
                  if (e && e.button) return;
                  if (rig.drag && !rig.drag.hand && Date.now() - rig.drag.at > 300) end();
              });
              if (typeof el.OnWheel === 'function') el.OnWheel(e => {
                  const d = rig.drag, dy = e ? Number(e.deltaY) : 0;
                  if (d && !d.hand && dy) d.dist = Math.max(0.4, Math.min(15, d.dist * Math.pow(1.1, -Math.sign(dy))));
              });
              screen = go;
          } catch (err) {
              if (go) { try { go.Destroy(); } catch (e) { } }
              throw err;
          } finally { making = false; }
      }

      (async () => {
          // A standalone headset is always in VR; anything else is asked.
          if (/Quest|OculusBrowser|Pico/i.test(navigator.userAgent || '')) rig.vr = true;
          else if (typeof scene.IsVR !== 'function') rig.vr = true; // an older client: follows the hands if it has them
          else rig.vr = (await Promise.race([scene.IsVR(), wait(3000)]).catch(() => true)) !== false;
          makeMarkers().catch(e => console.warn('Move bar: could not follow the player', e));
          if (!rig.vr) await makeScreen(); // now, so the first drag follows the cursor straight away
      })().catch(e => console.warn('Move bar: could not set up', e));
      return rig;
  }

  // Puts the bar under a panel.
  //   mover: the object that holds the panel and turns to face the player. The bar goes in it beside the
  //          panel, as a UI inside another UI's object doesn't show.
  //   place: [x, y, z], where the mover is in the board's root. Kept up to date as the panel is moved.
  //   scale: the mover's scale, [x, y, z];  panelHeight: the panel's height in pixels
  async function addMoveBar({ title, mover, place, scale, panelHeight }) {
      const rig = moveRig();
      const boardPos = rig.v3(config.boardPosition), boardQ = rig.qEuler(rig.v3(config.boardRotation));
      const boardScale = rig.v3(config.boardScale).map(n => n || 1);
      const drop = (panelHeight + MOVE_BAR.height) / 200 + MOVE_BAR.gap / 100; // a UI is 100 pixels per metre at scale 1
      let obj = null, rootEl = null, grip = null;
      try {
          obj = await new BS.GameObject({
              name: title + '_MoveBar',
              parent: mover,
              localPosition: new BS.Vector3(0, -drop, 0),
              localEulerAngles: new BS.Vector3(0, 0, 0),
              localScale: new BS.Vector3(1, 1, 1)
          }).Async();
          const ui = await obj.AddComponent(new BS.BanterUI(new BS.Vector2(MOVE_BAR.width, MOVE_BAR.height), false));
          if (typeof ui.SetBackgroundColor === 'function') ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
          rootEl = ui.CreateVisualElement();
          await rootEl.Async();
          const clear = { backgroundColor: 'rgba(0, 0, 0, 0)' };
          // A grey pill. The bar around it is clear, but still there to point at, so it's easy to hit.
          rootEl.SetStyles({ ...clear, display: 'flex', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', width: '100%', height: '100%' });
          if (rootEl.parent && rootEl.parent.SetStyles) rootEl.parent.SetStyles(clear);
          grip = ui.CreateVisualElement(rootEl);
          await grip.Async();
          grip.SetStyles({ width: '230px', height: '14px', borderRadius: '7px', backgroundColor: MOVE_BAR.idle });
      } catch (err) {
          // What was made of it goes (its elements first, as for the panel), so a failed bar leaves nothing behind.
          for (const x of [grip, rootEl, obj]) { if (x) { try { x.Destroy(); } catch (e) { } } }
          throw err;
      }
      let hover = false;
      const bar = {
          mover, place,
          // In the panel's own metres (its scale only): offset() then turns them and applies the board's scale,
          // in that order, as Unity shows the panel (it turns before the board's scale is applied).
          metresPerPx: Math.abs(scale[0]) / 100,
          dropM: drop * Math.abs(scale[1]),
          offset: (q, u) => rig.qRotate(boardQ, rig.qRotate(rig.qInv(boardQ), rig.qRotate(q, u)).map((v, i) => v * boardScale[i])),
          toWorld: p => rig.qRotate(boardQ, p.map((v, i) => v * boardScale[i])).map((v, i) => v + boardPos[i]),
          toLocal: p => rig.qRotate(rig.qInv(boardQ), p.map((v, i) => v - boardPos[i])).map((v, i) => v / boardScale[i]),
          // Green while the panel is held, lighter under the pointer, else grey.
          showGrip: () => {
              const held = rig.drag && rig.drag.bar === bar;
              try { grip.SetStyles({ backgroundColor: held ? MOVE_BAR.held : hover ? MOVE_BAR.hover : MOVE_BAR.idle }); } catch (e) { }
          },
          // Before the panel is deleted. A panel still held then goes back to where it was picked up.
          remove: () => {
              if (rig.drag && rig.drag.bar === bar) rig.end(true);
              try { rootEl.Destroy(); } catch (e) { console.warn(title + ': could not delete the move bar', e); }
          }
      };
      if (typeof rootEl.OnMouseDown === 'function') {
          rootEl.OnMouseDown(e => {
              if (e && e.button) return; // the main button / trigger only
              if (Date.now() - rig.endedAt < 400) return; // the click that just put it down
              if (rig.drag) rig.end();
              else rig.start(bar, e);
          });
          rootEl.OnMouseEnter(() => { hover = true; bar.showGrip(); });
          rootEl.OnMouseLeave(() => { hover = false; bar.showGrip(); });
      }
      return bar;
  }

  // ---- what snippet.js uses, and what the graphs call (hello, event)

  window.FireRatSnippets = {
    wait, ready, read, flag, number, three, placed, snippets, Part, shared, isAdmin, Panel, C, CARD,
    on(name, f) { (listeners[name] = listeners[name] || []).push(f); },
    hello(id, ok) { const part = parts.get(id); if (part) part.hello(ok !== false); },
    event(name, value) { for (const f of listeners[name] || []) f(value); }
  };
})();
