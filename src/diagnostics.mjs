import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';

// Diagnostik pasca-edit: jalankan pemeriksa yang sudah ada di proyek
// (tsc/eslint lokal, node --check) dan kembalikan errornya agar agent
// bisa memperbaiki sendiri. Tidak memasang apa pun.
const run = (cmd, args, cwd) => new Promise((resolve) => {
  execFile(cmd, args, { cwd, timeout: 60000, maxBuffer: 1024 * 1024 },
    (err, out, errOut) => resolve({ ok: !err, out: `${out || ''}${errOut || ''}`.trim() }));
});

const bin = (dir, name) => {
  const p = path.join(dir, 'node_modules', '.bin', process.platform === 'win32' ? `${name}.cmd` : name);
  return fs.existsSync(p) ? p : null;
};

export async function runDiagnostics(dir, changedFiles = []) {
  const problems = [];
  const jsFiles = changedFiles.filter((f) => /\.(mjs|cjs|js)$/.test(f));
  for (const f of jsFiles.slice(0, 10)) {
    const r = await run(process.execPath, ['--check', f], dir);
    if (!r.ok) problems.push(`node --check ${path.relative(dir, f)}:\n${r.out.slice(0, 1500)}`);
  }
  const tsc = bin(dir, 'tsc');
  if (tsc && fs.existsSync(path.join(dir, 'tsconfig.json'))) {
    const r = await run(tsc, ['--noEmit'], dir);
    if (!r.ok) problems.push(`tsc --noEmit:\n${r.out.slice(0, 4000)}`);
  }
  const eslint = bin(dir, 'eslint');
  const lintFiles = changedFiles.filter((f) => /\.(mjs|cjs|js|ts|tsx|jsx)$/.test(f));
  if (eslint && lintFiles.length) {
    const r = await run(eslint, lintFiles.slice(0, 20), dir);
    if (!r.ok) problems.push(`eslint:\n${r.out.slice(0, 4000)}`);
  }
  return problems;
}

export const diagnosticsEnabled = (cfg) =>
  cfg.diagnostics !== 'off' && process.env.REYCODE_DIAGNOSTICS !== 'off';
