import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HOME } from './config.mjs';
import { loadIgnore } from './ignore.mjs';

// Checkpoint per tugas: snapshot file folder aktif (yang tidak ter-.gitignore)
// sebelum agent bekerja, disimpan di ~/.reycode/checkpoints. Restore
// mengembalikan isi file, menghapus file yang dibuat sesudahnya.
// Batas ukuran menjaga snapshot tidak membengkak di repo besar.
const MAX_FILES = 2000;
const MAX_TOTAL = 100_000_000;
const MAX_FILE = 5_000_000;
const KEEP = 10;

const storeDir = (workspace) => path.join(HOME, 'checkpoints',
  crypto.createHash('sha256').update(workspace).digest('hex').slice(0, 16));

function walk(dir, ignored, base = '', out = []) {
  let entries;
  try { entries = fs.readdirSync(path.join(dir, base), { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    const rel = base ? `${base}/${e.name}` : e.name;
    if (ignored(rel, e.isDirectory())) continue;
    if (e.isDirectory()) walk(dir, ignored, rel, out);
    else if (e.isFile()) out.push(rel);
  }
  return out;
}

export function createCheckpoint(workspace, label) {
  const ignored = loadIgnore(workspace);
  const files = walk(workspace, ignored);
  if (files.length > MAX_FILES) return { skipped: `terlalu banyak file (${files.length} > ${MAX_FILES})` };
  let total = 0;
  const manifest = [];
  for (const rel of files) {
    const st = fs.statSync(path.join(workspace, rel));
    if (st.size > MAX_FILE) continue;
    total += st.size;
    if (total > MAX_TOTAL) return { skipped: 'folder terlalu besar untuk snapshot (>100 MB)' };
    manifest.push({ rel, size: st.size });
  }
  const id = String(Date.now());
  const dest = path.join(storeDir(workspace), id);
  fs.mkdirSync(dest, { recursive: true, mode: 0o700 });
  for (const { rel } of manifest) {
    const to = path.join(dest, 'files', rel);
    fs.mkdirSync(path.dirname(to), { recursive: true });
    fs.copyFileSync(path.join(workspace, rel), to);
  }
  const meta = { id, workspace, label: String(label || '').slice(0, 120), at: new Date().toISOString(), files: manifest };
  fs.writeFileSync(path.join(dest, 'manifest.json'), JSON.stringify(meta), { mode: 0o600 });
  // simpan KEEP terakhir
  const all = listCheckpoints(workspace);
  for (const old of all.slice(KEEP)) fs.rmSync(path.join(storeDir(workspace), old.id), { recursive: true, force: true });
  return { id, files: manifest.length };
}

export function listCheckpoints(workspace) {
  const dir = storeDir(workspace);
  let names;
  try { names = fs.readdirSync(dir); } catch { return []; }
  return names.sort().reverse().flatMap((id) => {
    try {
      const m = JSON.parse(fs.readFileSync(path.join(dir, id, 'manifest.json'), 'utf8'));
      return [{ id, label: m.label, at: m.at, files: m.files.length }];
    } catch { return []; }
  });
}

export function restoreCheckpoint(workspace, id) {
  const list = listCheckpoints(workspace);
  const target = id ? list.find((c) => c.id === String(id)) : list[0];
  if (!target) throw new Error('Tidak ada checkpoint untuk folder ini.');
  const dir = path.join(storeDir(workspace), target.id);
  const meta = JSON.parse(fs.readFileSync(path.join(dir, 'manifest.json'), 'utf8'));
  const ignored = loadIgnore(workspace);
  const before = new Set(meta.files.map((f) => f.rel));
  const now = walk(workspace, ignored);
  let restored = 0, removed = 0;
  for (const rel of now) {
    if (!before.has(rel)) { fs.rmSync(path.join(workspace, rel), { force: true }); removed++; }
  }
  for (const { rel } of meta.files) {
    const from = path.join(dir, 'files', rel);
    const to = path.join(workspace, rel);
    const same = fs.existsSync(to) && fs.readFileSync(to).equals(fs.readFileSync(from));
    if (!same) {
      fs.mkdirSync(path.dirname(to), { recursive: true });
      fs.copyFileSync(from, to);
      restored++;
    }
  }
  return `Checkpoint "${meta.label || target.id}" dipulihkan: ${restored} file dikembalikan, ${removed} file baru dihapus.`;
}
