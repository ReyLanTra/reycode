import fs from 'node:fs';
import path from 'node:path';
import { loadIgnore } from './ignore.mjs';

// Peta repo ringkas: file kode + simbol utamanya, agar agent paham
// struktur proyek besar tanpa membaca semua file.
const CODE = /\.(mjs|cjs|js|ts|tsx|jsx|py|go|rs|java|rb|php|c|cpp|h|cs|swift|kt)$/;
const SKIP = new Set(['node_modules', '.git', 'dist', 'build', 'response', '.next', 'vendor', '__pycache__']);

export function symbolsOf(body) {
  const out = [];
  const patterns = [
    /^(?:export\s+)?(?:async\s+)?function\s+([A-Za-z_$][\w$]*)/gm,
    /^(?:export\s+)?class\s+([A-Za-z_$][\w$]*)/gm,
    /^(?:export\s+)?const\s+([A-Za-z_$][\w$]*)\s*=/gm,
    /^def\s+([A-Za-z_][\w]*)/gm,
    /^func\s+(?:\([^)]*\)\s*)?([A-Za-z_][\w]*)/gm,
    /^fn\s+([A-Za-z_][\w]*)/gm,
  ];
  for (const re of patterns) for (const m of body.matchAll(re)) if (!out.includes(m[1])) out.push(m[1]);
  return out.slice(0, 12);
}

export function repoMap(dir, { maxFiles = 80 } = {}) {
  const ignored = loadIgnore(dir);
  const rows = [];
  const walk = (cur, depth) => {
    if (rows.length >= maxFiles || depth > 4) return;
    let entries = [];
    try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { return; }
    for (const e of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      if (rows.length >= maxFiles) return;
      const rel = path.relative(dir, path.join(cur, e.name));
      if (ignored(rel, e.isDirectory()) || SKIP.has(e.name) || e.name.startsWith('.')) continue;
      if (e.isDirectory()) walk(path.join(cur, e.name), depth + 1);
      else if (CODE.test(e.name)) {
        let syms = [];
        try { syms = symbolsOf(fs.readFileSync(path.join(cur, e.name), 'utf8').slice(0, 60000)); } catch { /* abaikan */ }
        rows.push(syms.length ? `${rel}: ${syms.join(', ')}` : rel);
      }
    }
  };
  walk(dir, 0);
  return rows.join('\n');
}

export const repoMapContext = (dir) => {
  const map = repoMap(dir);
  return map ? `\n\nPeta repo (file: simbol utama):\n${map}` : '';
};
