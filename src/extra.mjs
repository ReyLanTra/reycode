import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { HOME } from './config.mjs';

const FILE = path.join(HOME, 'extra.json'), DIR = path.join(HOME, 'sessions');
const json = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const write = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 }); fs.writeFileSync(f, JSON.stringify(v, null, 2), { mode: 0o600 }); fs.chmodSync(f, 0o600); };

export const getExtra = () => ({ persona: '', skills: '', mcp: {}, ...json(FILE, {}) });
export const setExtra = (patch) => write(FILE, { ...getExtra(), ...patch });

// Sesi: format baru {title, messages}; format lama (array) tetap terbaca.
const sessionFile = (id) => path.join(DIR, `${String(id).replace(/[^\w-]/g, '')}.json`);
const readSession = (id) => {
  const raw = json(sessionFile(id), null);
  if (!raw) return null;
  if (Array.isArray(raw)) return { title: '', messages: raw };
  return { title: raw.title || '', messages: raw.messages || [] };
};
export const saveSession = (id, messages, title) => {
  const prev = readSession(id);
  write(sessionFile(id), { title: title ?? prev?.title ?? '', messages });
};
export const loadSession = (id) => readSession(id)?.messages ?? null;
export const renameSession = (id, title) => {
  const s = readSession(id);
  if (!s) return false;
  write(sessionFile(id), { title: String(title).slice(0, 80), messages: s.messages });
  return true;
};
export const deleteSession = (id) => {
  try { fs.unlinkSync(sessionFile(id)); return true; } catch { return false; }
};
const titleOf = (s, id) => s.title || s.messages.find((m) => m.role === 'user')?.content?.split('\n')[0].slice(0, 45) || id;
export const listSessions = (query = '') => {
  try {
    const q = String(query).toLowerCase();
    return fs.readdirSync(DIR).filter((f) => f.endsWith('.json'))
      .map((f) => ({ f, t: fs.statSync(path.join(DIR, f)).mtimeMs })).sort((a, b) => b.t - a.t)
      .map(({ f }) => { const id = f.slice(0, -5); const s = readSession(id); return s && { id, title: titleOf(s, id), messages: s.messages }; })
      .filter(Boolean)
      .filter((s) => !q || s.title.toLowerCase().includes(q)
        || s.messages.some((m) => String(m.content || '').toLowerCase().includes(q)))
      .slice(0, 30)
      .map(({ id, title }) => ({ id, title }));
  } catch { return []; }
};
export function exportSessionMarkdown(id) {
  const s = readSession(id);
  if (!s) return null;
  const lines = [`# ${titleOf(s, id)}`, ''];
  for (const m of s.messages) {
    if (m.role === 'system') continue;
    if (m.role === 'tool') { lines.push('**Tool:**', '', '```', String(m.content).slice(0, 4000), '```', ''); continue; }
    lines.push(m.role === 'user' ? '## Kamu' : '## ReyCode', '', String(m.content || ''), '');
    for (const c of m.tool_calls || []) lines.push(`> Tool: \`${c.function.name}(${c.function.arguments})\``, '');
  }
  return lines.join('\n');
}

// Klien MCP (stdio). Konfigurasi di ~/.reycode/extra.json:
// "mcp": {"nama": {"command": "npx", "args": [...], "env": {...}, "cwd": "..."}}
let cache = null; // {key, tools, status, procs}
function connect({ command, args = [], env = {}, cwd }) {
  // Windows: perintah .cmd (npx dll) butuh shell; argumen dikutip
  // sendiri agar tidak kena peringatan DEP0190 Node.
  const win = process.platform === 'win32';
  const quote = (a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
  const p = win
    ? spawn([command, ...args.map(quote)].join(' '), {
    shell: true,
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...env },
    ...(cwd && { cwd }),
  })
    : spawn(command, args, {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, ...env },
    ...(cwd && { cwd }),
  });
  const wait = new Map();
  let buf = '', n = 0, stderr = '';
  const failAll = (msg) => { for (const [, fn] of wait) fn({ error: { message: msg } }); wait.clear(); };
  p.on('error', (e) => { stderr += e.message; failAll(`MCP gagal start: ${e.message}`); });
  p.on('exit', (code) => { if (wait.size) failAll(`MCP berhenti (kode ${code})${stderr ? `: ${stderr.trim().split('\n').at(-1)}` : ''}`); });
  p.stdin.on('error', () => {});
  p.stderr.on('data', (d) => { stderr = (stderr + d).slice(-2000); });
  p.stdout.on('data', (d) => {
    const lines = (buf + d).split('\n'); buf = lines.pop();
    for (const l of lines) { try { const m = JSON.parse(l); wait.get(m.id)?.(m); } catch { /* bukan JSON */ } }
  });
  p.unref(); p.stdin.unref?.(); p.stdout.unref?.(); p.stderr.unref?.();
  const post = (o) => p.stdin.write(JSON.stringify({ jsonrpc: '2.0', ...o }) + '\n');
  const call = (method, params) => new Promise((ok, no) => {
    const id = ++n, t = setTimeout(() => no(new Error(`MCP timeout${stderr ? `: ${stderr.trim().split('\n').at(-1)}` : ''}`)), 30000);
    wait.set(id, (m) => { clearTimeout(t); wait.delete(id); m.error ? no(new Error(m.error.message)) : ok(m.result); });
    post({ id, method, params });
  });
  return { call, post, proc: p, get stderr() { return stderr; } };
}

export const mcpStatus = () => cache?.status || [];

export async function mcpTools(force = false) {
  const conf = getExtra().mcp || {};
  const key = JSON.stringify(conf);
  if (cache && cache.key === key && !force) return cache.tools;
  if (cache) for (const p of cache.procs) { try { p.kill(); } catch { /* sudah mati */ } }
  const tools = [], status = [], procs = [];
  for (const [name, c] of Object.entries(conf)) {
    try {
      const s = connect(c);
      procs.push(s.proc);
      await s.call('initialize', { protocolVersion: '2024-11-05', capabilities: {}, clientInfo: { name: 'reycode', version: '1.0' } });
      s.post({ method: 'notifications/initialized' });
      const list = (await s.call('tools/list', {})).tools || [];
      for (const t of list) {
        tools.push({ type: 'function', function: { name: `mcp__${name}__${t.name}`.slice(0, 64), description: t.description || t.name, parameters: t.inputSchema || { type: 'object', properties: {} } },
          run: async (a) => ((await s.call('tools/call', { name: t.name, arguments: a })).content || []).map((x) => x.text || `[${x.type}]`).join('\n') });
      }
      status.push({ name, ok: true, tools: list.length });
    } catch (e) {
      status.push({ name, ok: false, error: e.message });
    }
  }
  tools.errors = status.filter((s) => !s.ok);
  cache = { key, tools, status, procs };
  return tools;
}
