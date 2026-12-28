import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home110-'));
const { needsSetup, resolveProvider, applySetup } = await import('../src/setup.mjs');
const { isNewer, checkUpdate } = await import('../src/update.mjs');
const { doctor } = await import('../src/doctor.mjs');
const { parseArgs } = await import('../src/cli/args.mjs');
const { loadConfig } = await import('../src/config.mjs');

test('wizard: provider dari nomor/nama/URL, key wajib', () => {
  assert.equal(resolveProvider('openai'), 'https://api.openai.com/v1');
  assert.match(resolveProvider('2'), /^https:\/\//);
  assert.equal(resolveProvider('https://contoh.ai/v1/'), 'https://contoh.ai/v1');
  assert.throws(() => resolveProvider('bukan-url'), /base URL/);
  const cfg = loadConfig();
  assert.equal(needsSetup(cfg), true);
  assert.throws(() => applySetup(cfg, { provider: 'groq', apiKey: '  ' }), /wajib/);
  applySetup(cfg, { provider: 'groq', apiKey: 'gsk-test', model: 'llama' });
  assert.equal(needsSetup(cfg), false);
  assert.equal(cfg.baseUrl, 'https://api.groq.com/openai/v1');
  assert.equal(loadConfig().apiKey, 'gsk-test');
});

test('cek update: perbandingan versi dan cache', async () => {
  assert.equal(isNewer('1.2.0', '1.1.0'), true);
  assert.equal(isNewer('1.1.0', '1.1.0'), false);
  assert.equal(isNewer('1.0.9', '1.1.0'), false);
  fs.mkdirSync(path.join(process.env.HOME, '.reycode'), { recursive: true });
  fs.writeFileSync(path.join(process.env.HOME, '.reycode', 'update-check.json'),
    JSON.stringify({ at: Date.now(), latest: '9.9.9' }));
  assert.equal(await checkUpdate(), '9.9.9');
});

test('doctor: melaporkan key kosong dan lolos sesudah setup', async () => {
  const cfg = { ...loadConfig(), apiKey: '', workspace: process.cwd(), fallbacks: [] };
  const before = await doctor(cfg, { online: false });
  assert.match(before, /✖ API key/);
  const after = await doctor({ ...cfg, apiKey: 'sk-abc123' }, { online: false });
  assert.match(after, /✔ API key/);
  assert.match(after, /Semua pemeriksaan utama lolos/);
  assert.equal(parseArgs(['doctor']).mode, 'doctor');
});
