import fs from 'node:fs';
import path from 'node:path';

// Pembaca .gitignore sederhana (pola umum): komentar, negasi !, folder/,
// /terjangkar, *.ext, **. Cukup untuk menyembunyikan build output & rahasia
// dari jelajah agent; bukan implementasi gitignore yang lengkap.
const ALWAYS = ['.git/', 'node_modules/'];

function toRegex(pattern) {
  let p = pattern.trim();
  if (!p || p.startsWith('#')) return null;
  const neg = p.startsWith('!');
  if (neg) p = p.slice(1);
  const dirOnly = p.endsWith('/');
  if (dirOnly) p = p.slice(0, -1);
  const anchored = p.startsWith('/') || p.slice(0, -1).includes('/');
  p = p.replace(/^\//, '');
  if (!p) return null;
  let re = '';
  for (let i = 0; i < p.length; i++) {
    const ch = p[i];
    if (ch === '*') {
      if (p[i + 1] === '*') { re += '.*'; i++; if (p[i + 1] === '/') i++; }
      else re += '[^/]*';
    } else if (ch === '?') re += '[^/]';
    else re += ch.replace(/[.+^${}()|[\]\\]/g, '\\$&');
  }
  const body = anchored ? `^${re}` : `(^|/)${re}`;
  return { neg, dirOnly, re: new RegExp(`${body}(/.*)?$`) };
}

export function parseIgnore(text) {
  const rules = [...ALWAYS, ...String(text || '').split(/\r?\n/)].map(toRegex).filter(Boolean);
  return (rel, isDir = false) => {
    const clean = String(rel).split(path.sep).join('/').replace(/^\.\//, '');
    if (!clean || clean === '.') return false;
    let ignored = false;
    for (const r of rules) {
      if (r.dirOnly && !isDir && !r.re.test(clean)) continue;
      if (r.re.test(clean)) ignored = !r.neg;
    }
    return ignored;
  };
}

export function loadIgnore(dir) {
  let text = '';
  try { text = fs.readFileSync(path.join(dir, '.gitignore'), 'utf8'); } catch { /* tidak ada */ }
  return parseIgnore(text);
}
