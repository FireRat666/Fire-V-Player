// Generated from src/helpers/ by `npm run build`. Do not edit directly.
// Which build this file is from: the server puts it in as it sends the file (server/build-stamp.js).
if (typeof window !== 'undefined') ((window.FireVPlayer = window.FireVPlayer || {}).builds = window.FireVPlayer.builds || {})['say-names'] = '__FVP_BUILD__';

(() => {
  // src/helpers/say-names.ts
  var SAY_NAMES_RAN = /* @__PURE__ */ Symbol.for("fvp.sayNames");
  function initSayNames() {
    const doc = document;
    if (doc[SAY_NAMES_RAN]) return;
    try {
      doc[SAY_NAMES_RAN] = true;
    } catch (e) {
    }
    const currentScript = document.currentScript;
    const urlParams = new URLSearchParams(window.location.search);
    const params = {};
    function setOrDefault(attr, defaultValue) {
      const value = currentScript.getAttribute(attr);
      params[attr] = value || (urlParams.has(attr) ? urlParams.get(attr) : defaultValue);
    }
    setOrDefault("announce", "true");
    setOrDefault("announce-events", "true");
    setOrDefault("four-twenty", "false");
    const announcerScript = document.createElement("script");
    announcerScript.id = "announcer";
    announcerScript.setAttribute("src", "https://firer.at/scripts/announcer.js");
    announcerScript.setAttribute("announce", params["announce"]);
    announcerScript.setAttribute("announce-events", params["announce-events"]);
    announcerScript.setAttribute("announce-420", params["four-twenty"]);
    document.body.appendChild(announcerScript);
  }
  initSayNames();
})();
