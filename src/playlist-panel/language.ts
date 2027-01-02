// Panel translation lookup and live language switching (via public/i18n.js).

import { fillLookChoices, setDropdownValue } from './kit';
import { withTimeout } from './math';
import type { PanelState } from './types';

// The translation of an English string, {words} filled in (see i18n.js).
export function translate(panel: PanelState, text: string, vars?: Record<string, string | number | undefined>): string {
  if (panel.i18n) return panel.i18n.tr(text, vars);
  return vars ? String(text).replace(/\{(\w+)\}/g, (m, k) => (vars[k] != null ? String(vars[k]) : m)) : text;
}

// Text for setText: one of the panel's strings in the current language, a symbol in front kept
// ("+ Add" is "+" and "Add"). Anything else (a title, a name) stays as it is.
export function trText(panel: PanelState, text: string): string {
  if (!panel.i18n || panel.i18n.lang === 'en' || !text) return text;
  const whole = panel.i18n.lookup(text);
  if (whole) return whole;
  const m = /^([^\p{L}\p{N}]+?\s)([\s\S]+)$/u.exec(text);
  const rest = m && panel.i18n.lookup(m[2]);
  if (rest) return m[1] + rest;
  // Sentences put together (controlText's), each one of the panel's strings.
  const parts = text.split(/(?<=[.!?])\s+/);
  // A string can be more than one sentence, so the longest run that is one is taken each time.
  const done: string[] = [];
  for (let i = 0; parts.length > 1 && i < parts.length;) {
    let j = parts.length;
    while (j > i && !panel.i18n.lookup(parts.slice(i, j).join(' '))) j--;
    if (j === i) return text;
    const hit = panel.i18n.lookup(parts.slice(i, j).join(' '));
    if (hit) done.push(hit);
    i = j;
  }
  return done.length ? done.join(' ') : text;
}

// Switches the panel's language: loads its strings, then sets every text again.
export async function setLanguage(panel: PanelState, code: string): Promise<void> {
  if (!panel.i18n) return;
  let applied: string | null;
  const request = panel.i18n.request + 1; // the one use() is about to start
  try {
    applied = await withTimeout(panel.i18n.use(code), 8000, 'Loading the panel language');
  } catch (e) {
    if (panel.i18n.request !== request) return; // a later choice is loading
    // The language it had stays, and the dropdown shows it again; picking it once more retries.
    panel.i18n.cancel();
    console.warn(`[PlaylistPanel] Could not load the language ${code}:`, e);
    if (panel.languageDropdown) {
      const c = panel.cache.get(panel.languageDropdown);
      if (c) delete c.value;
      setDropdownValue(panel, panel.languageDropdown, panel.i18n.lang);
    }
    return;
  }
  if (!applied) return; // a later choice replaced this one
  for (const el of panel.textEls) {
    if (el.fvpRawText != null) {
      const raw = el.fvpRawText;
      el.fvpRawText = null;
      panel.setText(el, raw, el.fvpLiteral);
    }
  }
  if (panel.kitTabs) panel.kitTabsChoices = null;
  for (const f of panel.kitFields || []) {
    try {
      f.placeholder = panel.tr(f.fvpPlaceholder || '');
    } catch (e) {}
  }
  fillLookChoices(panel);
  panel.render();
}
