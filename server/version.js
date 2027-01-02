// Generated from src/server/version.ts by `npm run build`. Do not edit directly.

const { execFileSync } = require("child_process");
const path = require("path");
function git(args) {
  try {
    return execFileSync("git", args, {
      cwd: path.join(__dirname, ".."),
      timeout: 3e3,
      stdio: ["ignore", "pipe", "ignore"]
    }).toString().trim();
  } catch (e) {
    return "";
  }
}
function readVersion() {
  const date = git(["log", "-1", "--format=%cs"]);
  const commit = git(["rev-parse", "--short", "HEAD"]) || String(process.env.RENDER_GIT_COMMIT || "").slice(0, 7);
  if (date && commit) return `${date} (${commit})`;
  return date || commit;
}
module.exports = readVersion();
