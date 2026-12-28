// Loader script for in-world TTS user name and event announcements (public/say-names.js).
// Parses configuration from script attributes or URL parameters and injects the announcer SDK.

const SAY_NAMES_RAN = Symbol.for('fvp.sayNames');

interface SayNamesDocument extends Document {
  [SAY_NAMES_RAN]?: boolean;
}

function initSayNames(): void {
  // Originally top-level `const` bindings prevented say-names.js from running twice (by throwing);
  // keep the same one-shot guarantee without throwing or introducing extra globals.
  const doc = document as SayNamesDocument;
  if (doc[SAY_NAMES_RAN]) return;
  try { doc[SAY_NAMES_RAN] = true; } catch (e) {}

  const currentScript = document.currentScript!;
  const urlParams = new URLSearchParams(window.location.search);
  const params: Record<string, string> = {};

  function setOrDefault(attr: string, defaultValue: string): void {
    const value = currentScript.getAttribute(attr);
    params[attr] = value || (urlParams.has(attr) ? (urlParams.get(attr) as string) : defaultValue);
  }

  // Parse all the relevant parameters.
  // Note: 'announce' and 'announce-events' are typically passed via URL params or on the core script tag.
  // 'four-twenty' is passed as a direct attribute to this script.
  setOrDefault('announce', 'true');
  setOrDefault('announce-events', 'true');
  setOrDefault('four-twenty', 'false');

  // Create the new script element for the main announcer logic.
  const announcerScript = document.createElement('script');
  announcerScript.id = 'announcer';
  announcerScript.setAttribute('src', 'https://firer.at/scripts/announcer.js');

  // Map the parsed parameters to the attributes required by the new script.
  announcerScript.setAttribute('announce', params['announce']);
  announcerScript.setAttribute('announce-events', params['announce-events']);
  announcerScript.setAttribute('announce-420', params['four-twenty']);

  // Append the configured script to the body to load and execute it.
  document.body.appendChild(announcerScript);
}

initSayNames();
