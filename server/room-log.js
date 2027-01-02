// Generated from src/server/room-log.ts by `npm run build`. Do not edit directly.

function roomForLog(id) {
  return typeof id === "string" ? id.replace(/ private:\S+/g, " private:[redacted]") : id;
}
function errorForLog(err) {
  if (!err || typeof err !== "object") return String(roomForLog(String(err)));
  const e = err;
  const cause = e.parent || e.original;
  let text = `${e.name || "Error"}: ${roomForLog(String(e.message || ""))}`;
  if (cause && typeof cause === "object") {
    const c = cause;
    const code = c.code ? ` ${c.code}` : "";
    if (c.message && c.message !== e.message) text += ` (database${code}: ${roomForLog(String(c.message))})`;
    else if (code) text += ` (database${code})`;
  }
  const frames = typeof e.stack === "string" ? e.stack.split("\n").filter((l) => /^\s+at /.test(l)) : [];
  return frames.length ? `${text}
${frames.join("\n")}` : text;
}
module.exports = { roomForLog, errorForLog };
