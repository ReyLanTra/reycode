import fs from 'node:fs';
import path from 'node:path';

// Deteksi perintah test proyek untuk auto-test setelah edit.
export function detectTestCommand(dir) {
  try {
    const pkg = JSON.parse(fs.readFileSync(path.join(dir, 'package.json'), 'utf8'));
    const t = pkg.scripts?.test;
    if (t && !/no test specified/.test(t)) return 'npm test';
  } catch { /* bukan proyek Node */ }
  const has = (name) => fs.existsSync(path.join(dir, name));
  if (has('go.mod')) return 'go test ./...';
  if (has('Cargo.toml')) return 'cargo test';
  if (has('pytest.ini') || has('pyproject.toml') || has('tests') || has('test')) {
    if (has('pytest.ini') || has('pyproject.toml')) return 'python -m pytest -q';
  }
  try {
    if (/^test:/m.test(fs.readFileSync(path.join(dir, 'Makefile'), 'utf8'))) return 'make test';
  } catch { /* tidak ada Makefile */ }
  return null;
}

// Catatan biaya: harga per 1 juta token diisi pengguna (/price),
// karena harga provider berubah-ubah dan tidak boleh ditebak.
export function summarizeUsage(log, prices = {}) {
  const byModel = new Map();
  for (const u of log) {
    const key = `${u.host || '?'} · ${u.model || '?'}`;
    const row = byModel.get(key) || { model: u.model, host: u.host, input: 0, output: 0, total: 0, calls: 0 };
    row.input += u.prompt_tokens || 0;
    row.output += u.completion_tokens || 0;
    row.total += u.total_tokens || (u.prompt_tokens || 0) + (u.completion_tokens || 0);
    row.calls++;
    byModel.set(key, row);
  }
  let cost = 0, priced = true;
  const rows = [...byModel.values()].map((r) => {
    const p = prices[r.model];
    const c = p ? (r.input * (p.input || 0) + r.output * (p.output || 0)) / 1e6 : null;
    if (c === null) priced = false; else cost += c;
    return { ...r, cost: c };
  });
  return { rows, totalTokens: rows.reduce((s, r) => s + r.total, 0), cost: priced && rows.length ? cost : null };
}

export function formatCost(log, prices = {}) {
  const s = summarizeUsage(log, prices);
  if (!s.rows.length) return 'Belum ada pemakaian token di sesi ini (provider mungkin tidak melaporkan usage).';
  const lines = s.rows.map((r) =>
    `${r.host} · ${r.model}: ${r.calls} panggilan, ${r.input} masuk + ${r.output} keluar = ${r.total} token`
    + (r.cost !== null ? `, estimasi $${r.cost.toFixed(4)}` : ', harga belum diisi (/price set <model> <masuk> <keluar>)'));
  lines.push(`Total: ${s.totalTokens} token${s.cost !== null ? `, estimasi $${s.cost.toFixed(4)}` : ''}`);
  return lines.join('\n');
}
