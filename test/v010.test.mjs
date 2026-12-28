import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home10-'));
const { matchPolicy, parsePolicy, globMatch } = await import('../src/policy.mjs');
const { scanSecrets } = await import('../src/secrets.mjs');
const { imageDataUrl, validDataUrl } = await import('../src/image.mjs');
const { needsApproval } = await import('../src/tools.mjs');
const { createAgent } = await import('../src/agent.mjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-v010-'));
const PNG_1PX = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8Xw8AAwMCAO+ip1sAAAAASUVORK5CYII=', 'base64');

test('policy: allow/deny, deny menang, glob path dan perintah', async () => {
  const policies = [
    parsePolicy('allow edit_file src/**'),
    parsePolicy('allow run_command npm test*'),
    parsePolicy('deny run_command rm *'),
    parsePolicy('allow run_command rm *'),
  ];
  assert.equal(matchPolicy(policies, 'edit_file', { path: 'src/app.js' }), 'allow');
  assert.equal(matchPolicy(policies, 'edit_file', { path: 'README.md' }), null);
  assert.equal(matchPolicy(policies, 'run_command', { command: 'npm test --silent' }), 'allow');
  assert.equal(matchPolicy(policies, 'run_command', { command: 'rm -rf /' }), 'deny');
  assert.equal(globMatch('src/*.js', 'src/sub/app.js'), false);
  assert.equal(await needsApproval({ workspace: tmp(), policies }, 'edit_file', { path: 'src/app.js' }), false);
  assert.throws(() => parsePolicy('boleh edit_file'), /Format/);
});

test('pemindai rahasia: pola terdeteksi, nilai tersamar', () => {
  const found = scanSecrets('key saya sk-abcdefghijklmnop1234 dan ghp_abcdefghijklmnopqrstuvwxyz0123456789');
  assert.equal(found.length, 2);
  assert.ok(!JSON.stringify(found).includes('abcdefghijklmnop'));
  assert.equal(scanSecrets('tidak ada rahasia di sini, cuma kata token biasa').length, 0);
  assert.equal(scanSecrets('api_key = "supersecretvalue123"')[0].type, 'Kredensial di teks');
});

test('vision: validasi magic bytes dan data URL', () => {
  const url = imageDataUrl(PNG_1PX);
  assert.ok(url.startsWith('data:image/png;base64,'));
  assert.equal(validDataUrl(url), true);
  assert.equal(validDataUrl('data:image/png;base64,AAAA'), false);
  assert.throws(() => imageDataUrl(Buffer.from('bukan gambar')), /tidak didukung/);
});

test('delegate_many paralel + vision terkirim + rahasia ditolak pengguna', async () => {
  const dir = tmp();
  const sse = (obj) => new Response(`data: ${JSON.stringify(obj)}\n`, { headers: { 'content-type': 'text/event-stream' } });
  let inFlight = 0, maxInFlight = 0, sawImage = false;
  globalThis.fetch = async (url, opts) => {
    const body = JSON.parse(opts.body);
    const sys = body.messages[0].content;
    if (JSON.stringify(body.messages).includes('image_url')) sawImage = true;
    if (sys.includes('Sub-agent')) {
      inFlight++; maxInFlight = Math.max(maxInFlight, inFlight);
      await new Promise((r) => setTimeout(r, 60));
      inFlight--;
      return sse({ choices: [{ delta: { content: `temuan: ${body.messages.at(-1).content}` } }] });
    }
    const last = body.messages.at(-1);
    if (last.role === 'tool') return sse({ choices: [{ delta: { content: 'Gabungan selesai.' } }] });
    return sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'd1', function: { name: 'delegate_many', arguments: JSON.stringify({ tasks: 'riset A\n---\nriset B\n---\nriset C' }) } }] } }] });
  };
  const agent = createAgent({ baseUrl: 'http://mock/v1', apiKey: 'k', model: 'm', workspace: dir, mode: 'build', fallbacks: [], prices: {}, policies: [] });
  let text = '';
  await agent.send('riset tiga hal, lihat gambar ini', {
    images: [imageDataUrl(PNG_1PX)],
    onText: (t) => text += t, onTool: () => {}, onResult: () => {}, onUsage: () => {}, onNotice: () => {},
    approve: async () => true,
  });
  assert.equal(maxInFlight, 3, 'tiga sub-agent harus jalan bersamaan');
  assert.equal(sawImage, true);
  assert.match(text, /Gabungan selesai/);
  const toolMsg = agent.messages.find((m) => m.role === 'tool');
  assert.match(toolMsg.content, /Sub-agent 1/);
  assert.match(toolMsg.content, /Sub-agent 3/);

  // rahasia di pesan pengguna + ditolak = tidak terkirim
  let fetched = false;
  globalThis.fetch = async () => { fetched = true; return sse({ choices: [{ delta: { content: 'x' } }] }); };
  await assert.rejects(agent.send('ini key sk-abcdefghijklmnop1234 tolong simpan', {
    onText: () => {}, onTool: () => {}, onResult: () => {}, onUsage: () => {}, onNotice: () => {},
    approve: async (name) => name !== 'send_secrets',
  }), /pola rahasia/);
  assert.equal(fetched, false);
});
