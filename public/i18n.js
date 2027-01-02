// Generated from src/i18n/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['i18n'] = '__FVP_BUILD__';

var FVP_STRINGS = typeof FVP_STRINGS === 'undefined' ? {} : FVP_STRINGS;
var { FVP_LANGUAGES, FvpI18n } = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // src/i18n/index.ts
  var index_exports = {};
  __export(index_exports, {
    FVP_LANGUAGES: () => FVP_LANGUAGES,
    FvpI18n: () => FvpI18n
  });

  // src/i18n/languages.ts
  var FVP_LANGUAGES = [
    ["en", "English"],
    // Japanese and Chinese need a font with their letters: the app's UI now falls back to one.
    ["ja", "日本語"],
    ["zh", "简体中文"],
    ["fr", "Français"],
    ["de", "Deutsch"],
    ["es", "Español"],
    ["pt", "Português"]
  ];

  // src/i18n/index.ts
  var FvpI18n = class {
    // loadScript(name) loads public/<name>.js and resolves when it has run (Core.setupScript).
    constructor(loadScript) {
      this.loadScript = loadScript;
      this.lang = "en";
      this.dict = {};
      this.loaded = /* @__PURE__ */ new Map();
      this.request = 0;
    }
    // The language saved on this device, or the browser's when it is one of ours.
    static savedLanguage() {
      try {
        const saved = localStorage.getItem("fvpLanguage");
        if (saved && FVP_LANGUAGES.some((l) => l[0] === saved)) return saved;
      } catch (e) {
      }
      const nav = String(typeof navigator !== "undefined" && navigator.language || "en").slice(0, 2).toLowerCase();
      return FVP_LANGUAGES.some((l) => l[0] === nav) ? nav : "en";
    }
    // Loads a language's strings and makes it the current one, and returns its code. Each call is a
    // new request: if another one starts before this one's strings arrive, this one only keeps them
    // for later and returns null. If they can't be loaded it throws, and the current language stays.
    async use(code) {
      if (!FVP_LANGUAGES.some((l) => l[0] === code)) code = "en";
      const request = ++this.request;
      let dict = code === "en" ? {} : this.loaded.get(code);
      if (!dict) {
        if (!FVP_STRINGS[code]) {
          try {
            await this.loadScript(`i18n/${code}`);
          } catch (e) {
            console.warn(`[i18n] Could not load ${code}:`, e);
          }
        }
        dict = FVP_STRINGS[code];
        if (!dict || typeof dict !== "object") throw new Error(`No strings for ${code}`);
        this.loaded.set(code, dict);
      }
      if (request !== this.request) return null;
      this.lang = code;
      this.dict = dict;
      try {
        localStorage.setItem("fvpLanguage", code);
      } catch (e) {
      }
      return code;
    }
    // Makes any request still loading stale, so it can't change the language when it arrives.
    cancel() {
      this.request++;
    }
    // The translation of an English string, with {words} filled in from vars.
    tr(text, vars) {
      let out = this.dict[text];
      if (typeof out !== "string" || !out) out = text;
      if (vars) out = out.replace(/\{(\w+)\}/g, (m, k) => vars[k] != null ? String(vars[k]) : m);
      return out;
    }
    // An exact match only, or null: for text that may or may not be one of ours (setText).
    lookup(text) {
      const out = this.dict[text];
      return typeof out === "string" && out ? out : null;
    }
  };
  return __toCommonJS(index_exports);
})();
