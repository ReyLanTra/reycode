import fs from 'node:fs';
import path from 'node:path';
import { HOME } from './config.mjs';
import { VERSION, PACKAGE } from './version.mjs';

// Cek update ke registry npm, di-cache 24 jam agar tidak mengganggu.
// Matikan dengan REYCODE_NO_UPDATE_CHECK=1.
const CACHE = path.join(HOME, 'update-check.json');

export const isNewer = (a, b) => {
  const pa = a.split('.').map(Number), pb = b.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((pa[i] || 0) !== (pb[i] || 0)) return (pa[i] || 0) > (pb[i] || 0);
  return false;
};

export async function checkUpdate({ force = false } = {}) {
  if (process.env.REYCODE_NO_UPDATE_CHECK === '1' && !force) return null;
  try {
    if (!force) {
      const cached = JSON.parse(fs.readFileSync(CACHE, 'utf8'));
      if (Date.now() - cached.at < 24 * 3600e3) {
        return isNewer(cached.latest, VERSION) ? cached.latest : null;
      }
    }
  } catch { /* cache belum ada */ }
  try {
    const res = await fetch(`https://registry.npmjs.org/${encodeURIComponent(PACKAGE)}/latest`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const latest = (await res.json()).version;
    fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
    fs.writeFileSync(CACHE, JSON.stringify({ at: Date.now(), latest }));
    return isNewer(latest, VERSION) ? latest : null;
  } catch { return null; }
}

export const updateNotice = (latest) => latest
  ? `ReyCode ${latest} tersedia (kamu ${VERSION}). Update: npm install -g ${PACKAGE}`
  : `ReyCode ${VERSION} sudah versi terbaru.`;
