import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { loadImage } from './image.mjs';
import { isTermux } from './platform.mjs';

// Ambil gambar dari clipboard sistem (best effort per platform).
// Mengembalikan data URL siap kirim, atau melempar error yang jelas.
const run = (cmd, args) => new Promise((resolve, reject) => {
  execFile(cmd, args, { timeout: 15000 }, (err, out) => err ? reject(err) : resolve(out));
});

export async function clipboardImage() {
  const tmp = path.join(os.tmpdir(), `reycode-clip-${Date.now()}.png`);
  try {
    if (process.platform === 'darwin') {
      await run('osascript', ['-e',
        `set f to open for access POSIX file "${tmp}" with write permission`,
        '-e', 'write (the clipboard as «class PNGf») to f',
        '-e', 'close access f']);
    } else if (process.platform === 'win32') {
      await run('powershell', ['-NoProfile', '-Command',
        `Add-Type -AssemblyName System.Windows.Forms; $img=[System.Windows.Forms.Clipboard]::GetImage(); if($img){$img.Save('${tmp.replace(/\\/g, '\\\\')}')}else{exit 1}`]);
    } else if (isTermux()) {
      throw new Error('Di Termux clipboard gambar belum didukung; pakai /image <path> dari ~/storage.');
    } else if (process.env.WAYLAND_DISPLAY) {
      const out = await run('sh', ['-c', `wl-paste --type image/png > "${tmp}"`]);
      void out;
    } else {
      await run('sh', ['-c', `xclip -selection clipboard -t image/png -o > "${tmp}"`]);
    }
    if (!fs.existsSync(tmp) || !fs.statSync(tmp).size) throw new Error('Tidak ada gambar di clipboard');
    return loadImage(tmp, os.tmpdir());
  } catch (e) {
    if (/clipboard|Termux/.test(e.message)) throw e;
    throw new Error(`Gagal membaca clipboard gambar: ${e.message.slice(0, 120)}`);
  } finally {
    try { fs.unlinkSync(tmp); } catch { /* abaikan */ }
  }
}
