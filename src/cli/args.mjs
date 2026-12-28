// Parsing argumen CLI yang tegas: flag tak dikenal adalah error,
// bukan diam-diam dianggap prompt.
export const HELP = [
  'reycode              pilih mode (CLI / Website)',
  'reycode cli          terminal',
  'reycode web          website lokal',
  'reycode "tugas"      sekali jalan',
  'reycode web --port 4321',
  'reycode --help       bantuan ini',
  'reycode --version    versi',
].join('\n');

export function parseArgs(argv) {
  const rest = [];
  let port = 4321;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') return { mode: 'help' };
    if (a === '--version' || a === '-v') return { mode: 'version' };
    if (a === '--port') {
      const v = Number(argv[++i]);
      if (!Number.isInteger(v) || v < 1 || v > 65535) throw new Error('--port harus angka 1-65535');
      port = v;
    } else if (a.startsWith('--port=')) {
      const v = Number(a.slice(7));
      if (!Number.isInteger(v) || v < 1 || v > 65535) throw new Error('--port harus angka 1-65535');
      port = v;
    } else if (a.startsWith('-') && rest.length === 0) {
      throw new Error(`Flag tidak dikenal: ${a}\n${HELP}`);
    } else rest.push(a);
  }
  if (!rest.length) return { mode: 'choose', port };
  if (rest[0] === 'cli' || rest[0] === 'web') {
    if (rest.length > 1) throw new Error(`Argumen berlebih setelah "${rest[0]}": ${rest.slice(1).join(' ')}\n${HELP}`);
    return { mode: rest[0], port };
  }
  return { mode: 'once', port, prompt: rest.join(' ') };
}
