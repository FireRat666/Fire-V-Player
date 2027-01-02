// Translations manager for the in-world playlist panel (public/i18n.js).
//
// The panel is written in English, and its English text is the key: public/i18n/<code>.js sets
// FVP_STRINGS[code], which maps each English string to its translation. They are scripts, not
// JSON, as the world's page loads them with a script tag (the server sends no CORS headers for a
// fetch). They are made with machine translation (scripts/translate-i18n.js, through LibreTranslate)
// and can be corrected by hand. A string with no translation shows in English.
//
// Words in braces ({name}, {count}) are filled in after translating: tr('Added by {name}', { name }).

import type { FvpI18nInstance } from '../shared';
import { FVP_LANGUAGES } from './languages';

export { FVP_LANGUAGES };

export type FvpStringsMap = Record<string, Record<string, string> | undefined>;

declare global {
  var FVP_STRINGS: FvpStringsMap;
}

export class FvpI18n implements FvpI18nInstance {
  loadScript: (name: string) => Promise<unknown>;
  lang: string;
  dict: Record<string, string>;
  loaded: Map<string, Record<string, string>>;
  request: number;

  // loadScript(name) loads public/<name>.js and resolves when it has run (Core.setupScript).
  constructor(loadScript: (name: string) => Promise<unknown>) {
    this.loadScript = loadScript;
    this.lang = 'en';
    this.dict = {};
    this.loaded = new Map(); // code -> dictionary, so switching back is instant
    this.request = 0;        // counts use() calls: only the latest may change the language
  }

  // The language saved on this device, or the browser's when it is one of ours.
  static savedLanguage(): string {
    try {
      const saved = localStorage.getItem('fvpLanguage');
      if (saved && FVP_LANGUAGES.some(l => l[0] === saved)) return saved;
    } catch (e) {}
    const nav = String((typeof navigator !== 'undefined' && navigator.language) || 'en').slice(0, 2).toLowerCase();
    return FVP_LANGUAGES.some(l => l[0] === nav) ? nav : 'en';
  }

  // Loads a language's strings and makes it the current one, and returns its code. Each call is a
  // new request: if another one starts before this one's strings arrive, this one only keeps them
  // for later and returns null. If they can't be loaded it throws, and the current language stays.
  async use(code: string): Promise<string | null> {
    if (!FVP_LANGUAGES.some(l => l[0] === code)) code = 'en';
    const request = ++this.request;
    let dict = code === 'en' ? {} : this.loaded.get(code);
    if (!dict) {
      if (!FVP_STRINGS[code]) {
        try { await this.loadScript(`i18n/${code}`); } catch (e) { console.warn(`[i18n] Could not load ${code}:`, e); }
      }
      dict = FVP_STRINGS[code];
      if (!dict || typeof dict !== 'object') throw new Error(`No strings for ${code}`);
      this.loaded.set(code, dict);
    }
    if (request !== this.request) return null;
    this.lang = code;
    this.dict = dict;
    try { localStorage.setItem('fvpLanguage', code); } catch (e) {}
    return code;
  }

  // Makes any request still loading stale, so it can't change the language when it arrives.
  cancel(): void {
    this.request++;
  }

  // The translation of an English string, with {words} filled in from vars.
  tr(text: string, vars?: Record<string, string | number | undefined>): string {
    let out = this.dict[text];
    if (typeof out !== 'string' || !out) out = text;
    if (vars) out = out.replace(/\{(\w+)\}/g, (m, k: string) => (vars[k] != null ? String(vars[k]) : m));
    return out;
  }

  // An exact match only, or null: for text that may or may not be one of ours (setText).
  lookup(text: string): string | null {
    const out = this.dict[text];
    return typeof out === 'string' && out ? out : null;
  }
}
