import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chat } from '../src/api.mjs';
import { assertPublicUrl, htmlToText, parseSearchResults, webFetch } from '../src/webtool.mjs';
import { needsApproval } from '../src/tools.mjs';

const sse = (lines) => new Response(lines.map((l) => `data: ${l}\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
const base = { baseUrl: 'http://utama/v1', apiKey: 'k1', model: 'm1', retryDelayMs: 1,
  fallbacks: [{ baseUrl: 'http://cadangan/v1', apiKey: 'k2', model: 'm2' }] };

test('fallback jalan saat provider utama 503 terus', async () => {
  const seen = [];
  globalThis.fetch = async (url) => {
    seen.push(url);
    return url.includes('utama') ? new Response('sibuk', { status: 503 })
      : sse(['{"choices":[{"delta":{"content":"dari cadangan"}}]}']);
  };
  let notice = '';
  const msg = await chat(base, [], [], () => {}, undefined, undefined,
    (from, to) => notice = `${from.baseUrl} -> ${to.baseUrl}`);
  assert.equal(msg.content, 'dari cadangan');
  assert.match(notice, /utama.*cadangan/);
  assert.ok(seen.some((u) => u.includes('cadangan')));
});

test('fallback jalan saat key utama ditolak 401', async () => {
  globalThis.fetch = async (url) => url.includes('utama')
    ? new Response('key salah', { status: 401 })
    : sse(['{"choices":[{"delta":{"content":"ok"}}]}']);
  assert.equal((await chat(base, [], [], () => {})).content, 'ok');
});

test('tidak fallback untuk error permintaan 400', async () => {
  let calls = 0;
  globalThis.fetch = async () => { calls++; return new Response('jelek', { status: 400 }); };
  await assert.rejects(chat(base, [], [], () => {}), /API 400/);
  assert.equal(calls, 1);
});

test('tidak fallback bila teks sudah tampil (stream putus di tengah)', async () => {
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    let pulled = 0;
    const stream = new ReadableStream({
      pull(c) {
        if (++pulled === 1) c.enqueue(new TextEncoder().encode('data: {"choices":[{"delta":{"content":"sebagian"}}]}\n'));
        else c.error(new Error('putus'));
      },
    });
    return new Response(stream, { headers: { 'content-type': 'text/event-stream' } });
  };
  let text = '';
  await assert.rejects(chat(base, [], [], (t) => text += t), /putus/);
  assert.equal(text, 'sebagian');
  assert.equal(calls, 1);
});

test('config: fallback tersimpan dan terbaca lagi', async () => {
  process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home8-'));
  const { loadConfig, saveFallbacks, saveProvider } = await import('../src/config.mjs');
  const cfg = loadConfig();
  saveFallbacks(cfg, [{ baseUrl: 'https://api.groq.com/openai/v1/', apiKey: 'rahasia', model: 'llama' }]);
  saveProvider(cfg, { model: 'model-utama' }); // tidak boleh menghapus fallback
  const again = loadConfig();
  assert.equal(again.model, 'model-utama');
  assert.equal(again.fallbacks.length, 1);
  assert.equal(again.fallbacks[0].baseUrl, 'https://api.groq.com/openai/v1');
  assert.equal(again.fallbacks[0].apiKey, 'rahasia');
});

test('SSRF: alamat privat/lokal ditolak, publik lolos', async () => {
  await assert.rejects(assertPublicUrl('http://127.0.0.1/admin'), /privat/);
  await assert.rejects(assertPublicUrl('http://10.0.0.5/'), /privat/);
  await assert.rejects(assertPublicUrl('http://169.254.169.254/latest/meta-data'), /privat/);
  await assert.rejects(assertPublicUrl('http://localhost:4321/'), /lokal/);
  await assert.rejects(assertPublicUrl('file:///etc/passwd'), /http/);
  const fakeDns = async () => [{ address: '192.168.1.10', family: 4 }];
  await assert.rejects(assertPublicUrl('https://contoh.com/', fakeDns), /privat/);
  const okDns = async () => [{ address: '93.184.216.34', family: 4 }];
  assert.equal((await assertPublicUrl('https://contoh.com/', okDns)).host, 'contoh.com');
});

test('web_fetch: HTML jadi teks, redirect ke privat ditolak', async () => {
  const okDns = async () => [{ address: '93.184.216.34', family: 4 }];
  const fetchOk = async () => new Response('<html><head><style>x</style><script>jahat()</script></head><body><h1>Judul</h1><p>Isi &amp; lainnya</p></body></html>',
    { headers: { 'content-type': 'text/html' } });
  const out = await webFetch('https://contoh.com/', fetchOk, okDns);
  assert.match(out, /Judul/);
  assert.match(out, /Isi & lainnya/);
  assert.doesNotMatch(out, /jahat/);
  const fetchRedir = async () => new Response(null, { status: 302, headers: { location: 'http://127.0.0.1/admin' } });
  await assert.rejects(webFetch('https://contoh.com/', fetchRedir, okDns), /privat/);
});

test('parse hasil pencarian + tool web selalu minta izin', async () => {
  const html = '<a class="result__a" href="//duckduckgo.com/l/?uddg=https%3A%2F%2Fexample.com%2Fartikel">Judul Artikel</a>'
    + '<a class="result__snippet">Ringkasan singkat</a>';
  const r = parseSearchResults(html);
  assert.equal(r[0].url, 'https://example.com/artikel');
  assert.equal(r[0].title, 'Judul Artikel');
  assert.equal(await needsApproval({ workspace: os.tmpdir() }, 'web_fetch', { url: 'https://example.com' }), true);
  assert.equal(htmlToText('<p>a</p><p>b</p>'), 'a\nb');
});
