// Pemindai rahasia: mendeteksi pola kredensial sebelum teks dikirim
// ke provider. Nilai asli tidak pernah ditampilkan, hanya jenis dan
// pratinjau tersamar.
const PATTERNS = [
  ['API key (sk-...)', /\bsk-(?:ant-|proj-)?[A-Za-z0-9_-]{16,}\b/g],
  ['GitHub token', /\b(?:ghp|gho|ghu|ghs|ghr)_[A-Za-z0-9]{20,}\b|\bgithub_pat_[A-Za-z0-9_]{20,}\b/g],
  ['AWS access key', /\bAKIA[0-9A-Z]{16}\b/g],
  ['Google API key', /\bAIza[0-9A-Za-z_-]{30,}\b/g],
  ['Slack token', /\bxox[baprs]-[A-Za-z0-9-]{10,}\b/g],
  ['Private key', /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/g],
  ['JWT', /\beyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}\b/g],
  ['Kredensial di teks', /\b(?:api[_-]?key|secret|token|password)\s*[:=]\s*['"]?[A-Za-z0-9_\-./+]{12,}/gi],
];

const mask = (v) => v.length <= 8 ? '••••' : `${v.slice(0, 4)}••••${v.slice(-2)}`;

export function scanSecrets(text) {
  const found = [];
  const seen = new Set();
  for (const [type, re] of PATTERNS) {
    for (const m of String(text || '').matchAll(re)) {
      const key = `${type}:${m[0]}`;
      if (seen.has(key)) continue;
      seen.add(key);
      found.push({ type, preview: mask(m[0]) });
    }
  }
  return found;
}
