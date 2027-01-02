// Generated from src/screen-3d/ by `npm run build`. Do not edit directly.

(() => {
  var __defProp = Object.defineProperty;
  var __defProps = Object.defineProperties;
  var __getOwnPropDescs = Object.getOwnPropertyDescriptors;
  var __getOwnPropSymbols = Object.getOwnPropertySymbols;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __propIsEnum = Object.prototype.propertyIsEnumerable;
  var __defNormalProp = (obj, key, value) => key in obj ? __defProp(obj, key, { enumerable: true, configurable: true, writable: true, value }) : obj[key] = value;
  var __spreadValues = (a, b) => {
    for (var prop in b || (b = {}))
      if (__hasOwnProp.call(b, prop))
        __defNormalProp(a, prop, b[prop]);
    if (__getOwnPropSymbols)
      for (var prop of __getOwnPropSymbols(b)) {
        if (__propIsEnum.call(b, prop))
          __defNormalProp(a, prop, b[prop]);
      }
    return a;
  };
  var __spreadProps = (a, b) => __defProps(a, __getOwnPropDescs(b));

  // src/screen-3d/panel-kit.js
  (() => {
    if (window.FireRatSnippets) return;
    const LOG = "FireRat snippets";
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const scene = () => (BS.Scene || BS.BanterScene).GetInstance();
    const V = (a) => new BS.Vector3(...a);
    const sdk = new Promise((done) => {
      if (window.BS) done();
      else window.addEventListener("bs-loaded", () => done(), { once: true });
    });
    const ready = sdk.then(() => new Promise((done) => {
      if (scene().unityLoaded) return done();
      scene().On("unity-loaded", done);
      setTimeout(done, 2e4);
    }));
    const read = (el, name) => String(el.getAttribute(name) || "").trim();
    const flag = (el, name, other) => read(el, name) === "" ? other : read(el, name).toLowerCase() === "true";
    const number = (el, name, other, lo, hi) => {
      const n = parseFloat(read(el, name));
      return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : other;
    };
    const three = (el, name, other) => {
      const n = read(el, name).split(/[\s,]+/).map(Number);
      if (n.length === 3 && n.every(Number.isFinite)) return n;
      return n.length === 1 && n[0] > 0 && name.endsWith("scale") ? [n[0], n[0], n[0]] : other;
    };
    const placed = (local, position, rotation, scale) => {
      const rig = moveRig();
      return rig.qRotate(rig.qEuler(rotation), local.map((v, i) => v * scale[i])).map((v, i) => v + position[i]);
    };
    function snippets(name, start2) {
      const running = /* @__PURE__ */ new Map();
      const scan = () => {
        for (const [el, stop] of running) if (!el.isConnected) {
          running.delete(el);
          if (stop) stop();
        }
        for (const el of document.querySelectorAll(`bs-snippet[name="${name}"][script]`)) if (!running.has(el)) {
          running.set(el, null);
          const stop = start2(el);
          running.set(el, stop);
        }
      };
      const run = () => {
        scan();
        new MutationObserver(scan).observe(document.body, { childList: true, subtree: true });
      };
      sdk.then(() => {
        if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run);
        else run();
      });
    }
    const parts = /* @__PURE__ */ new Map();
    const listeners = {};
    let count = 0, queue = ready;
    class Part {
      // key: what its graph listens for;  onReady: called each time its graph has started
      constructor({ key, url, position, rotation, scale, onReady }) {
        Object.assign(this, { key, url, position, rotation, scale: scale || [1, 1, 1], onReady, alive: false, gone: false, tries: 0, obj: null, id: null });
        this.load();
      }
      load() {
        queue = queue.then(() => this.attempt()).catch((e) => console.warn(`${LOG}: ${this.key}`, e));
      }
      async attempt() {
        if (this.gone) return;
        this.tries++;
        const id = this.id = `${this.key}-${++count}`;
        const hello = new Promise((done) => {
          this.hello = done;
        });
        parts.set(id, this);
        const obj = this.obj = new BS.GameObject({ name: id, localPosition: V(this.position), localEulerAngles: V(this.rotation), localScale: V(this.scale) });
        (async () => {
          await obj.Async();
          const url = this.url;
          await obj.AddComponent(new BS.AssetBundle({ windowsUrl: url, osxUrl: url, linuxUrl: url, androidUrl: url, iosUrl: url, vosUrl: url, isScene: false }));
          const item = new BS.KitItem({ path: "*" });
          item.On("loaded", () => setTimeout(() => this.id === id && this.hello(false), 5e3));
          await obj.AddComponent(item);
        })().catch((e) => console.warn(`${LOG}: ${this.key} did not load`, e));
        const settled = Promise.race([hello, wait(3e4 + this.tries * 1e4).then(() => false)]).then((ok) => {
          if (this.gone || this.id !== id) return;
          if (ok) {
            this.alive = true;
            this.onReady();
            return;
          }
          this.unload();
          if (this.tries >= 6) {
            console.error(`${LOG}: ${this.key} would not load`);
            return;
          }
          console.log(`${LOG}: ${this.key} came up empty, loading it again`);
          setTimeout(() => this.load(), 500 * this.tries);
        });
        await Promise.race([settled, wait(12e3)]);
      }
      // Text for its graph, twice: it may only just have started listening.
      send(text) {
        const go = () => {
          if (this.alive) Promise.resolve(scene().SendToVisualScripting(this.key, `${this.id};${text}`)).catch((e) => console.warn(`${LOG}: ${this.key}`, e));
        };
        go();
        clearTimeout(this.again);
        this.again = setTimeout(go, 700);
      }
      unload() {
        this.alive = false;
        parts.delete(this.id);
        try {
          this.obj.Destroy();
        } catch (e) {
        }
      }
      remove() {
        this.gone = true;
        if (this.obj) this.unload();
      }
    }
    function shared(key, changed) {
      let last, sent = null;
      const take = (value) => {
        if (sent && value !== sent.value && Date.now() < sent.until) return;
        sent = null;
        if (typeof value === "string" || value == null) {
          last = value;
          changed(value || null);
        }
      };
      const now = () => ((scene().spaceStateJson || {}).protected || {})[key];
      scene().On("space-state", (e) => {
        for (const c of e && e.detail && e.detail.changes || []) if (c.path === key && c.scope === "protected") take(c.deleted ? null : c.value);
      });
      const look = () => {
        const v = now();
        if (v !== void 0 && v !== last) take(v);
      };
      const timer = setInterval(look, 2e3);
      look();
      return {
        save: (value) => {
          last = value;
          sent = { value, until: Date.now() + 6e3 };
          return Promise.resolve(scene().SpaceStateSet(key, value, { protected: true }));
        },
        stop: () => clearInterval(timer)
      };
    }
    const isAdmin = () => !!(scene().localUser && scene().localUser.isSpaceAdmin);
    const C = { blue: "#1565c0", orange: "#b84300", green: "#2e7d32", normal: "#2a2a36", tab: "#5a5a78", text: "#f2f2f5", dim: "#b4b4c2", clear: "rgba(0, 0, 0, 0)" };
    const CARD = {
      backgroundColor: "rgba(15, 18, 26, 0.96)",
      display: "flex",
      flexDirection: "column",
      width: "100%",
      paddingTop: "18px",
      paddingBottom: "14px",
      paddingLeft: "22px",
      paddingRight: "22px",
      borderRadius: "24px",
      borderWidth: "3px",
      borderColor: "rgba(80, 95, 125, 0.85)"
    };
    let infoScript = null;
    const gameInfo = () => infoScript = infoScript || new Promise((resolve) => {
      if (window.FireGameInfo) return resolve(window.FireGameInfo);
      const s = document.createElement("script");
      s.src = "https://firer.at/donate/game-info.js";
      s.onload = () => resolve(window.FireGameInfo || null);
      s.onerror = () => resolve(null);
      document.head.appendChild(s);
    });
    class Panel {
      constructor(o) {
        Object.assign(this, o, { up: false, gone: false, all: [], styles: /* @__PURE__ */ new Map() });
        ready.then(() => this.make());
      }
      async make() {
        for (let tries = 0; tries < 5 && !this.gone; tries++) {
          try {
            await this.build();
            return;
          } catch (e) {
            console.warn(`${LOG}: the ${this.name} panel could not be made, trying again`, e);
            this.clear();
            await wait(3e3);
          }
        }
      }
      async build() {
        const s = this.size;
        this.mover = await new BS.GameObject({ name: this.name + " Mover", localPosition: V(this.place), localEulerAngles: V([0, 0, 0]), localScale: V([s, s, s]) }).Async();
        this.obj = await new BS.GameObject({ name: this.name, parent: this.mover, localPosition: V([0, 0, 0]), localEulerAngles: V([0, 0, 0]), localScale: V([1, 1, 1]) }).Async();
        const billboard = await this.mover.AddComponent(new BS.BanterBillboard({ smoothing: 1, enableXAxis: false, enableYAxis: true }));
        billboard.enableXAxis = false;
        this.ui = await this.obj.AddComponent(new BS.BanterUI(new BS.Vector2(this.width, this.height), false));
        const made = await this.fill(this);
        if (this.gone) {
          this.clear();
          return;
        }
        this.up = true;
        this.show();
        console.log(`${LOG}: ${this.name} ready`);
        gameInfo().then((info) => info && !this.gone && info.attach({
          panel: this.ui,
          root: made.card,
          header: made.header,
          anchor: this.obj,
          anchorScale: s,
          panelPixels: [this.width, this.height],
          fontScale: 1.55,
          mount: { position: this.place, parentScale: 1 },
          game: this.title,
          guideUrl: this.guide,
          blurb: this.blurb
        })).catch((e) => console.warn(`${LOG}: no info button`, e));
        addMoveBar({ title: this.name, mover: this.mover, place: this.place, scale: [s, s, s], panelHeight: this.height }).then((bar) => {
          if (this.gone) bar.remove();
          else this.bar = bar;
        }, (e) => console.warn(`${LOG}: could not add the bar that moves the panel`, e));
      }
      clear() {
        this.up = false;
        if (this.bar) {
          try {
            this.bar.remove();
          } catch (e) {
          }
          this.bar = null;
        }
        for (const el of this.all.reverse()) {
          try {
            el.Destroy();
          } catch (e) {
          }
        }
        this.all = [];
        this.styles.clear();
        if (this.mover) {
          try {
            this.mover.Destroy();
          } catch (e) {
          }
          this.mover = null;
        }
      }
      remove() {
        this.gone = true;
        this.clear();
      }
      async element(kind, parent, styles, words) {
        const el = kind === "button" ? this.ui.CreateButton(parent) : kind === "label" ? this.ui.CreateLabel(void 0, parent) : this.ui.CreateVisualElement(parent);
        await el.Async();
        this.all.push(el);
        if (words !== void 0) this.write(el, words);
        this.style(el, Object.assign({ backgroundColor: C.clear }, styles));
        if (!parent && el.parent && el.parent.SetStyles) el.parent.SetStyles({ backgroundColor: C.clear });
        return el;
      }
      div(parent, styles) {
        return this.element("div", parent, styles);
      }
      row(parent, height, top, styles) {
        return this.div(parent, Object.assign({ flexDirection: "row", alignItems: "stretch", width: "100%", height, marginTop: top, flexShrink: "0" }, styles));
      }
      label(parent, size, colour, top, words, styles) {
        return this.element("label", parent, Object.assign({ color: colour, fontSize: size, marginTop: top, whiteSpace: "normal" }, styles), words);
      }
      async button(parent, words, click, styles) {
        const el = await this.element("button", parent, Object.assign({
          backgroundColor: C.normal,
          backgroundImage: "none",
          color: C.text,
          fontSize: "27px",
          borderWidth: "0px",
          borderRadius: "14px",
          marginLeft: "4px",
          marginRight: "4px",
          paddingLeft: "6px",
          paddingRight: "6px",
          paddingTop: "0px",
          paddingBottom: "0px",
          textAlign: "center",
          whiteSpace: "normal"
        }, styles), words);
        el.OnClick(() => {
          try {
            click();
          } catch (e) {
            console.error(LOG, e);
          }
        });
        return el;
      }
      // A row of buttons of the same width.
      async buttons(parent, names, click) {
        const made = [];
        for (let i = 0; i < names.length; i++) made.push(await this.button(parent, names[i], () => click(i), { flexGrow: "1", width: "0px" }));
        return made;
      }
      // For You | Everyone for admins, and a plain Just You for everyone else.
      async scope(parent, chosen) {
        const both = await this.div(parent, { flexDirection: "row", height: "56px", display: "none" });
        const you = await this.button(both, "For You", () => chosen(false), { width: "140px", height: "56px", fontSize: "25px", marginRight: "2px" });
        const all = await this.button(both, "Everyone", () => chosen(true), { width: "140px", height: "56px", fontSize: "25px", marginLeft: "2px" });
        const just = await this.label(parent, "24px", C.text, "0px", "Just You", { backgroundColor: "#0d3c73", borderRadius: "10px", paddingLeft: "14px", paddingRight: "14px", paddingTop: "8px", paddingBottom: "8px" });
        return (admin, everyone) => {
          this.visible(both, admin);
          this.visible(just, !admin);
          this.style(you, { backgroundColor: everyone ? C.normal : C.blue });
          this.style(all, { backgroundColor: everyone ? C.orange : C.normal });
        };
      }
      style(el, styles) {
        const was = this.styles.get(el) || {}, diff = {};
        let any = false;
        for (const k in styles) if (was[k] !== styles[k]) {
          diff[k] = was[k] = styles[k];
          any = true;
        }
        this.styles.set(el, was);
        if (any) el.SetStyles(diff);
      }
      write(el, value) {
        if (el.__said !== value) el.text = el.__said = value;
      }
      visible(el, on) {
        this.style(el, { display: on ? "flex" : "none" });
      }
      lit(el, on, colour) {
        this.style(el, { backgroundColor: on ? colour || C.blue : C.normal });
      }
    }
    const config = { boardPosition: [0, 0, 0], boardRotation: [0, 0, 0], boardScale: [1, 1, 1] };
    const MOVE_BAR = { width: 300, height: 40, gap: 4, idle: "#9a9aa0", hover: "#d8d8de", held: "#4CAF50" };
    function moveRig() {
      if (window.__firerMoveRig3) return window.__firerMoveRig3;
      const scene2 = BS.BanterScene.GetInstance();
      const PN = BS.PN || BS.PropertyName;
      const wait2 = (ms) => new Promise((r) => setTimeout(r, ms));
      const v3 = (p) => Array.isArray(p) ? p.slice() : [p.x, p.y, p.z];
      const q4 = (q) => Array.isArray(q) ? q.slice() : [q.x, q.y, q.z, q.w];
      const add = (a, b) => a.map((v, i) => v + b[i]);
      const sub = (a, b) => a.map((v, i) => v - b[i]);
      const qMul = (a, b) => [
        a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
        a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
        a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
        a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2]
      ];
      const qInv = (q) => [-q[0], -q[1], -q[2], q[3]];
      const qRotate = (q, v) => qMul(qMul(q, [v[0], v[1], v[2], 0]), qInv(q)).slice(0, 3);
      const qEuler = (e) => {
        const ax = (i, deg) => {
          const q = [0, 0, 0, Math.cos(deg * Math.PI / 360)];
          q[i] = Math.sin(deg * Math.PI / 360);
          return q;
        };
        return qMul(qMul(ax(1, e[1]), ax(0, e[0])), ax(2, e[2]));
      };
      const qToEuler = (q) => {
        const [x, y, z, w] = q, R = 180 / Math.PI;
        const sx = Math.max(-1, Math.min(1, 2 * (w * x - y * z)));
        if (Math.abs(sx) > 1 - 1e-9) return [Math.sign(sx) * 90, 2 * Math.atan2(y, w) * R, 0];
        return [Math.asin(sx) * R, Math.atan2(2 * (w * y + x * z), 1 - 2 * (x * x + y * y)) * R, Math.atan2(2 * (w * z + x * y), 1 - 2 * (x * x + z * z)) * R];
      };
      async function setLocal(go, pos, euler) {
        if (pos) {
          if (typeof go.SetLocalPosition === "function") await go.SetLocalPosition(new BS.Vector3(...pos));
          else go.transform.localPosition = new BS.Vector3(...pos);
        }
        if (euler) {
          if (typeof go.SetLocalEulerAngles === "function") await go.SetLocalEulerAngles(new BS.Vector3(...euler));
          else go.transform.localEulerAngles = new BS.Vector3(...euler);
        }
      }
      const rig = window.__firerMoveRig3 = { vr: null, drag: null, endedAt: 0, start: start2, end, v3, qRotate, qInv, qEuler, setLocal };
      const poses = {};
      let markers = [], gen = 0, updateHead = null;
      const headPose = () => poses.head || updateHead;
      scene2.On("pose-update", (e) => {
        const h = e && e.detail && e.detail.head;
        if (h && h.position && h.rotation) updateHead = { pos: v3(h.position), q: q4(h.rotation) };
      });
      function dropMarkers() {
        gen++;
        if (rig.drag) end();
        for (const go of markers) {
          try {
            go.Destroy();
          } catch (e) {
          }
        }
        markers = [];
        for (const k of Object.keys(poses)) delete poses[k];
      }
      async function follow(part, attach) {
        const mine = gen;
        let go = null;
        try {
          go = await new BS.GameObject(`MoveBar_${part}`).Async();
          if (gen !== mine) {
            go.Destroy();
            return;
          }
          markers.push(go);
          await attach(go);
          if (gen !== mine || typeof go.WatchTransform !== "function" || !PN) return;
          await go.WatchTransform([PN.position, PN.rotation], (t) => {
            if (gen === mine && t && t.position && t.rotation) poses[part] = { pos: v3(t.position), q: q4(t.rotation) };
          });
        } catch (e) {
          console.warn(`Move bar: could not follow the ${part}`, e);
        }
      }
      async function makeMarkers() {
        dropMarkers();
        const mine = gen;
        while (!scene2.localUser || scene2.localUser.uid === void 0) await wait2(500);
        await wait2(1e3);
        if (gen !== mine) return;
        const uid = scene2.localUser.uid;
        const LAP = BS.LegacyAttachmentPosition || {};
        const legacy = typeof scene2.LegacyAttachObject === "function";
        if (typeof BS.AttachedObject === "function") {
          await follow("head", async (go) => {
            const attached = await go.AddComponent(new BS.AttachedObject({ uid, avatarAttachmentPoint: BS.AvatarBoneName ? BS.AvatarBoneName.HEAD : 0 }));
            await attached.Attach(uid);
          });
        } else if (legacy && LAP.HEAD !== void 0) await follow("head", (go) => scene2.LegacyAttachObject(go, uid, LAP.HEAD));
        if (!rig.vr || !legacy) return;
        for (const [side, part] of [["left", LAP.LEFT_HAND !== void 0 ? LAP.LEFT_HAND : 2], ["right", LAP.RIGHT_HAND !== void 0 ? LAP.RIGHT_HAND : 3]]) {
          if (gen !== mine) return;
          await follow(side, (go) => scene2.LegacyAttachObject(go, uid, part));
        }
      }
      scene2.On("user-left", (e) => {
        if (e && e.detail && e.detail.isLocal) dropMarkers();
      });
      scene2.On("user-joined", (e) => {
        if (e && e.detail && e.detail.isLocal && !markers.length) setTimeout(() => {
          if (!markers.length) makeMarkers();
        }, 5e3);
      });
      let trigger = null;
      scene2.On("button-pressed", (e) => {
        const b = e && e.detail;
        if (!b || !BS.ButtonType || b.button !== BS.ButtonType.TRIGGER) return;
        const HS = BS.HandSide || {};
        const side = b.side === "left" || HS.LEFT !== void 0 && b.side === HS.LEFT ? "left" : b.side === "right" || HS.RIGHT !== void 0 && b.side === HS.RIGHT ? "right" : null;
        if (!side) return;
        trigger = { side, at: Date.now() };
        if (rig.drag && rig.drag.hand === side && Date.now() - rig.drag.at > 400) end();
      });
      function pickHand(grab, pressed, at) {
        if (pressed && at - pressed.at < 800) return poses[pressed.side] ? pressed.side : null;
        let best = null, bestDot = -2;
        for (const side of ["left", "right"]) {
          const h = poses[side];
          if (!h) continue;
          const f = qRotate(h.q, [0, 0, 1]), v = sub(grab, h.pos);
          const dot = (f[0] * v[0] + f[1] * v[1] + f[2] * v[2]) / (Math.hypot(...v) || 1);
          if (dot > bestDot) {
            bestDot = dot;
            best = side;
          }
        }
        return best;
      }
      let writes = Promise.resolve();
      const facing = (pos, head) => {
        const x = pos[0] - head[0], z = pos[2] - head[2];
        return qEuler([0, Math.hypot(x, z) > 0.05 ? Math.atan2(x, z) * 180 / Math.PI : 0, 0]);
      };
      function start2(bar, e) {
        if (rig.drag) return;
        const d = rig.drag = { bar, at: Date.now(), trigger, busy: true, from: bar.place.slice() };
        bar.showGrip();
        writes = writes.then(() => begin(d, e)).catch((err) => {
          console.warn("Move bar: could not pick the panel up", err);
          if (rig.drag === d) end();
        }).then(() => {
          d.busy = false;
        });
      }
      function begin(d, e) {
        if (rig.drag !== d) return;
        const { bar } = d, head = headPose();
        if (!head) {
          end();
          return;
        }
        const centre = bar.toWorld(bar.place);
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
          d.dir = len > 1e-6 ? qRotate(qInv(head.q), v.map((c) => c / len)) : [0, 0, 1];
          makeScreen().catch((err) => console.warn("Move bar: could not make the drag screen", err));
        }
        d.centre = centre;
        d.timer = setInterval(() => tick(d), 33);
      }
      function tick(d) {
        const head = headPose();
        if (rig.drag !== d || d.busy || !head) return;
        let target, plane = null;
        if (d.hand) {
          const h = poses[d.hand];
          if (!h) return;
          target = add(h.pos, qRotate(h.q, d.local));
        } else {
          target = add(head.pos, qRotate(head.q, d.dir).map((c) => c * d.dist));
          if (screen) plane = { pos: add(head.pos, qRotate(head.q, [0, 0, SCREEN.depth])), q: head.q, head };
        }
        let centre = d.centre;
        const across = Math.hypot(target[0] - head.pos[0], target[2] - head.pos[2]);
        const off = d.bar.offset(facing(d.centre, head.pos), d.grabOff);
        if (across <= Math.hypot(off[0], off[2]) + 0.1) centre = [d.centre[0], target[1] - off[1], d.centre[2]];
        else for (let i = 0; i < 6; i++) centre = sub(target, d.bar.offset(facing(centre, head.pos), d.grabOff));
        const jobs = [];
        if (d.failed || Math.hypot(...sub(centre, d.centre)) >= 2e-3) {
          const local = d.bar.toLocal(centre);
          jobs.push(setLocal(d.bar.mover, local).then(() => {
            d.failed = false;
            d.centre = centre;
            if (!d.cancelled) d.bar.place.splice(0, 3, ...local);
          }, () => {
            d.failed = true;
          }));
        }
        if (plane) jobs.push(setLocal(screen, plane.pos, qToEuler(plane.q)).then(() => {
          d.plane = plane;
        }, () => {
          d.plane = null;
        }));
        if (!jobs.length) return;
        d.busy = true;
        writes = Promise.all(jobs).then(() => {
          d.busy = false;
        });
      }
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
        writes = writes.then(async () => {
          const gone = screen;
          if (!gone || rig.drag && !rig.drag.hand) return;
          try {
            await setLocal(gone, [0, -1e3, 0]);
          } catch (e) {
            screen = null;
            try {
              gone.Destroy();
            } catch (err) {
            }
          }
        });
      }
      const SCREEN = { px: 512, width: 3, depth: 0.3 };
      let screen = null, making = false;
      async function makeScreen() {
        if (screen || making) return;
        making = true;
        let go = null;
        try {
          const k = SCREEN.width / (SCREEN.px / 100);
          go = await new BS.GameObject({ name: "MoveBar_Screen", localPosition: new BS.Vector3(0, -1e3, 0), localScale: new BS.Vector3(k, k, k) }).Async();
          const UI = BS.BanterUI || BS.UI;
          const ui = await go.AddComponent(new UI(new BS.Vector2(SCREEN.px, SCREEN.px), false));
          if (typeof ui.SetBackgroundColor === "function") ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
          const el = ui.CreateVisualElement();
          await el.Async();
          el.SetStyles({ width: "100%", height: "100%", backgroundColor: "rgba(0, 0, 0, 0.01)" });
          const m = SCREEN.width / SCREEN.px;
          el.OnMouseMove((e) => {
            const d = rig.drag, p = d && d.plane;
            const x = e ? Number(e.clientX) : NaN, y = e ? Number(e.clientY) : NaN;
            if (!p || d.hand || !Number.isFinite(x) || !Number.isFinite(y)) return;
            const at = add(p.pos, qRotate(p.q, [(x - SCREEN.px / 2) * m, -(y - SCREEN.px / 2) * m, 0]));
            const v = sub(at, p.head.pos), len = Math.hypot(...v);
            if (len > 1e-6) d.dir = qRotate(qInv(p.head.q), v.map((c) => c / len));
          });
          el.OnMouseDown((e) => {
            if (e && e.button) return;
            if (rig.drag && !rig.drag.hand && Date.now() - rig.drag.at > 300) end();
          });
          if (typeof el.OnWheel === "function") el.OnWheel((e) => {
            const d = rig.drag, dy = e ? Number(e.deltaY) : 0;
            if (d && !d.hand && dy) d.dist = Math.max(0.4, Math.min(15, d.dist * Math.pow(1.1, -Math.sign(dy))));
          });
          screen = go;
        } catch (err) {
          if (go) {
            try {
              go.Destroy();
            } catch (e) {
            }
          }
          throw err;
        } finally {
          making = false;
        }
      }
      (async () => {
        if (/Quest|OculusBrowser|Pico/i.test(navigator.userAgent || "")) rig.vr = true;
        else if (typeof scene2.IsVR !== "function") rig.vr = true;
        else rig.vr = await Promise.race([scene2.IsVR(), wait2(3e3)]).catch(() => true) !== false;
        makeMarkers().catch((e) => console.warn("Move bar: could not follow the player", e));
        if (!rig.vr) await makeScreen();
      })().catch((e) => console.warn("Move bar: could not set up", e));
      return rig;
    }
    async function addMoveBar({ title, mover, place, scale, panelHeight }) {
      const rig = moveRig();
      const boardPos = rig.v3(config.boardPosition), boardQ = rig.qEuler(rig.v3(config.boardRotation));
      const boardScale = rig.v3(config.boardScale).map((n) => n || 1);
      const drop = (panelHeight + MOVE_BAR.height) / 200 + MOVE_BAR.gap / 100;
      let obj = null, rootEl = null, grip = null;
      try {
        obj = await new BS.GameObject({
          name: title + "_MoveBar",
          parent: mover,
          localPosition: new BS.Vector3(0, -drop, 0),
          localEulerAngles: new BS.Vector3(0, 0, 0),
          localScale: new BS.Vector3(1, 1, 1)
        }).Async();
        const ui = await obj.AddComponent(new BS.BanterUI(new BS.Vector2(MOVE_BAR.width, MOVE_BAR.height), false));
        if (typeof ui.SetBackgroundColor === "function") ui.SetBackgroundColor(new BS.Vector4(0, 0, 0, 0));
        rootEl = ui.CreateVisualElement();
        await rootEl.Async();
        const clear = { backgroundColor: "rgba(0, 0, 0, 0)" };
        rootEl.SetStyles(__spreadProps(__spreadValues({}, clear), { display: "flex", flexDirection: "row", alignItems: "center", justifyContent: "center", width: "100%", height: "100%" }));
        if (rootEl.parent && rootEl.parent.SetStyles) rootEl.parent.SetStyles(clear);
        grip = ui.CreateVisualElement(rootEl);
        await grip.Async();
        grip.SetStyles({ width: "230px", height: "14px", borderRadius: "7px", backgroundColor: MOVE_BAR.idle });
      } catch (err) {
        for (const x of [grip, rootEl, obj]) {
          if (x) {
            try {
              x.Destroy();
            } catch (e) {
            }
          }
        }
        throw err;
      }
      let hover = false;
      const bar = {
        mover,
        place,
        // In the panel's own metres (its scale only): offset() then turns them and applies the board's scale,
        // in that order, as Unity shows the panel (it turns before the board's scale is applied).
        metresPerPx: Math.abs(scale[0]) / 100,
        dropM: drop * Math.abs(scale[1]),
        offset: (q, u) => rig.qRotate(boardQ, rig.qRotate(rig.qInv(boardQ), rig.qRotate(q, u)).map((v, i) => v * boardScale[i])),
        toWorld: (p) => rig.qRotate(boardQ, p.map((v, i) => v * boardScale[i])).map((v, i) => v + boardPos[i]),
        toLocal: (p) => rig.qRotate(rig.qInv(boardQ), p.map((v, i) => v - boardPos[i])).map((v, i) => v / boardScale[i]),
        // Green while the panel is held, lighter under the pointer, else grey.
        showGrip: () => {
          const held = rig.drag && rig.drag.bar === bar;
          try {
            grip.SetStyles({ backgroundColor: held ? MOVE_BAR.held : hover ? MOVE_BAR.hover : MOVE_BAR.idle });
          } catch (e) {
          }
        },
        // Before the panel is deleted. A panel still held then goes back to where it was picked up.
        remove: () => {
          if (rig.drag && rig.drag.bar === bar) rig.end(true);
          try {
            rootEl.Destroy();
          } catch (e) {
            console.warn(title + ": could not delete the move bar", e);
          }
        }
      };
      if (typeof rootEl.OnMouseDown === "function") {
        rootEl.OnMouseDown((e) => {
          if (e && e.button) return;
          if (Date.now() - rig.endedAt < 400) return;
          if (rig.drag) rig.end();
          else rig.start(bar, e);
        });
        rootEl.OnMouseEnter(() => {
          hover = true;
          bar.showGrip();
        });
        rootEl.OnMouseLeave(() => {
          hover = false;
          bar.showGrip();
        });
      }
      return bar;
    }
    window.FireRatSnippets = {
      wait,
      ready,
      read,
      flag,
      number,
      three,
      placed,
      snippets,
      Part,
      shared,
      isAdmin,
      Panel,
      C,
      CARD,
      on(name, f) {
        (listeners[name] = listeners[name] || []).push(f);
      },
      hello(id, ok) {
        const part = parts.get(id);
        if (part) part.hello(ok !== false);
      },
      event(name, value) {
        for (const f of listeners[name] || []) f(value);
      }
    };
  })();

  // src/screen-3d/index.ts
  var VERSION = 4;
  var FILE = `https://github.com/FireRat666/Fire-V-Player/releases/download/3DScreenAsset01/3d-screen.bee?v=${VERSION}`;
  var GUIDE = "https://firer.at/pages/FireVPlayer/";
  var DISTANCE = 5;
  var BOTTOM = 0.6;
  var EYES = 1.5;
  var PANEL_AT = [-1.5, 1.15, 1];
  var ON = 0;
  var SHAPE = 1;
  var PICTURE = 2;
  var STEREO = 3;
  var SWAP = 4;
  var ONE_EYE = 5;
  var TRIM = 6;
  var SIZE = 7;
  var TURN = 8;
  var LOW = [0, 0, 0, 0, 0, 0, 0, 50, -180];
  var HIGH = [1, 4, 3, 2, 1, 1, 1, 200, 180];
  var SHAPES = ["Flat", "Curved", "Half dome", "Dome", "360"];
  var FLAT = 0;
  var HALF_DOME = 2;
  var DOME = 3;
  var ROUND = 4;
  var PICTURES = ["Big screen", "Fisheye", "180", "360"];
  var BIG = 0;
  var FISHEYE = 1;
  var STEREOS = ["2D", "Side by side", "Over-under"];
  var PICTURE_FOR = [0, 0, 0, 1, 3];
  function start(kit, el) {
    const { C } = kit;
    const position = kit.three(el, "screen-3d-position", [0, 0, 0]), rotation = kit.three(el, "screen-3d-rotation", [0, 180, 0]);
    const word = (name) => kit.read(el, name).toLowerCase().replace(/[\s_]+/g, "-");
    const pick = (name, words, other) => {
      const i = words.indexOf(word(name));
      return i < 0 ? other : i;
    };
    const shape = pick("screen-3d-shape", ["flat", "curved", "half-dome", "dome", "360"], FLAT);
    const first = [
      1,
      shape,
      pick("screen-3d-picture", ["big-screen", "fisheye", "180", "360"], PICTURE_FOR[shape]),
      pick("screen-3d-video", ["off", "side-by-side", "over-under"], 0),
      kit.flag(el, "screen-3d-swap-eyes", false) ? 1 : 0,
      0,
      kit.flag(el, "screen-3d-trim-bars", false) ? 1 : 0,
      Math.round(kit.number(el, "screen-3d-width", 6, 3, 12) / 6 * 100),
      0
    ];
    const spot = (local) => kit.placed(local, position, rotation, [1, 1, 1]);
    let space = first.slice(), mine = first.slice(), following = true, admin = false, everyone = false, open = true, problem = "";
    const all = () => everyone && admin;
    const now = () => all() || following ? space : mine;
    const screen = new kit.Part({
      key: "3d-screen",
      url: FILE,
      position: spot([0, 0, 0]),
      rotation,
      onReady: send
    });
    function send() {
      const s = now(), round = s[SHAPE] >= HALF_DOME;
      const up = !round ? 0 : s[PICTURE] === BIG ? s[SHAPE] === ROUND ? 10 : 30 : s[PICTURE] === FISHEYE ? s[SHAPE] === DOME ? 90 : s[SHAPE] === HALF_DOME ? 45 : 0 : 0;
      screen.send([
        s[ON],
        s[SHAPE],
        round ? 100 : s[SIZE],
        Math.round((round ? EYES : BOTTOM) * 100),
        round ? 0 : DISTANCE * 100,
        round ? s[PICTURE] + 1 : 0,
        s[STEREO],
        s[SWAP],
        s[ONE_EYE],
        s[TRIM],
        round ? s[TURN] : 0,
        up,
        round ? 2 : 0
      ].join(","));
    }
    const saved = kit.shared("fire-v-player-3d-screen", (value) => {
      const n = value ? value.split(",").map(Number) : [];
      space = n.length === first.length && n.every(Number.isInteger) ? n.map((v, i) => Math.min(HIGH[i], Math.max(LOW[i], v))) : first.slice();
      if (following || all()) send();
      render();
    });
    function change(edit) {
      problem = "";
      if (all()) {
        space = space.slice();
        edit(space);
        saved.save(space.join(",")).catch((e) => {
          problem = "Couldn't save that for everyone";
          console.warn("3D Screen: could not save for everyone", e);
          render();
        });
      } else {
        mine = now().slice();
        following = false;
        edit(mine);
      }
      send();
      render();
    }
    const toggle = (i) => () => change((s) => {
      s[i] = s[i] ? 0 : 1;
    });
    const u = {};
    let panel = null;
    function render() {
      if (!panel || !panel.up) return;
      const p = panel, both = all(), s = now(), lit = both ? C.orange : C.blue;
      const on = s[ON] === 1, round = s[SHAPE] >= HALF_DOME, threeD = s[STEREO] > 0;
      p.visible(u.card, open);
      p.visible(u.small, !open);
      u.scope(admin, both);
      p.write(u.on, on ? "Screen: On" : "Screen: Off");
      p.lit(u.on, on, C.green);
      p.visible(u.body, on);
      u.shapes.forEach((b, i) => p.lit(b, s[SHAPE] === i, lit));
      p.visible(u.pictureRow, round);
      u.pictures.forEach((b, i) => p.lit(b, s[PICTURE] === i, lit));
      u.stereos.forEach((b, i) => p.lit(b, s[STEREO] === i, lit));
      p.visible(u.fixRow, threeD || round && s[PICTURE] !== BIG);
      p.visible(u.swap, threeD);
      p.visible(u.oneEye, threeD);
      p.lit(u.swap, s[SWAP], lit);
      p.lit(u.oneEye, s[ONE_EYE], lit);
      p.lit(u.trim, s[TRIM], lit);
      p.visible(u.sizeRow, !round);
      p.visible(u.turnRow, round);
      p.visible(u.follow, !both && !following);
      p.write(u.note, problem || (both ? "For everyone who hasn't chosen their own" : !on ? "The screen is off" : threeD ? "In VR each eye sees its own picture. Without a headset you see one of them." : "Seeing two pictures? It's a 3D video: pick side by side or over-under."));
    }
    async function fill(p) {
      const root = await p.div(void 0, { width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "flex-end" });
      const card = u.card = await p.div(root, Object.assign({}, kit.CARD, { paddingBottom: "20px" }));
      const head = await p.row(card, "66px", "0px", { alignItems: "center" });
      await p.label(head, "36px", C.text, "0px", "3D Screen", { marginRight: "20px" });
      u.on = await p.button(head, "", toggle(ON), { width: "210px", height: "60px" });
      await p.button(head, "Hide panel", () => {
        open = false;
        render();
      }, { width: "170px", height: "60px" });
      await p.div(head, { flexGrow: "1" });
      u.scope = await p.scope(head, (on) => {
        everyone = on;
        problem = "";
        send();
        render();
      });
      const body = u.body = await p.div(card, { flexDirection: "column", width: "100%" });
      const named = async (name, names, click) => {
        const row = await p.row(body, "74px", "10px", { alignItems: "center" });
        await p.label(row, "26px", C.dim, "0px", name, { width: "125px" });
        const box = await p.div(row, { flexDirection: "row", flexGrow: "1", height: "74px" });
        return [row, await p.buttons(box, names, click)];
      };
      [, u.shapes] = await named("Screen", SHAPES, (i) => change((s) => {
        s[SHAPE] = i;
        s[PICTURE] = PICTURE_FOR[i];
        s[TURN] = 0;
      }));
      [u.pictureRow, u.pictures] = await named("Show as", PICTURES, (i) => change((s) => {
        s[PICTURE] = i;
      }));
      [, u.stereos] = await named("Video", STEREOS, (i) => change((s) => {
        s[STEREO] = i;
      }));
      [u.fixRow, [u.swap, u.oneEye, u.trim]] = await named("Fixes", ["Swap eyes", "View without 3D", "Trim black bars"], (i) => toggle([SWAP, ONE_EYE, TRIM][i])());
      [u.sizeRow] = await named("Size", ["Smaller", "Bigger"], (i) => change((s) => {
        s[SIZE] = Math.min(HIGH[SIZE], Math.max(LOW[SIZE], s[SIZE] + (i ? 10 : -10)));
      }));
      [u.turnRow] = await named("Turn", ["Left", "Right"], (i) => change((s) => {
        const t = s[TURN] + (i ? 30 : -30);
        s[TURN] = t > 180 ? t - 360 : t <= -180 ? t + 360 : t;
      }));
      const foot = await p.row(card, "60px", "14px", { alignItems: "center" });
      u.note = await p.label(foot, "23px", C.dim, "0px", "", { flexGrow: "1", width: "0px" });
      u.follow = await p.button(foot, "Use everyone's settings", () => {
        following = true;
        problem = "";
        send();
        render();
      }, { width: "340px", height: "60px", display: "none" });
      const small = u.small = await p.row(root, "80px", "0px", { justifyContent: "center", display: "none" });
      await p.button(small, "3D Screen", () => {
        open = true;
        render();
      }, { width: "260px", fontSize: "32px" });
      return { card, header: head };
    }
    if (kit.flag(el, "screen-3d-panel", true)) panel = new kit.Panel({
      name: "Fire-V-Player 3D Screen Panel",
      title: "3D Screen",
      width: 1e3,
      height: 640,
      size: 0.1 * kit.number(el, "screen-3d-panel-scale", 1, 0.2, 10),
      place: kit.three(el, "screen-3d-panel-position", null) || spot(PANEL_AT),
      guide: GUIDE,
      blurb: "Drag the grey bar to move it. Free for your own world.",
      fill,
      show: render
    });
    setInterval(() => {
      const is = kit.isAdmin();
      if (is !== admin) {
        admin = is;
        if (!is) everyone = false;
        send();
        render();
      }
    }, 1e3);
  }
  var win = window;
  var FVP = win.FireVPlayer = win.FireVPlayer || {};
  if (!FVP.startScreen3d) {
    let started = false;
    FVP.startScreen3d = (el) => {
      if (started) return;
      started = true;
      const kit = win.FireRatSnippets;
      kit.ready.then(() => start(kit, el)).catch((e) => console.warn("[3D Screen] could not start:", e));
    };
  }
})();
