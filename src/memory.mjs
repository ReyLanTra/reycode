import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { HOME } from './config.mjs';

// Memori proyek: catatan per folder kerja di ~/.reycode/projects/,
// dimuat otomatis sebagai konteks. /remember, /memory, tool remember.
const DIR = path.join(HOME, 'projects');
export const projectKey = (dir) =>
  crypto.createHash('sha256').update(path.resolve(dir)).digest('hex').slice(0, 16);
const fileOf = (dir) => path.join(DIR, `${projectKey(dir)}.md`);

export function readMemory(dir) {
  try { return fs.readFileSync(fileOf(dir), 'utf8'); } catch { return ''; }
}

export function addMemory(dir, note) {
  const clean = String(note || '').trim();
  if (!clean) throw new Error('Catatan kosong');
  fs.mkdirSync(DIR, { recursive: true, mode: 0o700 });
  const prev = readMemory(dir);
  const head = prev || `# Memori proyek: ${dir}\n`;
  fs.writeFileSync(fileOf(dir), `${head}\n- ${clean}\n`, { mode: 0o600 });
  return fileOf(dir);
}

export function clearMemory(dir) {
  try { fs.unlinkSync(fileOf(dir)); return true; } catch { return false; }
}

export const memoryContext = (dir) => {
  const body = readMemory(dir).trim();
  return body ? `\n\nMemori proyek ini (catatan pengguna/agent sebelumnya):\n${body.slice(0, 6000)}` : '';
};
