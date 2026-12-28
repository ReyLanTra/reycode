#!/usr/bin/env node
// Buat tarball rilis + checksum SHA-256 di dist/.
// .env dan isi response/ tidak pernah ikut.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const INCLUDE = ['reycode.mjs', 'bin', 'package.json', 'README.md', 'LICENSE', '.env.example', '.gitignore',
  'src', 'web', 'docs', 'test', 'scripts', 'PUBLISHING.md', 'CHANGELOG.md'];
const stage = path.join(root, 'dist', 'stage', 'reycode');
fs.rmSync(path.join(root, 'dist'), { recursive: true, force: true });
fs.mkdirSync(stage, { recursive: true });
for (const item of INCLUDE) {
  const from = path.join(root, item);
  if (fs.existsSync(from)) fs.cpSync(from, path.join(stage, item), { recursive: true });
}
fs.mkdirSync(path.join(stage, 'response'), { recursive: true });
fs.writeFileSync(path.join(stage, 'response', '.gitkeep'), '');
if (fs.existsSync(path.join(stage, '.env'))) throw new Error('.env ikut terpaket, batalkan!');

const name = `reycode-${pkg.version}.tar.gz`;
const out = path.join(root, 'dist', name);
execFileSync('tar', ['-czf', out, '-C', path.join(root, 'dist', 'stage'), 'reycode']);
fs.rmSync(path.join(root, 'dist', 'stage'), { recursive: true, force: true });
const sha = crypto.createHash('sha256').update(fs.readFileSync(out)).digest('hex');
fs.writeFileSync(`${out}.sha256`, `${sha}  ${name}\n`);
console.log(`${out}\nsha256 ${sha}`);
