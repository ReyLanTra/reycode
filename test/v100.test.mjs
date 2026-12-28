import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

process.env.HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-home100-'));
const { runHooks, formatHooks } = await import('../src/hooks.mjs');
const { loadConfig, saveProfile, applyProfile, listProfiles, deleteProfile } = await import('../src/config.mjs');
const { parseArgs } = await import('../src/cli/args.mjs');
const { createAgent } = await import('../src/agent.mjs');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'reycode-v100-'));

test('hooks: preTool memblokir, postTool jalan, env terisi', async () => {
  const dir = tmp();
  fs.mkdirSync(path.join(process.env.HOME, '.reycode'), { recursive: true });
  fs.writeFileSync(path.join(process.env.HOME, '.reycode', 'hooks.json'), JSON.stringify({
    preTool: [{ match: 'delete_file', command: 'node -e "console.log(\'jangan hapus\');process.exit(1)"' }],
    postTool: [{ match: 'write_file', command: 'node -e "require(\'fs\').appendFileSync(\'hook.log\',\'sesudah \'+process.env.REYCODE_TOOL+\' \'+process.env.REYCODE_PATH)"' }],
  }));
  assert.match(formatHooks(), /preTool \[delete_file\]/);
  const blocked = await runHooks('preTool', { tool: 'delete_file', args: { path: 'x' }, cwd: dir });
  assert.equal(blocked.blocked, true);
  assert.match(blocked.message, /jangan hapus/);
  const ok = await runHooks('preTool', { tool: 'write_file', args: { path: 'a.txt' }, cwd: dir });
  assert.equal(ok.blocked, false);
  await runHooks('postTool', { tool: 'write_file', args: { path: 'a.txt' }, result: 'ok', cwd: dir });
  assert.match(fs.readFileSync(path.join(dir, 'hook.log'), 'utf8'), /sesudah write_file a\.txt/);
});

test('profil: simpan, pakai, daftar, hapus, --profile', () => {
  const cfg = loadConfig();
  cfg.model = 'model-kerja'; cfg.mode = 'plan';
  saveProfile(cfg, 'kerja');
  cfg.model = 'model-lain'; cfg.mode = 'build';
  applyProfile(cfg, 'kerja');
  assert.equal(cfg.model, 'model-kerja');
  assert.equal(cfg.mode, 'plan');
  assert.deepEqual(listProfiles(), ['kerja']);
  assert.equal(loadConfig('kerja').model, 'model-kerja');
  assert.equal(parseArgs(['--profile', 'kerja', 'cli']).profile, 'kerja');
  assert.equal(parseArgs(['web', '--profile=kerja']).profile, 'kerja');
  assert.equal(deleteProfile('kerja'), true);
  assert.throws(() => applyProfile(cfg, 'kerja'), /tidak ditemukan/);
});

test('agent: hook preTool benar-benar memblokir tool', async () => {
  const dir = tmp();
  fs.writeFileSync(path.join(process.env.HOME, '.reycode', 'hooks.json'), JSON.stringify({
    preTool: [{ match: 'write_file', command: 'node -e "process.exit(1)"' }],
  }));
  const sse = (obj) => new Response(`data: ${JSON.stringify(obj)}\n`, { headers: { 'content-type': 'text/event-stream' } });
  let calls = 0;
  globalThis.fetch = async () => {
    calls++;
    if (calls === 1) return sse({ choices: [{ delta: { tool_calls: [{ index: 0, id: 'c1', function: { name: 'write_file', arguments: JSON.stringify({ path: 'x.txt', content: 'isi' }) } }] } }] });
    return sse({ choices: [{ delta: { content: 'Diblokir hook.' } }] });
  };
  const agent = createAgent({ baseUrl: 'http://mock/v1', apiKey: 'k', model: 'm', workspace: dir, mode: 'build', fallbacks: [], prices: {}, policies: [] });
  await agent.send('buat x.txt', {
    onText: () => {}, onTool: () => {}, onResult: () => {}, onUsage: () => {}, onNotice: () => {},
    approve: async () => true,
  });
  assert.equal(fs.existsSync(path.join(dir, 'x.txt')), false);
  assert.match(agent.messages.find((m) => m.role === 'tool').content, /Diblokir hook/);
});
