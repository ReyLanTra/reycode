import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home130-'));
const { runTool, READONLY } = await import('../src/tools.mjs');
const { saveGeneration, loadConfig } = await import('../src/config.mjs');

test('tool baru: find_files, file_info, copy_file, move_file', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-tools-'));
  fs.mkdirSync(path.join(dir, 'src'));
  fs.writeFileSync(path.join(dir, 'src', 'a.test.mjs'), 'x');
  fs.writeFileSync(path.join(dir, 'src', 'b.mjs'), 'y');
  const cfg = { workspace: dir, mode: 'build', policies: [] };
  assert.match(await runTool(cfg, 'find_files', { pattern: '**/*.test.mjs' }), /src\/a\.test\.mjs/);
  assert.match(await runTool(cfg, 'file_info', { path: 'src/b.mjs' }), /Ukuran: 1 byte/);
  assert.match(await runTool(cfg, 'copy_file', { from: 'src/b.mjs', path: 'src/c.mjs' }), /Disalin/);
  assert.match(await runTool(cfg, 'move_file', { from: 'src/c.mjs', path: 'src/d.mjs' }), /Dipindah/);
  assert.equal(fs.existsSync(path.join(dir, 'src', 'd.mjs')), true);
  assert.ok(READONLY.includes('find_files'));
});

test('pengaturan generasi tersimpan dan terbaca lagi', () => {
  const cfg = loadConfig();
  saveGeneration(cfg, { temperature: 0.7, maxTokens: 4096 });
  const again = loadConfig();
  assert.equal(again.temperature, 0.7);
  assert.equal(again.maxTokens, 4096);
  saveGeneration(cfg, { temperature: null, maxTokens: null });
  assert.equal(loadConfig().temperature, null);
});
