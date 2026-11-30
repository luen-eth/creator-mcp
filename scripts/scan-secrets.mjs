// Fails when tracked files look like they contain credentials. Run before every push.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
const patterns = [
  [/AIza[0-9A-Za-z_-]{35}/, "Google API key"],
  [/ya29\.[0-9A-Za-z_-]{20,}/, "Google OAuth access token"],
  [/GOCSPX-[0-9A-Za-z_-]{20,}/, "Google client secret"],
  [/EAA[0-9A-Za-z]{60,}/, "Meta access token"],
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, "private key"],
  [/gh[pousr]_[0-9A-Za-z]{30,}/, "GitHub token"],
  [/(?:token|secret|password|api[_-]?key)\s*[:=]\s*["'][A-Za-z0-9+\/_-]{24,}["']/i, "hard-coded credential"],
];
const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard"], { encoding: "utf8" }).split("\n").filter(Boolean);
let bad = 0;
for (const file of files) {
  if (file === "scripts/scan-secrets.mjs" || file === "package-lock.json") continue;
  let text; try { text = readFileSync(file, "utf8"); } catch { continue; }
  for (const [re, label] of patterns) if (re.test(text)) { console.error(`${file}: looks like a ${label}`); bad++; }
}
if (bad) process.exit(1);
console.log(`scanned ${files.length} files, nothing found`);
