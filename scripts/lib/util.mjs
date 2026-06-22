// Shared helpers (standalone so the skill is portable). Deterministic: no random, no clock in core.
import fs from "node:fs";
import path from "node:path";

export const cmp = (a, b) => (a < b ? -1 : a > b ? 1 : 0);
export const posix = (p) => p.split(path.sep).join("/");
export const readText = (abs) => { try { return fs.readFileSync(abs, "utf8"); } catch { return null; } };
export const readJSON = (abs) => { try { return JSON.parse(fs.readFileSync(abs, "utf8")); } catch { return null; } };

// Parse a dotenv-style file into a Set of KEY names (values ignored, never read into memory beyond the key).
// Handles `KEY=value`, `export KEY=value`, blank lines, and `#` comments. Order-independent → sorted Set.
export function parseEnvKeys(text) {
  const keys = new Set();
  if (!text) return keys;
  for (let line of text.split(/\r?\n/)) {
    line = line.trim();
    if (!line || line.startsWith("#")) continue;
    if (line.startsWith("export ")) line = line.slice(7).trim();
    const eq = line.indexOf("=");
    const key = (eq === -1 ? line : line.slice(0, eq)).trim();
    if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(key)) keys.add(key);
  }
  return keys;
}

export { fs, path };
