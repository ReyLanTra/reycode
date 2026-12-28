import { test } from 'node:test';
import assert from 'node:assert/strict';
import { chat } from '../src/api.mjs';

const cfg = { baseUrl: 'http://x/v1', apiKey: 'dummy', model: 'm', retryDelayMs: 1 };
const sse = (lines) => new Response(lines.map((l) => `data: ${l}\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });

test('streaming teks + tool-call per potongan + usage', async () => {
  globalThis.fetch = async () => sse([
    '{"choices":[{"delta":{"content":"halo "}}]}',
    '{"choices":[{"delta":{"tool_calls":[{"index":0,"id":"c1","function":{"name":"read_","arguments":"{\\"path\\":"}}]}}]}',
    '{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"file","arguments":"\\"a.txt\\"}"}}]}}]}',
    '{"choices":[],"usage":{"total_tokens":42}}',
    '[DONE]',
  ]);
  let text = '', usage;
  const msg = await chat(cfg, [], [], (t) => text += t, undefined, (u) => usage = u);
  assert.equal(text, 'halo ');
  assert.equal(msg.tool_calls[0].function.name, 'read_file');
  assert.equal(msg.tool_calls[0].function.arguments, '{"path":"a.txt"}');
  assert.equal(usage.total_tokens, 42);
});

test('nama tool yang diulang penuh tiap potongan tidak dobel', async () => {
  globalThis.fetch = async () => sse([
    '{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"read_file","arguments":"{}"}}]}}]}',
    '{"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"read_file","arguments":""}}]}}]}',
  ]);
  const msg = await chat(cfg, [], [], () => {});
  assert.equal(msg.tool_calls[0].function.name, 'read_file');
});

test('retry pada 503 lalu berhasil', async () => {
  let n = 0;
  globalThis.fetch = async () => (++n === 1
    ? new Response('sibuk', { status: 503 })
    : sse(['{"choices":[{"delta":{"content":"ok"}}]}']));
  const msg = await chat(cfg, [], [], () => {});
  assert.equal(msg.content, 'ok');
  assert.equal(n, 2);
});

test('tidak retry pada 401', async () => {
  let n = 0;
  globalThis.fetch = async () => { n++; return new Response('key salah', { status: 401 }); };
  await assert.rejects(chat(cfg, [], [], () => {}), /API 401/);
  assert.equal(n, 1);
});

test('timeout bila API tidak merespons', async () => {
  globalThis.fetch = (url, opts) => new Promise((_, no) => {
    opts.signal.addEventListener('abort', () => no(opts.signal.reason), { once: true });
  });
  await assert.rejects(chat({ ...cfg, timeoutMs: 30 }, [], [], () => {}), /tidak merespons/);
});

test('respons JSON non-stream', async () => {
  globalThis.fetch = async () => Response.json({ choices: [{ message: { role: 'assistant', content: 'json' } }], usage: { total_tokens: 7 } });
  let text = '';
  const msg = await chat(cfg, [], [], (t) => text += t);
  assert.equal(text, 'json');
  assert.equal(msg.usage.total_tokens, 7);
});
