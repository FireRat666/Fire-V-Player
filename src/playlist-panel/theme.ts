// Panel theme (dark / light) and accent colour mapping and application.

import { ACCENTS, THEMES, THEME_COLOURS } from './constants';
import type { ThemeToken } from './constants';
import type { BSStyleMap, BSStyleValue, PanelElement } from './external';
import { kitVariant } from './kit';
import { saveSetting } from './storage';
import type { AccentName, PanelState, ThemeName } from './types';

// A theme colour by name: the theme's, or the accent's.
export function themeColour(panel: PanelState, token: ThemeToken): string {
  const a = ACCENTS[panel.accent] || ACCENTS.teal;
  if (token === 'accent') return a.colour;
  if (token === 'accentText') return panel.theme === 'light' ? a.colour : a.bright;
  if (token === 'rowCurrent') return a.colour.replace(/^rgb\((.*)\)$/, 'rgba($1, 0.38)');
  return (THEMES[panel.theme] || THEMES.dark)[token];
}

// A style value for a plain element: one of THEME_COLOURS becomes the theme's. It is kept, so a
// new theme can be applied.
export function themed(panel: PanelState, el: PanelElement, key: string, value: BSStyleValue): BSStyleValue {
  const map = THEME_COLOURS[key];
  if (!map || typeof value !== 'string') return value;
  if (!el.fvpRaw) el.fvpRaw = {};
  el.fvpRaw[key] = value;
  panel.themedEls.add(el);
  const token = map[value.toLowerCase()];
  // On a kit surface (always dark): the accent still follows the choice, the rest stays as it is.
  if (el.fvpNoTheme) {
    return token === 'accentText'
      ? (ACCENTS[panel.accent] || ACCENTS.teal).bright
      : token === 'accent'
        ? themeColour(panel, 'accent')
        : value;
  }
  return token ? themeColour(panel, token) : value;
}

// Styles for a new plain element. One inside a plain button or on a kit surface keeps its colours.
export function applyStyles(panel: PanelState, el: PanelElement, styles?: BSStyleMap, parent?: PanelElement): void {
  if (parent && (parent.fvpButton || parent.fvpNoTheme)) el.fvpNoTheme = true;
  const out: BSStyleMap = {};
  for (const [k, v] of Object.entries(styles || {})) out[k] = themed(panel, el, k, v);
  el.SetStyles(out);
}

// Puts the current theme and accent on everything already made.
export function applyTheme(panel: PanelState): void {
  for (const el of panel.themedEls) {
    for (const [k, v] of Object.entries(el.fvpRaw || {})) panel.setStyle(el, k, v);
  }
  for (const el of panel.kitButtons) kitVariant(panel, el, el.fvpVariant || 'outline');
  applyTabsLook(panel);
  if (panel.themeRoot) {
    for (const a of Object.values(ACCENTS)) {
      if (a.kit && panel.themeRoot.RemoveClass) panel.themeRoot.RemoveClass(a.kit);
    }
    const kitClass = (ACCENTS[panel.accent] || ACCENTS.teal).kit;
    if (kitClass && panel.themeRoot.AddClass) panel.themeRoot.AddClass(kitClass);
  }
  panel.render();
}

// The kit's tabs draw light text: on the light theme they sit on a dark strip.
export function applyTabsLook(panel: PanelState): void {
  if (!panel.kitTabs) return;
  const light = panel.theme === 'light';
  panel.kitTabs.SetStyles({
    backgroundColor: light ? 'rgb(42, 42, 48)' : 'rgba(0, 0, 0, 0)',
    borderRadius: light ? '12px' : '0px',
    paddingLeft: light ? '6px' : '0px',
    paddingRight: light ? '6px' : '0px'
  });
}

export function setTheme(panel: PanelState, theme: string): void {
  if (!(theme in THEMES) || theme === panel.theme) return;
  panel.theme = theme as ThemeName;
  saveSetting('fvpPanelTheme', theme);
  applyTheme(panel);
}

export function setAccent(panel: PanelState, accent: string): void {
  if (!(accent in ACCENTS) || accent === panel.accent) return;
  panel.accent = accent as AccentName;
  saveSetting('fvpPanelAccent', accent);
  applyTheme(panel);
  // The hand controls' volume bar is lit in the accent too.
  if (typeof panel.core.updateHandVolume === 'function') panel.core.updateHandVolume();
}
