import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { HOME } from './config.mjs';
import { getExtra } from './extra.mjs';
import { loadHooks } from './hooks.mjs';
import { checkUpdate, updateNotice } from './update.mjs';
import { VERSION } from './version.mjs';
import { isTermux, termuxHints } from './platform.mjs';

// Pemeriksaan kesehatan instalasi: /doctor atau `reycode doctor`.
const ok = (label, detail = '') => `✔ ${label}${detail ? ` — ${detail}` : ''}`;
const bad = (label, fix) => `✖ ${label} — ${fix}`;
const warn = (label, detail) => `△ ${label} — ${detail}`;

const run = (cmd, args) => new Promise((resolve) => {
  execFile(cmd, args, { timeout: 5000 }, (err, out) => resolve(err ? null : out.trim()));
});

export async function doctor(cfg, { online = true } = {}) {
  const lines = [`ReyCode ${VERSION} · doctor`, ''];
  const major = Number(process.versions.node.split('.')[0]);
  lines.push(major >= 18 ? ok('Node.js', process.versions.node) : bad('Node.js', `${process.versions.node}, butuh ≥18`));
  lines.push(ok('Platform', `${process.platform} ${process.arch}${isTermux() ? ' · Termux' : ''}`));

  try {
    fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
    const probe = path.join(HOME, '.doctor-probe');
    fs.writeFileSync(probe, 'ok'); fs.unlinkSync(probe);
    lines.push(ok('Folder config', HOME));
  } catch (e) { lines.push(bad('Folder config', `${HOME} tidak bisa ditulis: ${e.message}`)); }

  if (!cfg.apiKey) lines.push(bad('API key', 'belum diisi, jalankan ReyCode dan ikuti wizard awal'));
  else lines.push(ok('API key', `terisi (${cfg.apiKey.slice(0, 3)}…${cfg.apiKey.slice(-2)})`));
  lines.push(ok('Provider', cfg.baseUrl));
  lines.push(ok('Model', cfg.model));
  if (cfg.fallbacks?.length) lines.push(ok('Fallback', `${cfg.fallbacks.length} provider cadangan`));
  if (cfg.profile) lines.push(ok('Profil aktif', cfg.profile));

  if (online && cfg.apiKey) {
    try {
      const res = await fetch(`${cfg.baseUrl.replace(/\/$/, '')}/models`, {
        headers: { authorization: `Bearer ${cfg.apiKey}` },
        signal: AbortSignal.timeout(6000),
      });
      if (res.ok) {
        const data = await res.json();
        const ids = (data.data || []).map((m) => m.id);
        lines.push(ok('Provider terjangkau', `${ids.length} model`));
        if (ids.length && !ids.includes(cfg.model)) {
          lines.push(warn('Model tidak ada di daftar provider', `${cfg.model} mungkin tetap jalan, atau pilih dari /model`));
        }
      } else if (res.status === 401 || res.status === 403) {
        lines.push(bad('Provider menolak API key', `HTTP ${res.status}, periksa key di /provider`));
      } else lines.push(warn('Provider menjawab tidak biasa', `HTTP ${res.status} di /models`));
    } catch (e) { lines.push(warn('Provider tidak terjangkau', e.message.slice(0, 90))); }
  }

  const mcp = Object.keys(getExtra().mcp || {});
  lines.push(mcp.length ? ok('MCP', mcp.join(', ')) : warn('MCP', 'tidak ada server terkonfigurasi'));
  try {
    const hooks = loadHooks();
    const n = Object.values(hooks).flat().length;
    lines.push(n ? ok('Hooks', `${n} hook aktif`) : warn('Hooks', 'belum ada (~/.reycode/hooks.json)'));
  } catch { lines.push(bad('Hooks', 'hooks.json tidak valid')); }

  try {
    fs.accessSync(cfg.workspace, fs.constants.W_OK);
    lines.push(ok('Folder kerja', cfg.workspace));
  } catch { lines.push(bad('Folder kerja', `${cfg.workspace} tidak bisa ditulis`)); }

  const git = await run('git', ['--version']);
  if (isTermux()) termuxHints({ hasGit: Boolean(git) }).forEach((h) => lines.push(warn('Termux', h)));
  lines.push(git ? ok('Git', git.replace('git version ', '')) : warn('Git', 'tidak ditemukan, fitur git mati'));

  if (online) lines.push(ok('Update', updateNotice(await checkUpdate())));
  const fails = lines.filter((l) => l.startsWith('✖')).length;
  lines.push('', fails ? `${fails} masalah perlu diperbaiki.` : 'Semua pemeriksaan utama lolos.');
  return lines.join('\n');
}
