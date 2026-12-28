import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { parseIgnore } from '../src/ignore.mjs';
import { diffLines } from '../src/diff.mjs';
import { planCompaction, estimateTokens } from '../src/compact.mjs';
import { createHistory, runTool } from '../src/tools.mjs';

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home6-'));
const { createAgent } = await import('../src/agent.mjs');
const sse = (lines) => new Response(lines.map((l) => `data: ${l}\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-ws-'));

test('gitignore: pola umum, negasi, folder', () => {
  const ig = parseIgnore('dist/\n*.log\n!important.log\n/build\n.env\n');
  assert.equal(ig('dist/app.js'), true);
  assert.equal(ig('x/y.log'), true);
  assert.equal(ig('important.log'), false);
  assert.equal(ig('build/out.js'), true);
  assert.equal(ig('src/build/out.js'), false);
  assert.equal(ig('node_modules/pkg/index.js'), true);
  assert.equal(ig('src/index.js'), false);
});

test('diff menampilkan tambah/hapus dengan konteks', () => {
  const d = diffLines('satu\ndua\ntiga', 'satu\nDUA\ntiga', 'a.txt');
  assert.match(d, /- dua/);
  assert.match(d, /\+ DUA/);
  assert.match(diffLines(null, 'baru', 'b.txt'), /file baru/);
  assert.match(diffLines('x', null, 'b.txt'), /dihapus/);
});

test('history: undo lalu redo, dan terisolasi antar sesi', async () => {
  const dir = tmp();
  const h1 = createHistory(), h2 = createHistory();
  const cfg = { workspace: dir, mode: 'build', history: h1 };
  await runTool(cfg, 'write_file', { path: 'a.txt', content: 'v1' });
  await runTool(cfg, 'write_file', { path: 'a.txt', content: 'v2' });
  assert.equal(await h2.undo(), 'Tidak ada yang bisa di-undo');
  await h1.undo();
  assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'v1');
  await h1.redo();
  assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'v2');
});

test('list_dir dan search menghormati .gitignore', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, '.gitignore'), 'dist/\n*.log\n');
  fs.mkdirSync(path.join(dir, 'dist'));
  fs.writeFileSync(path.join(dir, 'dist', 'x.js'), 'rahasia-build');
  fs.writeFileSync(path.join(dir, 'a.log'), 'rahasia-build');
  fs.writeFileSync(path.join(dir, 'main.js'), 'halo');
  const cfg = { workspace: dir, mode: 'build' };
  const list = await runTool(cfg, 'list_dir', { path: '.' });
  assert.match(list, /main\.js/);
  assert.doesNotMatch(list, /dist|a\.log/);
  assert.equal(await runTool(cfg, 'search', { path: '.', query: 'rahasia-build' }), 'Tidak ditemukan');
});

test('agent mengedit folder pengguna dengan diff ke approval + AGENTS.md terbaca', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'AGENTS.md'), 'Selalu pakai bahasa Indonesia.');
  fs.writeFileSync(path.join(dir, 'app.js'), 'const x = 1;\n');
  let systemSeen = '', previewSeen = null, n = 0;
  globalThis.fetch = async (url, opts) => {
    systemSeen = JSON.parse(opts.body).messages[0].content;
    return (++n === 1
      ? sse(['{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"edit_file","arguments":"{\\"path\\":\\"app.js\\",\\"old\\":\\"const x = 1\\",\\"new\\":\\"const x = 2\\"}"}}]}}]}'])
      : sse(['{"choices":[{"delta":{"content":"beres"}}]}']));
  };
  const agent = createAgent({ baseUrl: 'http://x/v1', apiKey: 'd', model: 'm', workspace: dir, mode: 'build', retryDelayMs: 1 });
  await agent.send('ubah x jadi 2', {
    onText: () => {}, onTool: () => {}, onResult: () => {},
    approve: async (name, args, preview) => { previewSeen = preview; return true; },
  });
  assert.match(systemSeen, /Selalu pakai bahasa Indonesia/);
  assert.match(systemSeen, /app\.js/);
  assert.match(previewSeen, /- const x = 1/);
  assert.match(previewSeen, /\+ const x = 2/);
  assert.equal(fs.readFileSync(path.join(dir, 'app.js'), 'utf8'), 'const x = 2;\n');
  await agent.undo();
  assert.equal(fs.readFileSync(path.join(dir, 'app.js'), 'utf8'), 'const x = 1;\n');
});

test('agent menolak menulis keluar folder aktif', async () => {
  const dir = tmp();
  let result = '', n = 0;
  globalThis.fetch = async () => (++n === 1
    ? sse(['{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"write_file","arguments":"{\\"path\\":\\"../evil.txt\\",\\"content\\":\\"x\\"}"}}]}}]}'])
    : sse(['{"choices":[{"delta":{"content":"ok"}}]}']));
  const agent = createAgent({ baseUrl: 'http://x/v1', apiKey: 'd', model: 'm', workspace: dir, mode: 'build', retryDelayMs: 1 });
  await agent.send('tulis keluar', { onText: () => {}, onTool: () => {}, onResult: (r) => result = r, approve: async () => true });
  assert.match(result, /hanya di dalam folder aktif/);
});

test('compaction merencanakan potongan di batas pesan user', () => {
  const msgs = [{ role: 'system', content: 's' }];
  for (let i = 0; i < 20; i++) msgs.push({ role: i % 2 ? 'assistant' : 'user', content: 'x'.repeat(500) });
  const plan = planCompaction(msgs, 1000);
  assert.ok(plan);
  assert.equal(plan.tail[0].role, 'user');
  assert.ok(estimateTokens(msgs) > 1000);
  assert.equal(planCompaction(msgs.slice(0, 4), 100000), null);
});

test('compaction otomatis berjalan saat konteks melewati batas', async () => {
  const dir = tmp();
  let calls = 0, notice = '';
  globalThis.fetch = async (url, opts) => {
    calls++;
    const body = JSON.parse(opts.body);
    if (body.messages[0].content.includes('Ringkas percakapan')) {
      return sse(['{"choices":[{"delta":{"content":"ringkasan lama"}}]}']);
    }
    return sse(['{"choices":[{"delta":{"content":"jawaban"}}]}']);
  };
  const agent = createAgent({ baseUrl: 'http://x/v1', apiKey: 'd', model: 'm', workspace: dir, mode: 'build', retryDelayMs: 1, contextLimit: 500 });
  const saved = [{ role: 'system', content: 'lama' }];
  for (let i = 0; i < 16; i++) saved.push({ role: i % 2 ? 'assistant' : 'user', content: 'cerita '.repeat(80) });
  agent.load(saved);
  await agent.send('lanjut', {
    onText: () => {}, onTool: () => {}, onResult: () => {}, approve: async () => true,
    onNotice: (t) => notice = t,
  });
  assert.equal(calls, 2); // 1x ringkas + 1x jawab
  assert.match(notice, /diringkas/);
  assert.ok(agent.messages.some((m) => String(m.content).includes('ringkasan lama')));
});
