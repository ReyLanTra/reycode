import fs from 'node:fs';
import path from 'node:path';
import { exec } from 'node:child_process';
import { HOME } from './config.mjs';
import { globMatch } from './policy.mjs';

// Hooks plugin: perintah pengguna dari ~/.reycode/hooks.json yang jalan
// sebelum/sesudah tool. Contoh:
// {
//   "preTool":  [{ "match": "edit_file", "command": "npm run lint --silent" }],
//   "postTool": [{ "match": "write_file", "command": "npx prettier --write $REYCODE_PATH" }],
//   "onStart":  [{ "command": "echo mulai" }],
//   "onEnd":    [{ "command": "echo selesai" }]
// }
// Variabel lingkungan: REYCODE_TOOL, REYCODE_ARGS_JSON, REYCODE_PATH,
// REYCODE_RESULT (postTool). preTool yang exit bukan 0 memblokir tool.
// Hooks hanya dari config pengguna sendiri, tidak pernah dari proyek.
const FILE = path.join(HOME, 'hooks.json');

export function loadHooks() {
  try {
    const data = JSON.parse(fs.readFileSync(FILE, 'utf8'));
    const clean = (list) => (Array.isArray(list) ? list : [])
      .filter((h) => h && typeof h.command === 'string' && h.command.trim())
      .map((h) => ({ match: h.match || '*', command: h.command }));
    return { preTool: clean(data.preTool), postTool: clean(data.postTool), onStart: clean(data.onStart), onEnd: clean(data.onEnd) };
  } catch { return { preTool: [], postTool: [], onStart: [], onEnd: [] }; }
}

export function formatHooks(hooks = loadHooks()) {
  const lines = [];
  for (const [event, list] of Object.entries(hooks)) {
    for (const h of list) lines.push(`${event} [${h.match}] ${h.command}`);
  }
  return lines.length ? lines.join('\n') : 'Belum ada hooks. Buat ~/.reycode/hooks.json, contoh di README.';
}

const runOne = (command, cwd, env) => new Promise((resolve) => {
  exec(command, { cwd, timeout: 30_000, maxBuffer: 1e6, env: { ...process.env, ...env } },
    (err, out, errOut) => resolve({ ok: !err, out: `${out || ''}${errOut || ''}`.trim() }));
});

export async function runHooks(event, { tool = '', args = {}, result = '', cwd }) {
  const hooks = loadHooks()[event] || [];
  const outputs = [];
  for (const h of hooks) {
    if (tool && h.match !== '*' && !globMatch(h.match, tool)) continue;
    const r = await runOne(h.command, cwd, {
      REYCODE_EVENT: event,
      REYCODE_TOOL: tool,
      REYCODE_ARGS_JSON: JSON.stringify(args),
      REYCODE_PATH: args.path || '',
      REYCODE_RESULT: String(result).slice(0, 4000),
    });
    if (r.out) outputs.push(r.out);
    if (!r.ok && event === 'preTool') {
      return { blocked: true, message: `Diblokir hook preTool "${h.command}"${r.out ? `: ${r.out.slice(0, 300)}` : ''}`, outputs };
    }
    if (!r.ok) outputs.push(`(hook ${event} gagal: ${h.command})`);
  }
  return { blocked: false, outputs };
}
