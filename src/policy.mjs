// Kebijakan approval tersimpan: pola per tool yang selalu diizinkan
// atau selalu ditolak tanpa ditanya lagi. Deny menang atas allow.
// Contoh: { action:'allow', tool:'edit_file', pattern:'src/**' }
//         { action:'allow', tool:'run_command', pattern:'npm test*' }
//         { action:'deny',  tool:'run_command', pattern:'rm *' }
export function globMatch(pattern, value) {
  const re = new RegExp('^' + String(pattern)
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '\u0001')
    .replace(/\*/g, '[^/]*')
    .replace(/\u0001/g, '.*')
    .replace(/\?/g, '.') + '$');
  return re.test(String(value));
}

function targetOf(name, a = {}) {
  if (name === 'run_command') return a.command || '';
  if (name === 'web_fetch') return a.url || '';
  if (name === 'web_search') return a.query || '';
  return a.path || '';
}

export function matchPolicy(policies, name, args) {
  let allow = false;
  for (const p of policies || []) {
    if (p.tool !== name && p.tool !== '*') continue;
    const target = targetOf(name, args);
    const hit = !p.pattern || p.pattern === '*'
      || globMatch(p.pattern, target)
      || (name === 'run_command' && String(target).startsWith(p.pattern.replace(/\*$/, '')));
    if (!hit) continue;
    if (p.action === 'deny') return 'deny';
    if (p.action === 'allow') allow = true;
  }
  return allow ? 'allow' : null;
}

export function parsePolicy(text) {
  const m = /^(allow|deny)\s+(\S+)(?:\s+(.+))?$/.exec(String(text || '').trim());
  if (!m) throw new Error('Format: /policy allow|deny <tool> [pola]  contoh: /policy allow edit_file src/**');
  return { action: m[1], tool: m[2], pattern: (m[3] || '*').trim() };
}

export const formatPolicies = (policies) => (policies || []).length
  ? policies.map((p, i) => `${i + 1}. ${p.action} ${p.tool} ${p.pattern}`).join('\n')
  : 'Belum ada kebijakan. Contoh: /policy allow run_command npm test*';
