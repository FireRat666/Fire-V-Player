// Altspace UI Kit control wrappers: buttons, icons, dropdowns, toggles, sliders, chips, surfaces and scroll views.

import {
  ACCENTS,
  KIT_BUTTON_COLOURS,
  KIT_LAYOUT_KEYS,
  KIT_SYMBOLS,
  KIT_VARIANTS,
  LIGHT_ROW_TINTS,
  SEARCH_SOURCES,
  THEME_COLOURS,
  THUMB_VISIT
} from './constants';
import type {
  BSStyleMap,
  BSStyleValue,
  BSUIElementBase,
  BSUIKitDropdown,
  BSUIKitIcon,
  BSUIKitScrollView,
  BSUIKitSlider,
  BSUIKitSurface,
  BSUIKitToggle,
  DropdownChoice,
  PanelElement,
  TextPropProxy
} from './external';
import { changed, div, label } from './elements';
import { trText } from './language';
import { searchSources } from './storage';
import { themeColour } from './theme';
import type { PanelState } from './types';

export type KitButtonStyles = {
  plain?: boolean;
  round?: boolean;
  kitSize?: string;
  kitIconSize?: string;
  kitVariant?: string;
  [key: string]: BSStyleValue | boolean;
};

// Our own kit icons, from the assets host like the other pictures (a copy of
// public/assets/kit-icons is there). The address changes each visit, as applyIconText's does.
export function kitIconUrl(panel: PanelState, name: string): string {
  return `${panel.core.assetUrl(`kit-icons/${name}.png`)}?fvp=${THUMB_VISIT}`;
}

// A kit button's look (see KIT_VARIANTS). With an accent of our own, a primary button is given
// its colour; one that had it gets the kit's colour for its look back.
export function kitVariant(panel: PanelState, el: PanelElement, variant: string): void {
  el.fvpVariant = variant;
  // The kit's ghost and outline buttons are white on nothing, which can't be seen on the light
  // theme's pale panel (and a script can't reach their icon's colour), so there they are the
  // dark secondary pills the other buttons are.
  // Not on a kit row or card, which stay dark.
  if (panel.theme === 'light' && !el.fvpOnDark && (variant === 'ghost' || variant === 'outline')) variant = 'secondary';
  if (changed(panel, el, 'variant', variant)) el.variant = variant;
  const a = ACCENTS[panel.accent] || ACCENTS.teal;
  let bg: string | null = null;
  if (variant === 'primary' && a.own) bg = a.colour;
  else if (el.fvpOwnBg) bg = variant === 'primary' ? a.colour : (KIT_BUTTON_COLOURS[variant] || KIT_BUTTON_COLOURS.secondary);
  if (bg && bg !== el.fvpOwnBg) {
    el.fvpOwnBg = bg;
    el.SetStyles({ backgroundColor: bg });
  }
}

// A kit button's text: a symbol at its start (KIT_SYMBOLS), or '@name', becomes its icon; one
// at its end ("30s ▶▶") becomes an icon after the label.
export function kitText(panel: PanelState, el: PanelElement, rawText: string | number | null | undefined): void {
  const text = rawText == null ? '' : String(rawText);
  el.fvpRawText = text;
  panel.textEls.add(el);
  let icon = '';
  let rest = text;
  let trailing = false;
  const named = /^@([a-z:-]+)(?:\s([\s\S]*))?$/.exec(text);
  if (named) {
    icon = named[1];
    rest = named[2] || '';
  } else {
    for (const [sym, name] of KIT_SYMBOLS) {
      if (text.startsWith(sym) && (text.length === sym.length || text[sym.length] === ' ')) {
        icon = name;
        rest = text.slice(sym.length).trim();
        break;
      }
      if (text.length > sym.length + 1 && text.endsWith(` ${sym}`)) {
        icon = name;
        rest = text.slice(0, -sym.length).trim();
        trailing = true;
        break;
      }
    }
  }
  if (!el.fvpLiteral) rest = trText(panel, rest);
  if (!el.fvpRound && changed(panel, el, 'text', rest)) el.text = rest;
  const own = icon.startsWith('fvp:');
  // Our own icon element: for our pictures, or any icon on a button with a bigger icon size.
  const mine = own || !!(icon && el.fvpIconSize);
  const kitIcon = mine ? '' : icon;
  if (changed(panel, el, 'icon', kitIcon)) el.icon = kitIcon;
  if (!el.fvpRound && kitIcon && changed(panel, el, 'iconPosition', trailing ? 'trailing' : 'leading')) {
    el.iconPosition = trailing ? 'trailing' : 'leading';
  }
  if (mine && !el.fvpImg && panel.ui) {
    // Our own icons are a kit icon with a picture in the button's slot, which comes after the
    // label: the button's row is turned round to put one in front (see below). The pictures are
    // Material icons like the kit's, which are drawn at 20 px in a pill and half the size round;
    // ours have more space around them, so they are a step bigger.
    el.fvpImg = panel.ui.CreateKitIcon(el);
    el.fvpImg.size = el.fvpIconSize || 'md';
    el.fvpImg.SetStyles({ flexShrink: 0 });
  }
  if (el.fvpImg) {
    const url = own ? kitIconUrl(panel, icon.slice(4)) : '';
    if (changed(panel, el.fvpImg, 'image', url) && (url || el.fvpImg.fvpImgHad)) {
      el.fvpImg.image = url;
      el.fvpImg.fvpImgHad = !!url;
    }
    const glyph = mine && !own ? icon : '';
    if (changed(panel, el.fvpImg, 'icon', glyph)) el.fvpImg.icon = glyph;
    panel.display(el.fvpImg, mine);
    const before = !!(mine && rest && !trailing);
    // Straight to the button: kitStyle keeps only where a button sits.
    const dir = before ? 'row-reverse' : 'row';
    if (!el.fvpRound && changed(panel, el, 'flexDirection', dir)) el.SetStyles({ flexDirection: dir });
    panel.setStyle(el.fvpImg, 'marginLeft', mine && rest && trailing ? '6px' : '0px');
    panel.setStyle(el.fvpImg, 'marginRight', before ? '6px' : '0px');
  }
}

// A kit button: a pill (KitButton), or round with one icon (KitIconButton, `round`).
export function kitButton(
  panel: PanelState,
  parent: PanelElement | undefined,
  text: string,
  onClick: () => void,
  styles?: KitButtonStyles,
  round?: boolean
): PanelElement {
  const s = styles || {};
  const ui = panel.ui!;
  const el = round ? ui.CreateKitIconButton(parent) : ui.CreateKitButton(parent);
  el.fvpKit = true;
  el.fvpRound = !!round;
  // On a kit row or card (always dark), whatever the theme.
  el.fvpOnDark = !!(parent && (parent.fvpNoTheme || parent.fvpKitRow));
  // Large unless asked otherwise: in VR a button has to be easy to read and to hit.
  el.size = s.kitSize || 'lg';
  // A bigger icon than the kit's own for the button's size (its glyph is then drawn by our icon).
  el.fvpIconSize = s.kitIconSize || null;
  // The kit's buttons have no margin; the old ones had 4 px all round, which kept a row of them
  // apart (and the lines of a wrapping row).
  const layout: BSStyleMap = { flexShrink: 0, marginLeft: '4px', marginRight: '4px', marginTop: '3px', marginBottom: '3px' };
  for (const k of KIT_LAYOUT_KEYS) {
    if (k in s) {
      const val = s[k];
      if (typeof val !== 'boolean') layout[k] = val;
    }
  }
  el.SetStyles(layout);
  panel.kitButtons.add(el);
  // A button with no colour of its own is outlined: the kit's quiet look that still shows its
  // edge, so it reads as a button on any surface.
  kitVariant(panel, el, s.kitVariant || KIT_VARIANTS[String(s.backgroundColor || '').toLowerCase()] || 'outline');
  kitText(panel, el, text);
  bindClick(panel, el, onClick);
  return el;
}

// A style on a kit button: a colour picks its look; where it sits and its size are kept; the
// rest is the kit's.
export function kitStyle(panel: PanelState, el: PanelElement, key: string, value: BSStyleValue): void {
  if (key === 'backgroundColor') {
    kitVariant(panel, el, KIT_VARIANTS[String(value).toLowerCase()] || 'outline');
    return;
  }
  if (!KIT_LAYOUT_KEYS.includes(key)) return;
  if (changed(panel, el, key, value)) el.SetStyles({ [key]: value });
}

// The icons the buttons show for some symbols (KIT_SYMBOLS, or '@name'), side by side, for the
// Info view's legend. A symbol with no icon (CC, Go Live) stays as text.
export async function kitIcons(panel: PanelState, parent: PanelElement, text: string): Promise<void> {
  const ui = panel.ui!;
  for (const part of String(text).split(' ')) {
    let name: string | null = part.startsWith('@') ? part.slice(1) : null;
    if (!name) {
      const hit = KIT_SYMBOLS.find(([sym]) => sym === part);
      name = hit ? hit[1] : null;
    }
    if (!name) {
      await label(panel, parent, part, { fontSize: '22px', marginLeft: '3px', marginRight: '3px' });
      continue;
    }
    const ic = ui.CreateKitIcon(parent);
    ic.size = 'md';
    if (name.startsWith('fvp:')) ic.image = kitIconUrl(panel, name.slice(4));
    else ic.icon = name;
    ic.SetStyles({ marginLeft: '3px', marginRight: '3px', flexShrink: 0 });
  }
}

// A kit scroll view filling `parent`, with a column inside for the content.
export async function kitScrollColumn(
  panel: PanelState,
  parent: BSUIElementBase,
  styles?: BSStyleMap
): Promise<{ scroller: BSUIKitScrollView; col: PanelElement }> {
  const scroller = panel.ui!.CreateKitScrollView(parent);
  scroller.SetStyles(Object.assign({ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minHeight: '0px' }, styles || {}));
  const col = await div(panel, scroller as PanelElement, { display: 'flex', flexDirection: 'column', flexShrink: 0, paddingRight: '8px' });
  return { scroller, col };
}

// A kit dropdown. `choices` are [key, English text]; onPick gets the key.
export function kitDropdown(
  panel: PanelState,
  parent: BSUIElementBase,
  choices: DropdownChoice[],
  onPick: (key: string) => void,
  styles?: BSStyleMap
): BSUIKitDropdown {
  const dd = panel.ui!.CreateKitDropdown(parent);
  dd.size = 'lg';
  dd.SetStyles(Object.assign({ flexShrink: 0 }, styles || {}));
  dd.fvpChoices = choices;
  setDropdownChoices(panel, dd, choices);
  dd.OnChange(e => {
    if (!e || e.value == null || panel.core.blocked) return;
    const pick = (dd.fvpShown || []).find(c => c[1] === String(e.value));
    if (pick) onPick(pick[0]);
  });
  return dd;
}

// A dropdown's entries in the current language (each entry is its text, so `;` is escaped).
export function setDropdownChoices(panel: PanelState, dd: BSUIKitDropdown, choices: DropdownChoice[]): void {
  dd.fvpChoices = choices;
  // Each label once (a dropdown picks by its text): one met again gets its key, or a number.
  const seen = new Set<string>();
  dd.fvpShown = choices.map(([key, text, keep]) => {
    const t = keep ? text : panel.tr(text);
    let labelText = t;
    let i = 2;
    if (seen.has(labelText)) labelText = `${t} (${key || i++})`;
    while (seen.has(labelText)) labelText = `${t} (${i++})`;
    seen.add(labelText);
    return [key, labelText];
  });
  const list = dd.fvpShown.map(c => c[1].replace(/;/g, '\\;')).join(';');
  if (changed(panel, dd, 'choices', list)) dd.choices = list;
}

export function setDropdownValue(panel: PanelState, dd: BSUIKitDropdown | null | undefined, key: string | null | undefined): void {
  if (!dd) return;
  const c = (dd.fvpShown || []).find(x => x[0] === key);
  const v = c ? c[1] : '';
  if (changed(panel, dd, 'value', v)) dd.value = v;
}

// The Look & language dropdowns, in the current language.
export function fillLookChoices(panel: PanelState): void {
  if (panel.themeDropdown) setDropdownChoices(panel, panel.themeDropdown, [['dark', 'Dark'], ['light', 'Light']]);
  if (panel.accentDropdown) {
    setDropdownChoices(panel, panel.accentDropdown, Object.entries(ACCENTS).map(([k, a]) => [k, a.name] as DropdownChoice));
  }
  if (panel.sourceDropdown) {
    setDropdownChoices(panel, panel.sourceDropdown, searchSources(panel).map(k => [k, SEARCH_SOURCES[k].label, true] as DropdownChoice));
  }
}

// Presses: one press can arrive twice, and a blacklisted user can't use anything.
export function bindClick(panel: PanelState, el: BSUIElementBase, onClick: () => void): void {
  let last = 0;
  if (el.OnClick) {
    el.OnClick(() => {
      const now = Date.now();
      if (now - last < 350) return;
      last = now;
      if (panel.core.blocked) return; // blacklisted: nothing works (see Core.setBlocked)
      try {
        onClick();
      } catch (e) {
        console.error('[PlaylistPanel] click handler failed:', e);
      }
    });
  }
}

// A kit surface (a card) for a section of Info or More. Kit controls draw light on dark whatever
// the theme, so a surface and everything in it keep the dark look (fvpNoTheme).
export function kitSurface(panel: PanelState, parent: BSUIElementBase, styles?: BSStyleMap): BSUIKitSurface {
  const box = panel.ui!.CreateKitSurface(parent);
  box.variant = 'card';
  box.padding = 's4';
  box.fvpNoTheme = true;
  box.SetStyles(Object.assign({ flexShrink: 0, marginBottom: '10px' }, styles || {}));
  return box;
}

// The kit's section heading: an optional small eyebrow above a title.
export function kitHeading(panel: PanelState, parent: BSUIElementBase, text: string, eyebrow?: string): PanelElement {
  const h = panel.ui!.CreateKitSectionHeader(parent);
  h.fvpTextProp = 'title';
  h.SetStyles({ flexShrink: 0, marginBottom: '4px' });
  if (eyebrow) h.eyebrow = panel.tr(eyebrow).toLocaleUpperCase();
  panel.setText(h, text);
  return h;
}

// One settings row (the kit's option row): a label and a quieter line on the left, the control
// on the right. Returns the row; its control goes in it.
export function kitOption(panel: PanelState, parent: BSUIElementBase, labelText: string, description?: string): PanelElement {
  const r = panel.ui!.CreateKitOptionRow(parent);
  r.fvpTextProp = 'label';
  r.fvpNoTheme = true; // on a kit card
  r.SetStyles({ flexShrink: 0 });
  panel.setText(r, labelText);
  if (description) {
    // A second text property: kept like a text element of its own, for a new language.
    const d: TextPropProxy = { fvpTextProp: 'description', fvpProxy: r };
    r.fvpDesc = d;
    panel.setText(d, description);
  }
  return r;
}

// A kit switch in an option row. onChange gets true or false.
export function kitToggle(panel: PanelState, parent: BSUIElementBase, onChange: (checked: boolean) => void): BSUIKitToggle {
  const t = panel.ui!.CreateKitToggle(parent);
  t.fvpToggle = true;
  t.OnChange(e => {
    if (!e || e.value == null || panel.core.blocked) return;
    const v = e.value === true || String(e.value).toLowerCase() === 'true';
    const c = panel.cache.get(t);
    if (c) c.checked = v;
    onChange(v);
  });
  return t;
}

// The kit's slider for 0 to 100 in whole steps, its value shown beside it, or null on a client
// without it. onChange gets the value the viewer drags it to (setting it from here sends none).
export function kitSlider(panel: PanelState, parent: BSUIElementBase, onChange: (value: number) => void): BSUIKitSlider | null {
  if (!panel.ui || typeof panel.ui.CreateKitSlider !== 'function') return null;
  let slider: BSUIKitSlider;
  try {
    slider = panel.ui.CreateKitSlider(parent);
    slider.minValue = 0;
    slider.maxValue = 100;
    slider.step = 1;
    slider.showValue = true;
    slider.tone = 'accent';
    slider.value = panel.core.params.volume;
    slider.SetStyles({ width: '190px', flexShrink: 0, marginLeft: '6px', marginRight: '6px' });
  } catch (e) {
    console.warn('[Panel] Could not make the volume slider:', e);
    return null;
  }
  panel.cache.set(slider, { value: panel.core.params.volume });
  slider.OnChange(e => {
    if (!e || e.value == null || panel.core.blocked) return;
    const v = Math.round(Number(e.value));
    if (!Number.isFinite(v)) return;
    changed(panel, slider, 'value', v);
    onChange(v);
  });
  return slider;
}

// A kit chip (recent searches, words to add to a search). variant: filter, add or danger.
export function kitChip(
  panel: PanelState,
  parent: BSUIElementBase,
  text: string,
  onClick: () => void,
  variant?: string,
  icon?: string
): PanelElement {
  const chip = panel.ui!.CreateKitChip(parent);
  chip.variant = variant || 'filter';
  if (icon) chip.icon = icon;
  chip.fvpTextProp = 'text';
  chip.SetStyles({ flexShrink: 0, marginRight: '6px' });
  panel.setText(chip, text);
  bindClick(panel, chip, onClick);
  return chip;
}

// A padlock, shut or open: the kit's own icons.
export async function lockIcon(panel: PanelState, parent: BSUIElementBase, open: boolean, size?: string): Promise<BSUIKitIcon> {
  const ic = panel.ui!.CreateKitIcon(parent);
  ic.size = size || 'md';
  ic.icon = open ? 'lock-open' : 'lock';
  ic.SetStyles({ flexShrink: 0 });
  return ic;
}

// A list row's look, from the colour the fill functions give it (see THEME_COLOURS): the playing
// one in the accent; one waiting, yours or added keeps its tint. The rows are dark in either
// theme, so on the light theme they are a dark grey.
export function kitRowLook(panel: PanelState, el: PanelElement, value: BSStyleValue): void {
  el.fvpRaw = el.fvpRaw || {};
  el.fvpRaw.backgroundColor = String(value);
  panel.themedEls.add(el);
  const token = THEME_COLOURS.backgroundColor[String(value).toLowerCase()] || 'row';
  const light = panel.theme === 'light';
  let bg: string;
  if (token === 'rowCurrent') bg = light ? themeColour(panel, 'accent') : themeColour(panel, 'rowCurrent');
  else if (token === 'row' || token === 'rowAlt') bg = light ? 'rgb(50, 50, 56)' : 'rgba(0, 0, 0, 0)';
  else bg = light ? (LIGHT_ROW_TINTS[token] || 'rgb(50, 50, 56)') : themeColour(panel, token);
  if (changed(panel, el, 'backgroundColor', bg)) el.SetStyles({ backgroundColor: bg });
}
