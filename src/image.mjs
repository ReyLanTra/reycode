import fs from 'node:fs';
import path from 'node:path';

// Input gambar (vision): validasi magic bytes, bukan hanya ekstensi.
const MAX_IMAGE = 5_000_000;
const TYPES = [
  ['image/png', (b) => b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))],
  ['image/jpeg', (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff],
  ['image/gif', (b) => b.subarray(0, 4).toString() === 'GIF8'],
  ['image/webp', (b) => b.subarray(0, 4).toString() === 'RIFF' && b.subarray(8, 12).toString() === 'WEBP'],
];

export function imageDataUrl(buffer) {
  if (!buffer?.length) throw new Error('Gambar kosong');
  if (buffer.length > MAX_IMAGE) throw new Error(`Gambar terlalu besar (maks ${MAX_IMAGE / 1e6} MB)`);
  const type = TYPES.find(([, test]) => test(buffer))?.[0];
  if (!type) throw new Error('Format gambar tidak didukung (PNG/JPEG/GIF/WebP)');
  return `data:${type};base64,${buffer.toString('base64')}`;
}

export function loadImage(file, cwd) {
  const p = path.resolve(cwd, file);
  return imageDataUrl(fs.readFileSync(p));
}

export function validDataUrl(url) {
  const m = /^data:(image\/(?:png|jpeg|gif|webp));base64,([A-Za-z0-9+/=]+)$/.exec(String(url || ''));
  if (!m) return false;
  try { return imageDataUrl(Buffer.from(m[2], 'base64')).startsWith(`data:${m[1]}`); } catch { return false; }
}
