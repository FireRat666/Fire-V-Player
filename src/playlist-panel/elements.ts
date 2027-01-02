// Element property caching, text/icon/style helpers, status bar, and basic element factories.

import { ICON_FILES, ICON_START, ICON_TINTS, THUMB_VISIT } from './constants';
import type {
  BSStyleMap,
  BSStyleValue,
  BSUIElementBase,
  BSUIKitTextField,
  BSUIKitToggle,
  PanelElement,
  PlayerStateData,
  ProgressBarTarget,
  SetStyleTarget,
  SetTextTarget
} from './external';
import { bindClick, kitButton, kitRowLook, kitScrollColumn, kitStyle, kitText } from './kit';
import type { KitButtonStyles } from './kit';
import { trText } from './language';
import { plainSymbols } from './math';
import { applyStyles, themed } from './theme';
import type { IconPart, PanelState } from './types';

// Elements don't need to wait for Unity: the SDK sends anything set before the panel is ready
// once it is. (Waiting per element could stall the whole build if Unity never answered.)
export async function ready<T>(el: T): Promise<T> {
  return el;
}

// Only send a change to Unity when the value actually changed.
export function changed(panel: PanelState, el: object, key: string, value: unknown): boolean {
  let c = panel.cache.get(el);
  if (!c) {
    c = {};
    panel.cache.set(el, c);
  }
  if (c[key] === value) return false;
  c[key] = value;
  return true;
}

function isProgressBarTarget(el: SetStyleTarget): el is ProgressBarTarget {
  return 'fvpProgress' in el && !!el.fvpProgress;
}

// literal: text that isn't ours (a title, a name), shown as it is in every language; the
// caller translates any of our words in it first.
export function setText(
  panel: PanelState,
  el: SetTextTarget | null | undefined,
  rawText: string | number | null | undefined,
  literal?: boolean
): void {
  if (!el) return;
  el.fvpLiteral = !!literal;
  if ('fvpKit' in el && el.fvpKit) {
    kitText(panel, el, rawText);
    return;
  }
  if (el.fvpTextProp) {
    // A kit control whose text is one property (a chip's text, an empty state's message).
    const text = rawText == null ? '' : String(rawText);
    el.fvpRawText = text;
    panel.textEls.add(el);
    const t = el.fvpLiteral ? text : trText(panel, text);
    const target: PanelElement = el.fvpProxy || (el as PanelElement);
    if (changed(panel, target, el.fvpTextProp, t)) target[el.fvpTextProp] = t;
    return;
  }
  const panelEl = el as PanelElement;
  let text = rawText == null ? '' : String(rawText);
  // Kept as given, so a new language can be put on it (setLanguage).
  panelEl.fvpRawText = text;
  panel.textEls.add(panelEl);
  if (!panelEl.fvpLiteral) text = trText(panel, text);
  // Text that starts with one of the picture icons (see ICON_FILES), or an element that has
  // shown one before, is drawn as a picture and a label inside the element.
  const m = ICON_START.exec(text);
  if (m || panel.iconParts.has(panelEl)) {
    setIconText(panel, panelEl, m ? ICON_FILES[m[1]] : null, m ? m[2] : text);
    return;
  }
  text = plainSymbols(text);
  if (changed(panel, panelEl, 'text', text)) panelEl.text = text;
}

// The picture icons: the UI font on a Quest lacks these symbols, and pictures look the same
// on every device. The element's own text is emptied, and it gets a picture and a label as
// children, made once and then only changed. `file` null shows text only.
export function setIconText(panel: PanelState, el: PanelElement, file: string | null, rest: string): void {
  let part = panel.iconParts.get(el);
  if (!part) {
    part = { el };
    panel.iconParts.set(el, part);
    if (changed(panel, el, 'text', '')) el.text = '';
    el.SetStyles(Object.assign({ display: 'flex', flexDirection: 'row', alignItems: 'center' }, el.fvpButton ? { justifyContent: 'center' } : {}));
    const size = `${Math.round((parseFloat(el.fvpFontSize || '') || 20) * 1.3)}px`;
    const activePart = part;
    part.building = (async () => {
      activePart.img = await div(panel, el, { width: size, height: size, flexShrink: 0 });
      activePart.txt = await label(panel, el, '', {
        fontSize: el.fvpFontSize || '20px',
        color: el.fvpColor || '#ffffff',
        whiteSpace: 'nowrap',
        flexShrink: 1,
        overflow: 'hidden',
        textOverflow: 'ellipsis'
      });
      // Its text comes from el's (applyIconText), already in the panel's language: setLanguage
      // setting it again on its own would empty it.
      panel.textEls.delete(activePart.txt);
      activePart.building = null;
      applyIconText(panel, activePart);
    })().catch(e => console.warn('[PlaylistPanel] Could not make an icon:', e));
  }
  part.file = file;
  part.rest = plainSymbols(rest || '');
  if (!part.building) applyIconText(panel, part);
}

export function applyIconText(panel: PanelState, part: IconPart): void {
  if (!part.img || !part.txt) return;
  // The pictures are white; the two other text colours that carry one have their own copies.
  // The address changes each visit, as the thumbnails' do: the app keeps pictures by address,
  // and one kept from an earlier visit to the space shows as an empty box.
  const tint = ICON_TINTS[String(part.el.fvpColor || '').toLowerCase()] || '';
  const url = part.file ? `url("${panel.core.assetUrl(`icons/${part.file}${tint}.png`)}?fvp=${THUMB_VISIT}")` : 'none';
  if (changed(panel, part.img, 'backgroundImage', url)) part.img.SetStyles({ backgroundImage: url });
  panel.display(part.img, !!part.file);
  panel.display(part.txt, !!part.rest);
  panel.setStyle(part.txt, 'marginLeft', part.file && part.rest ? '8px' : '0px');
  if (changed(panel, part.txt, 'text', part.rest)) part.txt.text = part.rest || '';
}

export function display(panel: PanelState, el: SetStyleTarget | null | undefined, on: boolean): void {
  if (!el || isProgressBarTarget(el)) return;
  const v = on ? 'flex' : 'none';
  if (changed(panel, el, 'display', v)) el.SetStyles({ display: v });
}

export function setStyle(panel: PanelState, el: SetStyleTarget | null | undefined, key: string, value: BSStyleValue): void {
  if (!el) return;
  if (isProgressBarTarget(el)) {
    if (key !== 'width') return;
    const v = Math.max(0, Math.min(1, (parseFloat(String(value)) || 0) / 100));
    if (changed(panel, el, 'value', v)) el.fvpProgress.value = v;
    return;
  }
  const panelEl = el as PanelElement;
  if (panelEl.fvpKit) {
    kitStyle(panel, panelEl, key, value);
    return;
  }
  if (panelEl.fvpKitRow && key === 'backgroundColor') {
    kitRowLook(panel, panelEl, value);
    return;
  }
  const resolved = themed(panel, panelEl, key, value);
  if (changed(panel, panelEl, key, resolved)) panelEl.SetStyles({ [key]: resolved });
}

export function setStatus(panel: PanelState, text: string, ms = 4000): void {
  if (!panel.statusLabel) return;
  panel.setText(panel.statusLabel, text);
  if (panel.statusTimer !== null) clearTimeout(panel.statusTimer);
  if (ms) panel.statusTimer = setTimeout(() => panel.setText(panel.statusLabel, ''), ms);
}

// A room setting's switch: the server answers with the new state (render). When the message
// can't be sent, the switch goes back to what the server last said.
export function sendToggle(
  panel: PanelState,
  toggle: BSUIKitToggle | undefined,
  path: string,
  key: keyof Pick<PlayerStateData, 'autoAdvance' | 'canVote'>
): void {
  if (panel.core.sendMessage({ path })) return;
  setOnOff(panel, toggle, !!(panel.core.player && panel.core.player[key]));
  panel.setStatus('Not connected to the server. Reconnecting...', 4000);
}

// An on/off setting's switch (see kitToggle).
export function setOnOff(panel: PanelState, toggle: BSUIKitToggle | null | undefined, on: boolean): void {
  if (toggle && changed(panel, toggle, 'checked', !!on)) toggle.checked = !!on;
}

// ---------------------------------------------------------------- element factories

export async function div(panel: PanelState, parent: BSUIElementBase | undefined, styles?: BSStyleMap): Promise<PanelElement> {
  const el = await ready(panel.ui!.CreateVisualElement(parent));
  applyStyles(panel, el, Object.assign({ backgroundColor: 'rgba(0,0,0,0)' }, styles || {}), parent as PanelElement | undefined);
  return el;
}

export async function label(
  panel: PanelState,
  parent: BSUIElementBase | undefined,
  text: string,
  styles?: BSStyleMap
): Promise<PanelElement> {
  const el = await ready(panel.ui!.CreateLabel(undefined, parent));
  applyStyles(panel, el, Object.assign({ color: '#ffffff', fontSize: '20px', backgroundColor: 'rgba(0,0,0,0)' }, styles || {}), parent as PanelElement | undefined);
  el.fvpFontSize = String((styles && styles.fontSize) || '20px'); // for a picture icon (see setIconText)
  el.fvpColor = String((styles && styles.color) || '#ffffff');
  panel.setText(el, text);
  return el;
}

// A button: the kit's (kitButton), or with styles.plain a button laid out as a card, with parts
// inside (the Who controls cards, a link).
export async function button(
  panel: PanelState,
  parent: BSUIElementBase | undefined,
  text: string,
  onClick: () => void,
  styles?: KitButtonStyles
): Promise<PanelElement> {
  if (!(styles && styles.plain)) {
    return kitButton(panel, parent as PanelElement | undefined, text, onClick, styles, styles && styles.round);
  }
  const plainStyles: BSStyleMap = {};
  for (const [k, v] of Object.entries(styles)) {
    if (k !== 'plain' && k !== 'round' && k !== 'kitSize' && k !== 'kitIconSize' && k !== 'kitVariant' && typeof v !== 'boolean') {
      plainStyles[k] = v;
    }
  }
  const el = await ready(panel.ui!.CreateButton(parent));
  el.SetStyles(
    Object.assign(
      {
        backgroundColor: '#00838f',
        color: '#ffffff',
        fontSize: '20px',
        flexShrink: 0,
        paddingLeft: '16px',
        paddingRight: '16px',
        paddingTop: '8px',
        paddingBottom: '8px',
        marginLeft: '4px',
        marginRight: '4px',
        marginTop: '4px',
        marginBottom: '4px',
        borderRadius: '10px',
        borderWidth: '0px',
        backgroundImage: 'none'
      },
      plainStyles
    )
  );
  el.fvpButton = true; // for a picture icon (see setIconText)
  el.fvpFontSize = String(plainStyles.fontSize || '20px');
  el.fvpColor = String(plainStyles.color || '#ffffff');
  panel.setText(el, text);
  bindClick(panel, el, onClick);
  return el;
}

// A web address shown as text that opens in the viewer's browser when pressed (the client asks
// them first). `url` is the address, or a function giving it, for one that changes.
export async function link(
  panel: PanelState,
  parent: BSUIElementBase | undefined,
  text: string,
  url: string | (() => string | null | undefined),
  styles?: KitButtonStyles
): Promise<PanelElement> {
  const el = await button(
    panel,
    parent,
    text,
    () => openLink(panel, typeof url === 'function' ? url() : url),
    Object.assign(
      {
        backgroundColor: 'rgba(0,0,0,0)',
        paddingLeft: '6px',
        paddingRight: '6px',
        paddingTop: '2px',
        paddingBottom: '2px',
        marginLeft: '0px',
        marginRight: '0px',
        marginTop: '0px',
        marginBottom: '0px',
        plain: true
      },
      styles || {}
    )
  );
  // Its text colour follows the theme (the accent's, for a link).
  if (styles && typeof styles.color === 'string') panel.setStyle(el, 'color', styles.color);
  return el;
}

export function openLink(panel: PanelState, url: string | null | undefined): void {
  if (!url) return;
  if (!panel.core.openPage(url)) {
    panel.core.showToast(`Couldn't open it here. Go to ${url.replace(/^https?:\/\//, '')} in your browser.`, 6000);
  }
}

// A scrolling column (the kit's scroll view) filling `parent`.
export async function scrollColumn(panel: PanelState, parent: BSUIElementBase): Promise<PanelElement> {
  return (await kitScrollColumn(panel, parent)).col;
}

// A text input: the kit's text field, or with `search` its search bar (a glyph, and a clear
// button while there is text).
export async function textField(
  panel: PanelState,
  parent: BSUIElementBase,
  placeholder: string,
  onValue: (v: string) => void,
  onEnter: () => void,
  search?: boolean
): Promise<BSUIKitTextField> {
  const field = search ? panel.ui!.CreateKitSearchBar(parent) : panel.ui!.CreateKitTextField(parent);
  field.size = 'md';
  field.placeholder = panel.tr(placeholder);
  field.fvpPlaceholder = placeholder;
  field.SetStyles({ flexGrow: 1, flexShrink: 1, flexBasis: '0px', minWidth: '0px', marginRight: '6px' });
  field.OnChange(e => {
    if (!e || e.value == null) return;
    const v = String(e.value);
    // The search bar's own submit and clear; a plain field passes every value on.
    if (search && v === 'search:submit') {
      onEnter();
      return;
    }
    if (search && v === 'search:clear') {
      try {
        if ('_value' in field) field._value = '';
      } catch (_) {}
      onValue('');
      return;
    }
    // The SDK only sends a new value when it differs from the last one set from here, and
    // typing doesn't update that copy. Without this, putting back text that was set before
    // (+ lyrics, delete it, + lyrics again) sent nothing, and the box stayed empty.
    try {
      if ('_value' in field) field._value = v;
    } catch (_) {}
    onValue(v);
  });
  if (typeof field.OnKeyDown === 'function') {
    field.OnKeyDown(e => {
      if (e && (e.key === 'Enter' || e.key === '\n' || e.key === '\r' || e.keyCode === 13)) onEnter();
    });
  }
  panel.kitFields = panel.kitFields || [];
  panel.kitFields.push(field);
  return field;
}
