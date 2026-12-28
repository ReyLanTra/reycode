import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createEditor } from '../src/cli/input.mjs';
import { stringWidth } from '../src/cli/ui.mjs';

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home7-'));
const extra = await import('../src/extra.mjs');

test('editor: sisip di tengah, kursor, hapus kata', () => {
  const e = createEditor();
  e.insert('halo dunia');
  e.wordLeft();
  e.insert('ReyCode ');
  assert.equal(e.text, 'halo ReyCode dunia');
  e.home();
  e.del();
  assert.equal(e.text, 'alo ReyCode dunia');
  e.end();
  e.deleteWord();
  assert.equal(e.text, 'alo ReyCode ');
});

test('editor: riwayat panah atas/bawah dengan draft', () => {
  const e = createEditor();
  e.insert('pertama'); e.submit();
  e.insert('kedua'); e.submit();
  e.insert('draft');
  e.up(); assert.equal(e.text, 'kedua');
  e.up(); assert.equal(e.text, 'pertama');
  e.down(); assert.equal(e.text, 'kedua');
  e.down(); assert.equal(e.text, 'draft');
});

test('editor: multi-baris, panah atas pindah baris dulu', () => {
  const e = createEditor(['lama']);
  e.insert('baris satu\nbaris dua');
  e.up();
  assert.equal(e.cursor, 9); // kolom sama di baris pertama
  e.up();
  assert.equal(e.text, 'lama'); // baru riwayat
});

test('lebar Unicode: CJK/emoji 2, gabungan 0', () => {
  assert.equal(stringWidth('abc'), 3);
  assert.equal(stringWidth('你好'), 4);
  assert.equal(stringWidth('a🔥b'), 4);
  assert.equal(stringWidth('é'), 1);
});

test('sesi: simpan, cari, ganti nama, ekspor, hapus, format lama terbaca', () => {
  const msgs = [
    { role: 'system', content: 's' },
    { role: 'user', content: 'bikin website kopi' },
    { role: 'assistant', content: 'siap' },
  ];
  extra.saveSession('sesi1', msgs);
  extra.saveSession('sesi2', [{ role: 'system', content: 's' }, { role: 'user', content: 'hal lain' }]);
  assert.equal(extra.listSessions('kopi').length, 1);
  assert.equal(extra.listSessions().length, 2);
  assert.equal(extra.renameSession('sesi1', 'Website Kopi'), true);
  assert.equal(extra.listSessions('Website')[0].id, 'sesi1');
  const md = extra.exportSessionMarkdown('sesi1');
  assert.match(md, /# Website Kopi/);
  assert.match(md, /## Kamu\n\nbikin website kopi/);
  // format lama (array polos) tetap terbaca
  const dir = path.join(process.env.HOME, '.reycode', 'sessions');
  fs.writeFileSync(path.join(dir, 'lama.json'), JSON.stringify(msgs));
  assert.equal(extra.loadSession('lama').length, 3);
  assert.equal(extra.deleteSession('sesi2'), true);
  assert.equal(extra.loadSession('sesi2'), null);
});

test('MCP: env/cwd diteruskan, reload membaca config baru, error terlihat', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-mcp-'));
  const server = path.join(dir, 'server.mjs');
  fs.writeFileSync(server, `
import readline from 'node:readline';
const rl = readline.createInterface({ input: process.stdin });
rl.on('line', (l) => {
  const m = JSON.parse(l);
  if (!m.id) return;
  const reply = (result) => console.log(JSON.stringify({ jsonrpc: '2.0', id: m.id, result }));
  if (m.method === 'initialize') reply({ protocolVersion: '2024-11-05', capabilities: {}, serverInfo: { name: 'palsu', version: '1' } });
  else if (m.method === 'tools/list') reply({ tools: [{ name: 'sapa', description: process.env.SAPA + '@' + process.cwd(), inputSchema: { type: 'object', properties: {} } }] });
  else if (m.method === 'tools/call') reply({ content: [{ type: 'text', text: 'halo dari MCP' }] });
});
`);
  extra.setExtra({ mcp: { palsu: { command: 'node', args: [server], env: { SAPA: 'hai' }, cwd: dir }, rusak: { command: 'perintah-yang-tidak-ada-xyz', args: [] } } });
  const tools = await extra.mcpTools(true);
  const sapa = tools.find((t) => t.function.name === 'mcp__palsu__sapa');
  assert.ok(sapa, 'tool MCP harus ada');
  assert.match(sapa.function.description, new RegExp(`hai@${dir.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  assert.equal(await sapa.run({}), 'halo dari MCP');
  const st = extra.mcpStatus();
  assert.equal(st.find((x) => x.name === 'palsu').ok, true);
  assert.equal(st.find((x) => x.name === 'rusak').ok, false);
  assert.equal(tools.errors.length, 1);
  // ubah config -> mcpTools() tanpa force harus reload sendiri
  extra.setExtra({ mcp: {} });
  assert.equal((await extra.mcpTools()).length, 0);
});
