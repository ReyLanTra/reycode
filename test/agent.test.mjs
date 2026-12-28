import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// HOME diarahkan ke folder sementara sebelum agent diimpor,
// supaya config/MCP asli pengguna tidak ikut terbaca saat test.
process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home-'));
const { createAgent, RESPONSE } = await import('../src/agent.mjs');

const sse = (lines) => new Response(lines.map((l) => `data: ${l}\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
const cfg = () => ({ baseUrl: 'http://x/v1', apiKey: 'dummy', model: 'm', workspace: os.tmpdir(), mode: 'build', retryDelayMs: 1 });
const cb = { onText: () => {}, onTool: () => {}, onResult: () => {}, approve: async () => true };

test('agent loop: new_project lalu jawaban akhir', async () => {
  const name = `test-v05-${Date.now()}`;
  let n = 0;
  globalThis.fetch = async () => (++n === 1
    ? sse([`{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"new_project","arguments":"{\\"name\\":\\"${name}\\"}"}}]}}]}`])
    : sse(['{"choices":[{"delta":{"content":"beres"}}]}']));
  const agent = createAgent(cfg());
  let text = '';
  await agent.send('buat proyek', { ...cb, onText: (t) => text += t });
  assert.equal(text, 'beres');
  assert.equal(fs.existsSync(path.join(RESPONSE, name)), true);
  assert.equal(agent.messages.at(-1).content, 'beres');
  fs.rmSync(path.join(RESPONSE, name), { recursive: true, force: true });
});

test('mode plan tidak menawarkan tool tulis', async () => {
  let offered = [];
  globalThis.fetch = async (url, opts) => {
    offered = JSON.parse(opts.body).tools.map((t) => t.function.name);
    return sse(['{"choices":[{"delta":{"content":"rencana"}}]}']);
  };
  const agent = createAgent({ ...cfg(), mode: 'plan' });
  await agent.send('rencanakan', cb);
  assert.ok(offered.includes('read_file'));
  assert.ok(offered.includes('delegate'));
  assert.ok(!offered.includes('write_file'));
  assert.ok(!offered.includes('new_project'));
  assert.ok(!offered.includes('run_command'));
});
