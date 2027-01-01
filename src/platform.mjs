// Deteksi lingkungan: Termux di Android punya PREFIX khas dan HOME
// di bawah /data/data/com.termux.
export const isTermux = (env = process.env) =>
  Boolean(env.TERMUX_VERSION) || (env.PREFIX || '').includes('com.termux') ||
  (env.HOME || '').includes('com.termux');

export const isNarrow = (columns = process.stdout.columns || 80) => columns < 90;

export function termuxHints({ hasGit = true } = {}) {
  const hints = ['Lingkungan Termux terdeteksi (Android).'];
  if (!hasGit) hints.push('Git belum ada: pkg install git');
  hints.push('Akses penyimpanan HP: termux-setup-storage, lalu file ada di ~/storage.');
  hints.push('Layar sempit: TUI otomatis ringkas; reycode cli atau reycode web juga nyaman di HP.');
  return hints;
}
