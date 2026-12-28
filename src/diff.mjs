// Diff baris sederhana (LCS) untuk preview sebelum edit disetujui.
// File besar dipotong tampilannya dengan penanda jelas, bukan diam-diam.
const MAX_LINES = 400;

export function diffLines(oldText, newText, label = 'file') {
  const a = oldText === null ? [] : String(oldText).split('\n');
  const b = newText === null ? [] : String(newText).split('\n');
  if (a.join('\n') === b.join('\n')) return `(tidak ada perubahan isi: ${label})`;
  const head = oldText === null ? `+++ ${label} (file baru)` : newText === null ? `--- ${label} (dihapus)` : `--- ${label}\n+++ ${label}`;
  if (a.length > 2000 || b.length > 2000) {
    return `${head}\n(file besar: ${a.length} -> ${b.length} baris, diff lengkap tidak ditampilkan)`;
  }
  // Tabel LCS
  const dp = Array.from({ length: a.length + 1 }, () => new Uint32Array(b.length + 1));
  for (let i = a.length - 1; i >= 0; i--) {
    for (let j = b.length - 1; j >= 0; j--) {
      dp[i][j] = a[i] === b[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
    }
  }
  const ops = [];
  let i = 0, j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) { ops.push([' ', a[i]]); i++; j++; }
    else if (dp[i + 1][j] >= dp[i][j + 1]) { ops.push(['-', a[i]]); i++; }
    else { ops.push(['+', b[j]]); j++; }
  }
  while (i < a.length) ops.push(['-', a[i++]]);
  while (j < b.length) ops.push(['+', b[j++]]);

  // Tampilkan hanya sekitar perubahan (konteks 3 baris)
  const keep = new Set();
  ops.forEach(([t], n) => { if (t !== ' ') for (let k = Math.max(0, n - 3); k <= Math.min(ops.length - 1, n + 3); k++) keep.add(k); });
  const out = [head];
  let skipped = 0;
  ops.forEach(([t, line], n) => {
    if (!keep.has(n)) { skipped++; return; }
    if (skipped) { out.push(`  ... ${skipped} baris sama ...`); skipped = 0; }
    out.push(`${t} ${line}`);
  });
  if (skipped) out.push(`  ... ${skipped} baris sama ...`);
  if (out.length > MAX_LINES) {
    return [...out.slice(0, MAX_LINES), `... diff dipotong di ${MAX_LINES} baris dari ${out.length} ...`].join('\n');
  }
  return out.join('\n');
}
