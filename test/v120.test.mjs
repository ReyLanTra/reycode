import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home120-'));
const { isTermux, isNarrow } = await import('../src/platform.mjs');
const { repoMap, symbolsOf } = await import('../src/repomap.mjs');
const { addMemory, readMemory, clearMemory } = await import('../src/memory.mjs');
const { runDiagnostics } = await import('../src/diagnostics.mjs');

test('platform: deteksi Termux dan layar sempit', () => {
  assert.equal(isTermux({ TERMUX_VERSION: '0.118' }), true);
  assert.equal(isTermux({ PREFIX: '/data/data/com.termux/files/usr' }), true);
  assert.equal(isTermux({ HOME: '/home/user' }), false);
  assert.equal(isNarrow(60), true);
  assert.equal(isNarrow(120), false);
});

test('peta repo: file dan simbol utama', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-map-'));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'app.mjs'),
    'export function start() {}\nexport class Server {}\nconst helper = () => {};\n');
  fs.writeFileSync(path.join(dir, 'README.md'), '# halo');
  const map = repoMap(dir);
  assert.match(map, /src\/app\.mjs: start, Server, helper/);
  assert.doesNotMatch(map, /README/);
  assert.deepEqual(symbolsOf('def halo():\n    pass\n'), ['halo']);
});

test('memori proyek: simpan, baca, hapus per folder', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-proj-'));
  addMemory(dir, 'Pakai ESM, jangan CommonJS');
  addMemory(dir, 'Test wajib sebelum commit');
  const body = readMemory(dir);
  assert.match(body, /Pakai ESM/);
  assert.match(body, /Test wajib/);
  assert.equal(clearMemory(dir), true);
  assert.equal(readMemory(dir), '');
});

test('diagnostik: node --check menangkap syntax error', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-diag-'));
  const bad = path.join(dir, 'rusak.mjs');
  fs.writeFileSync(bad, 'export function x( {}\n');
  const problems = await runDiagnostics(dir, [bad]);
  assert.equal(problems.length, 1);
  assert.match(problems[0], /node --check/);
  const good = path.join(dir, 'bagus.mjs');
  fs.writeFileSync(good, 'export const x = 1;\n');
  assert.deepEqual(await runDiagnostics(dir, [good]), []);
});
