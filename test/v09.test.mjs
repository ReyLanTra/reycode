import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home9-'));
const { gitInfo, gitCommit, suggestCommitMessage } = await import('../src/git.mjs');
const { createCheckpoint, listCheckpoints, restoreCheckpoint } = await import('../src/checkpoint.mjs');
const { detectTestCommand, summarizeUsage, formatCost } = await import('../src/quality.mjs');
const { createAgent } = await import('../src/agent.mjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-v09-'));
const git = (dir, args) => execFileSync('git', args, { cwd: dir }).toString();

test('git: info, saran pesan, commit', async () => {
  const dir = tmp();
  git(dir, ['init', '-q', '-b', 'main']);
  git(dir, ['config', 'user.email', 'tes@example.com']);
  git(dir, ['config', 'user.name', 'Tes']);
  fs.writeFileSync(path.join(dir, 'README.md'), '# halo\n');
  const info = await gitInfo(dir);
  assert.equal(info.branch, 'main');
  assert.equal(info.dirty, true);
  assert.equal(suggestCommitMessage(info.files), 'docs: perbarui dokumentasi');
  const out = await gitCommit(dir, '');
  assert.match(out, /docs: perbarui dokumentasi/);
  assert.equal((await gitInfo(dir)).dirty, false);
  assert.match(await gitCommit(dir, ''), /bersih/);
});

test('checkpoint: restore mengembalikan file dan menghapus yang baru', () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'a.txt'), 'asli');
  fs.mkdirSync(path.join(dir, 'sub'));
  fs.writeFileSync(path.join(dir, 'sub', 'b.txt'), 'tetap');
  fs.writeFileSync(path.join(dir, '.gitignore'), 'abaikan.txt\n');
  fs.writeFileSync(path.join(dir, 'abaikan.txt'), 'rahasia lokal');
  const cp = createCheckpoint(dir, 'tugas contoh');
  assert.ok(cp.id);
  fs.writeFileSync(path.join(dir, 'a.txt'), 'diubah agent');
  fs.writeFileSync(path.join(dir, 'baru.txt'), 'file baru');
  fs.rmSync(path.join(dir, 'sub', 'b.txt'));
  assert.equal(listCheckpoints(dir).length, 1);
  const out = restoreCheckpoint(dir, cp.id);
  assert.match(out, /dipulihkan/);
  assert.equal(fs.readFileSync(path.join(dir, 'a.txt'), 'utf8'), 'asli');
  assert.equal(fs.readFileSync(path.join(dir, 'sub', 'b.txt'), 'utf8'), 'tetap');
  assert.equal(fs.existsSync(path.join(dir, 'baru.txt')), false);
  assert.equal(fs.readFileSync(path.join(dir, 'abaikan.txt'), 'utf8'), 'rahasia lokal');
});

test('deteksi perintah test + ringkasan biaya', () => {
  const dir = tmp();
  assert.equal(detectTestCommand(dir), null);
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({ scripts: { test: 'node --test' } }));
  assert.equal(detectTestCommand(dir), 'npm test');
  const log = [
    { host: 'api.contoh', model: 'm1', prompt_tokens: 1000, completion_tokens: 500, total_tokens: 1500 },
    { host: 'api.contoh', model: 'm1', prompt_tokens: 2000, completion_tokens: 1000, total_tokens: 3000 },
  ];
  const s = summarizeUsage(log, { m1: { input: 2, output: 8 } });
  assert.equal(s.totalTokens, 4500);
  assert.ok(Math.abs(s.cost - (3000 * 2 + 1500 * 8) / 1e6) < 1e-9);
  assert.match(formatCost(log, {}), /harga belum diisi/);
});

test('auto-test: gagal lalu agent dapat satu ronde perbaikan', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(dir, 'package.json'), JSON.stringify({
    name: 'contoh', scripts: { test: 'node -e "process.exit(1)"' },
  }));
  const sse = (obj) => new Response(`data: ${JSON.stringify(obj)}\n`, { headers: { 'content-type': 'text/event-stream' } });
  let calls = 0;
  globalThis.fetch = async (url, opts) => {
    calls++;
    const body = JSON.parse(opts.body);
    const last = body.messages.at(-1);
    if (calls === 1) return sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'write_file', arguments: JSON.stringify({ path: 'x.txt', content: 'isi' }) } }] } }] });
    if (String(last.content).includes('gagal setelah perubahanmu')) {
      return sse({ choices: [{ delta: { content: 'Sudah kuperiksa, test memang sengaja gagal.' } }] });
    }
    return sse({ choices: [{ delta: { content: 'File dibuat.' } }] });
  };
  const agent = createAgent({ baseUrl: 'http://mock/v1', apiKey: 'k', model: 'm', workspace: dir, mode: 'build', fallbacks: [], prices: {} });
  const notices = [], approvals = [];
  await agent.send('buat x.txt', {
    onText: () => {}, onTool: () => {}, onResult: () => {}, onUsage: () => {},
    onNotice: (t) => notices.push(t),
    approve: async (name) => { approvals.push(name); return true; },
  });
  assert.ok(approvals.includes('run_tests'), 'auto-test harus minta izin');
  assert.ok(notices.some((n) => n.includes('Test gagal')), 'kegagalan test diberitahukan');
  assert.equal(fs.readFileSync(path.join(dir, 'x.txt'), 'utf8'), 'isi');
  assert.ok(agent.checkpoints().length >= 1, 'checkpoint dibuat sebelum tugas');
});
