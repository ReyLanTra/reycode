import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { exec } from 'node:child_process';
import { loadIgnore } from './ignore.mjs';
import { diffLines } from './diff.mjs';
import { webFetch, webSearch } from './webtool.mjs';
import { gitStatusText, gitDiffText } from './git.mjs';
import { matchPolicy } from './policy.mjs';

const def = (name, description, props) => ({ type: 'function', function: { name, description,
  parameters: { type: 'object', properties: Object.fromEntries(props.map((p) => [p, { type: 'string' }])), required: props } } });

export const TOOLS = [
  def('list_dir', 'Daftar isi folder', ['path']),
  def('read_file', 'Baca file teks (maks 2 MB)', ['path']),
  def('search', 'Cari teks di dalam file pada folder', ['path', 'query']),
  def('write_file', 'Buat atau timpa file', ['path', 'content']),
  def('edit_file', 'Ganti teks unik di file', ['path', 'old', 'new']),
  def('make_dir', 'Buat folder', ['path']),
  def('delete_file', 'Hapus satu file', ['path']),
  def('run_command', 'Jalankan perintah shell', ['command']),
  def('system_info', 'Info komputer', []),
  def('web_search', 'Cari di web (hasil + URL sumber)', ['query']),
  def('web_fetch', 'Ambil isi halaman web publik sebagai teks', ['url']),
  def('git_status', 'Status git folder aktif: branch, file berubah, commit terakhir', []),
  def('git_diff', 'Ringkasan diff git folder aktif', []),
  def('find_files', 'Cari file berdasarkan pola glob, contoh **/*.test.mjs atau src/*.ts', ['pattern']),
  def('file_info', 'Info file/folder: ukuran, diubah, jenis', ['path']),
  def('copy_file', 'Salin file dari from ke path tujuan', ['from', 'path']),
  def('move_file', 'Pindah/ganti nama file dari from ke path tujuan', ['from', 'path']),
];

export const READONLY = ['list_dir', 'read_file', 'search', 'system_info', 'web_search', 'web_fetch', 'git_status', 'git_diff', 'find_files', 'file_info'];
const MAX_READ = 2_000_000;

// Riwayat perubahan per sesi (tiap agent punya sendiri) dengan undo + redo.
// Entri hanya masuk stack setelah operasi benar-benar berhasil (commit).
export function createHistory() {
  const undoStack = [], redoStack = [];
  const apply = async (p, content) => {
    if (content === null) await fs.rm(p, { force: true });
    else { await fs.mkdir(path.dirname(p), { recursive: true }); await fs.writeFile(p, content); }
  };
  return {
    async begin(p) { return { p, before: await fs.readFile(p).catch(() => null), after: undefined }; },
    async commit(entry) {
      entry.after = await fs.readFile(entry.p).catch(() => null);
      undoStack.push(entry);
      if (undoStack.length > 50) undoStack.shift();
      redoStack.length = 0;
    },
    async undo() {
      const e = undoStack.pop();
      if (!e) return 'Tidak ada yang bisa di-undo';
      await apply(e.p, e.before);
      redoStack.push(e);
      return `Dipulihkan: ${e.p}`;
    },
    async redo() {
      const e = redoStack.pop();
      if (!e) return 'Tidak ada yang bisa di-redo';
      await apply(e.p, e.after);
      undoStack.push(e);
      return `Diterapkan lagi: ${e.p}`;
    },
  };
}
const defaultHistory = createHistory();
export const undo = () => defaultHistory.undo();
export const redo = () => defaultHistory.redo();
const hist = (cfg) => cfg.history || defaultHistory;
const SKIP = new Set(['node_modules', '.git']);
const full = (cfg, p) => path.resolve(cfg.workspace, p || '.');
const inside = (base, p) => {
  const rel = path.relative(base, p);
  return rel === '' || (rel !== '..' && !rel.startsWith(`..${path.sep}`) && !path.isAbsolute(rel));
};
// File yang tidak boleh dibaca otomatis walau di dalam workspace.
const SECRET = /^(\.env|credentials|\.npmrc|\.netrc|id_(rsa|ed25519|ecdsa))|\.(pem|key|p12|pfx)$/i;

// Otomatis hanya untuk membaca di dalam workspace (bukan file rahasia); sisanya minta izin
export async function needsApproval(cfg, name, a) {
  if (matchPolicy(cfg.policies, name, a) === 'allow') return false;
  if (name === 'system_info' || name === 'git_status' || name === 'git_diff') return false;
  if (name === 'web_search' || name === 'web_fetch') return true; // akses jaringan selalu izin
  if (name === 'find_files') return false;
  if (!['list_dir', 'read_file', 'search', 'file_info'].includes(name)) return true;
  try {
    const rel = path.relative(await fs.realpath(cfg.workspace), await fs.realpath(full(cfg, a.path)));
    if (rel === '..' || rel.startsWith(`..${path.sep}`) || path.isAbsolute(rel)) return true;
    if (SECRET.test(path.basename(rel))) return true;
    return rel !== '' && loadIgnore(cfg.workspace)(rel, false);
  } catch { return true; }
}

// Tolak penulisan yang secara leksikal di dalam workspace tetapi lewat
// symlink sebenarnya keluar. Penulisan yang memang di luar workspace
// tetap boleh (sudah lewat approval), yang ditolak hanya pelarian diam-diam.
async function guardSymlink(cfg, p) {
  const ws = path.resolve(cfg.workspace);
  if (!inside(ws, p)) return;
  const realWs = await fs.realpath(ws).catch(() => ws);
  // Target itu sendiri symlink? write_file akan mengikuti ke tujuannya.
  const st = await fs.lstat(p).catch(() => null);
  if (st?.isSymbolicLink()) {
    const target = await fs.realpath(p).catch(() => null);
    if (!target || !inside(realWs, target)) throw new Error('Ditolak: symlink menunjuk keluar folder kerja');
    return;
  }
  // Periksa leluhur terdekat yang sudah ada.
  let dir = path.dirname(p);
  for (;;) {
    const real = await fs.realpath(dir).catch(() => null);
    if (real) {
      if (!inside(realWs, real)) throw new Error('Ditolak: jalur symlink keluar folder kerja');
      return;
    }
    const parent = path.dirname(dir);
    if (parent === dir) return;
    dir = parent;
  }
}

async function search(dir, q, out = [], root = dir, ignored = loadIgnore(dir)) {
  let entries;
  try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of entries) {
    if (out.length >= 50) break;
    const f = path.join(dir, e.name);
    if (SKIP.has(e.name) || SECRET.test(e.name) || e.isSymbolicLink()) continue;
    if (ignored(path.relative(root, f), e.isDirectory())) continue;
    if (e.isDirectory()) await search(f, q, out, root, ignored);
    else {
      try {
        if ((await fs.stat(f)).size >= 500_000) continue;
        const buf = await fs.readFile(f);
        if (buf.includes(0)) continue; // biner
        buf.toString('utf8').split('\n').forEach((l, i) => {
          if (out.length < 50 && l.includes(q)) out.push(`${f}:${i + 1}: ${l.trim().slice(0, 150)}`);
        });
      } catch { /* file tidak terbaca, lewati */ }
    }
  }
  return out;
}

const shell = (command, cwd) => new Promise((done) => {
  exec(command, { cwd, timeout: 120_000, maxBuffer: 4e6 }, (err, out, errOut) =>
    done(`${out}${errOut}${err ? `\n[gagal: ${err.code ?? err.signal}]` : ''}` || '(tanpa output)'));
});

// Diff yang akan terjadi, untuk ditampilkan sebelum pengguna menyetujui.
export async function previewChange(cfg, name, a) {
  const p = full(cfg, a.path);
  const label = path.relative(cfg.workspace, p) || a.path;
  const old = await fs.readFile(p, 'utf8').catch(() => null);
  if (name === 'write_file') return diffLines(old, a.content, label);
  if (name === 'delete_file') return diffLines(old, null, label);
  if (name === 'edit_file') {
    if (old === null || !a.old || old.split(a.old).length !== 2) return `(edit akan gagal: teks lama harus muncul tepat satu kali di ${label})`;
    return diffLines(old, old.replace(a.old, () => a.new), label);
  }
  return null;
}

export async function runTool(cfg, name, a) {
  const p = full(cfg, a.path);
  if (cfg.mode === 'plan' && !READONLY.includes(name)) throw new Error('Mode Plan hanya boleh membaca');
  switch (name) {
    case 'list_dir': {
      const ignored = loadIgnore(cfg.workspace);
      const relBase = path.relative(cfg.workspace, p);
      return (await fs.readdir(p, { withFileTypes: true }))
        .filter((e) => !ignored(path.join(relBase, e.name), e.isDirectory()))
        .map((e) => e.name + (e.isDirectory() ? '/' : '')).join('\n') || '(kosong)';
    }
    case 'read_file': {
      const st = await fs.stat(p);
      if (!st.isFile()) throw new Error('Bukan file');
      if (st.size > MAX_READ) throw new Error(`File terlalu besar (${(st.size / 1e6).toFixed(1)} MB, maks 2 MB). Pakai search untuk mencari isi tertentu.`);
      const buf = await fs.readFile(p);
      if (buf.includes(0)) throw new Error('File biner tidak bisa dibaca sebagai teks');
      return buf.toString('utf8');
    }
    case 'search': return (await search(p, a.query)).join('\n') || 'Tidak ditemukan';
    case 'write_file': {
      await guardSymlink(cfg, p);
      const entry = await hist(cfg).begin(p);
      await fs.mkdir(path.dirname(p), { recursive: true });
      await fs.writeFile(p, a.content);
      await hist(cfg).commit(entry);
      return `Tersimpan: ${p}`;
    }
    case 'edit_file': {
      await guardSymlink(cfg, p);
      const s = await fs.readFile(p, 'utf8');
      if (!a.old || s.split(a.old).length !== 2) throw new Error('Teks lama harus muncul tepat satu kali');
      const entry = await hist(cfg).begin(p);
      await fs.writeFile(p, s.replace(a.old, () => a.new));
      await hist(cfg).commit(entry);
      return `Diubah: ${p}`;
    }
    case 'make_dir': await guardSymlink(cfg, p); await fs.mkdir(p, { recursive: true }); return `Folder dibuat: ${p}`;
    case 'delete_file': {
      await guardSymlink(cfg, p);
      await fs.stat(p); // gagal dulu sebelum entri undo dibuat
      const entry = await hist(cfg).begin(p);
      await fs.unlink(p);
      await hist(cfg).commit(entry);
      return `Dihapus: ${p}`;
    }
    case 'find_files': {
      const rx = new RegExp('^' + String(a.pattern || '*').replace(/[.+^${}()|[\]\\]/g, '\\$&')
        .replace(/\*\*/g, '\u0001').replace(/\*/g, '[^/]*').replace(/\u0001/g, '.*').replace(/\?/g, '.') + '$');
      const ignored = loadIgnore(cfg.workspace);
      const out = [];
      const walk = async (rel, depth) => {
        if (depth > 6 || out.length >= 200) return;
        for (const e of await fs.readdir(path.join(cfg.workspace, rel), { withFileTypes: true }).catch(() => [])) {
          if (SKIP.has(e.name) || e.isSymbolicLink()) continue;
          const r = rel ? `${rel}/${e.name}` : e.name;
          if (ignored(r, e.isDirectory())) continue;
          if (e.isDirectory()) await walk(r, depth + 1);
          else if (rx.test(r)) out.push(r);
        }
      };
      await walk('', 0);
      return out.join('\n') || 'Tidak ada file cocok';
    }
    case 'file_info': {
      const st = await fs.stat(p);
      return `${p}\nJenis: ${st.isDirectory() ? 'folder' : 'file'}\nUkuran: ${st.size} byte\nDiubah: ${st.mtime.toISOString()}`;
    }
    case 'copy_file':
    case 'move_file': {
      const from = full(cfg, a.from);
      await guardSymlink(cfg, p);
      const entry = await hist(cfg).begin(p);
      await fs.mkdir(path.dirname(p), { recursive: true });
      await fs.copyFile(from, p);
      await hist(cfg).commit(entry);
      if (name === 'move_file') {
        const e2 = await hist(cfg).begin(from);
        await fs.unlink(from);
        await hist(cfg).commit(e2);
        return `Dipindah: ${from} -> ${p}`;
      }
      return `Disalin: ${from} -> ${p}`;
    }
    case 'run_command': return shell(a.command, cfg.workspace);
    case 'web_search': return webSearch(a.query);
    case 'web_fetch': return webFetch(a.url);
    case 'git_status': return gitStatusText(cfg.workspace);
    case 'git_diff': return gitDiffText(cfg.workspace);
    case 'system_info': return `${os.type()} ${os.release()} ${os.arch()}, CPU ${os.cpus().length}, RAM ${(os.totalmem() / 1e9).toFixed(1)} GB, home ${os.homedir()}`;
    default: throw new Error(`Tool tidak dikenal: ${name}`);
  }
}
