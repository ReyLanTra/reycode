import { test, before } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { needsApproval, runTool, undo } from '../src/tools.mjs';

let dir, cfg;
before(() => {
  dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-test-'));
  cfg = { workspace: dir, mode: 'build' };
  fs.writeFileSync(path.join(dir, 'a.txt'), 'halo dunia\n');
  fs.writeFileSync(path.join(dir, '.env'), 'SECRET=1\n');
  fs.writeFileSync(path.join(dir, 'key.pem'), 'SECRET=2\n');
  fs.writeFileSync(path.join(dir, 'bin.dat'), Buffer.from([0, 1, 2, 0]));
});

test('approval: baca di dalam workspace otomatis, rahasia & luar minta izin', async () => {
  assert.equal(await needsApproval(cfg, 'read_file', { path: 'a.txt' }), false);
  assert.equal(await needsApproval(cfg, 'read_file', { path: '.env' }), true);
  assert.equal(await needsApproval(cfg, 'read_file', { path: 'key.pem' }), true);
  assert.equal(await needsApproval(cfg, 'read_file', { path: '../' }), true);
  assert.equal(await needsApproval(cfg, 'write_file', { path: 'a.txt' }), true);
  assert.equal(await needsApproval(cfg, 'system_info', {}), false);
});

test('write lalu undo mengembalikan isi lama', async () => {
  await runTool(cfg, 'write_file', { path: 'a.txt', content: 'baru\n' });
  assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'baru\n');
  await undo();
  assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'halo dunia\n');
});

test('edit gagal tidak mengotori stack undo', async () => {
  await runTool(cfg, 'write_file', { path: 'b.txt', content: 'isi b' });
  await assert.rejects(runTool(cfg, 'edit_file', { path: 'b.txt', old: 'tidak-ada', new: 'x' }), /tepat satu kali/);
  await undo(); // harus membatalkan write b.txt, bukan edit yang gagal
  assert.equal(fs.existsSync(path.join(dir, 'b.txt')), false);
});

test('symlink keluar workspace tidak bisa dipakai menulis', async (t) => {
  const outside = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-luar-'));
  try {
    fs.symlinkSync(outside, path.join(dir, 'link'), 'junction');
  } catch { return t.skip('symlink tidak diizinkan di sistem ini'); }
  await assert.rejects(runTool(cfg, 'write_file', { path: 'link/evil.txt', content: 'x' }), /symlink/);
  assert.equal(fs.existsSync(path.join(outside, 'evil.txt')), false);
});

test('read_file menolak biner dan file raksasa', async () => {
  await assert.rejects(runTool(cfg, 'read_file', { path: 'bin.dat' }), /biner/);
  fs.writeFileSync(path.join(dir, 'big.txt'), 'x'.repeat(2_100_000));
  await assert.rejects(runTool(cfg, 'read_file', { path: 'big.txt' }), /terlalu besar/);
});

test('search melewati file rahasia dan biner', async () => {
  const out = await runTool(cfg, 'search', { path: '.', query: 'SECRET' });
  assert.equal(out, 'Tidak ditemukan');
  const hit = await runTool(cfg, 'search', { path: '.', query: 'halo' });
  assert.match(hit, /a\.txt:1/);
});

test('mode plan menolak menulis', async () => {
  await assert.rejects(runTool({ ...cfg, mode: 'plan' }, 'write_file', { path: 'c.txt', content: 'x' }), /Plan/);
});
