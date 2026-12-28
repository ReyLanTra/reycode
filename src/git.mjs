import { execFile, execFileSync } from 'node:child_process';

const git = (dir, args) => new Promise((resolve) => {
  execFile('git', args, { cwd: dir, timeout: 15000, maxBuffer: 2e6 }, (err, out, errOut) => {
    resolve({ ok: !err, out: String(out || '').trim(), err: String(errOut || err?.message || '').trim() });
  });
});

export async function gitInfo(dir) {
  const top = await git(dir, ['rev-parse', '--show-toplevel']);
  if (!top.ok) return null;
  const [branch, status, log] = await Promise.all([
    git(dir, ['branch', '--show-current']),
    git(dir, ['status', '--porcelain']),
    git(dir, ['log', '--oneline', '-5']),
  ]);
  const files = status.out ? status.out.split('\n').map((l) => ({ code: l.slice(0, 2), path: l.slice(3) })) : [];
  return {
    root: top.out,
    branch: branch.out || '(detached HEAD)',
    files,
    dirty: files.length > 0,
    recent: log.ok && log.out ? log.out.split('\n') : [],
  };
}

export function gitContext(info) {
  if (!info) return '';
  const list = info.files.slice(0, 20).map((f) => `${f.code.trim() || '??'} ${f.path}`).join(', ');
  const warn = info.dirty && /^(main|master)$/.test(info.branch)
    ? ' PERINGATAN: branch utama sedang kotor, hati-hati sebelum edit besar.' : '';
  return `\nGit: branch ${info.branch}, ${info.dirty ? `${info.files.length} file berubah (${list})` : 'bersih'}.${warn}`;
}

export async function gitStatusText(dir) {
  const info = await gitInfo(dir);
  if (!info) return 'Folder aktif bukan repo git.';
  const lines = [`Branch: ${info.branch}`, `Root: ${info.root}`];
  lines.push(info.dirty ? `Berubah (${info.files.length}):\n${info.files.map((f) => `  ${f.code} ${f.path}`).join('\n')}` : 'Working tree bersih.');
  if (info.recent.length) lines.push(`Commit terakhir:\n${info.recent.map((l) => `  ${l}`).join('\n')}`);
  return lines.join('\n');
}

export async function gitDiffText(dir) {
  const info = await gitInfo(dir);
  if (!info) return 'Folder aktif bukan repo git.';
  const d = await git(dir, ['diff', '--stat']);
  const staged = await git(dir, ['diff', '--cached', '--stat']);
  return [d.out && `Belum staged:\n${d.out}`, staged.out && `Staged:\n${staged.out}`].filter(Boolean).join('\n\n') || 'Tidak ada diff.';
}

export function suggestCommitMessage(files) {
  if (!files.length) return 'chore: tidak ada perubahan';
  const paths = files.map((f) => f.path);
  const only = (re) => paths.every((p) => re.test(p));
  if (only(/\.md$|^docs\//)) return 'docs: perbarui dokumentasi';
  if (only(/(^|\/)test|\.test\.|spec\./)) return 'test: perbarui test';
  if (only(/package(-lock)?\.json$|\.ya?ml$|\.toml$|\.gitignore$/)) return 'chore: perbarui konfigurasi';
  const added = files.filter((f) => f.code.includes('?') || f.code.includes('A')).length;
  const scope = paths.length === 1 ? paths[0] : `${paths.length} file`;
  return `${added === paths.length ? 'feat' : 'chore'}: ${added === paths.length ? 'tambah' : 'perbarui'} ${scope}`;
}

export async function gitCommit(dir, message) {
  const info = await gitInfo(dir);
  if (!info) throw new Error('Folder aktif bukan repo git.');
  if (!info.dirty) return 'Tidak ada yang perlu di-commit, working tree bersih.';
  const msg = (message || '').trim() || suggestCommitMessage(info.files);
  const add = await git(dir, ['add', '-A']);
  if (!add.ok) throw new Error(`git add gagal: ${add.err}`);
  const commit = await git(dir, ['commit', '-m', msg]);
  if (!commit.ok) throw new Error(`git commit gagal: ${commit.err || commit.out}`);
  return `Commit dibuat: "${msg}" (${info.files.length} file)\n${commit.out.split('\n')[0]}`;
}

// Versi sinkron untuk konteks system prompt (cepat, hanya status).
export function gitInfoSync(dir) {
  try {
    const run = (args) => execFileSync('git', args, { cwd: dir, timeout: 5000, stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const root = run(['rev-parse', '--show-toplevel']);
    const branch = run(['branch', '--show-current']) || '(detached HEAD)';
    const status = run(['status', '--porcelain']);
    const files = status ? status.split('\n').map((l) => ({ code: l.slice(0, 2), path: l.slice(3) })) : [];
    return { root, branch, files, dirty: files.length > 0, recent: [] };
  } catch { return null; }
}
