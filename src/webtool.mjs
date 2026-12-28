import dns from 'node:dns/promises';
import net from 'node:net';

// Tool web bawaan dengan guard SSRF: hanya http/https publik.
// Hostname dicek hasil DNS-nya; redirect divalidasi ulang tiap lompatan.
// Catatan jujur: masih ada celah TOCTOU DNS-rebinding kecil antara cek dan
// fetch, karena itu tool ini tetap selalu minta izin pengguna.
const MAX_BYTES = 1_000_000;
const MAX_TEXT = 20000;

function isPrivateIp(ip) {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 10 || a === 127 || a === 0
      || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168)
      || (a === 169 && b === 254)
      || (a === 100 && b >= 64 && b <= 127);
  }
  const v6 = ip.toLowerCase();
  return v6 === '::1' || v6.startsWith('fe80') || v6.startsWith('fc') || v6.startsWith('fd')
    || v6.startsWith('::ffff:127.') || v6.startsWith('::ffff:10.') || v6.startsWith('::ffff:192.168.');
}

export async function assertPublicUrl(raw, lookup = dns.lookup) {
  let url;
  try { url = new URL(raw); } catch { throw new Error('URL tidak valid'); }
  if (!/^https?:$/.test(url.protocol)) throw new Error('Hanya URL http/https yang boleh diambil');
  const host = url.hostname.toLowerCase();
  if (host === 'localhost' || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new Error('Alamat lokal/internal ditolak');
  }
  if (net.isIP(host)) {
    if (isPrivateIp(host)) throw new Error('Alamat IP privat ditolak');
    return url;
  }
  const addrs = await lookup(host, { all: true }).catch(() => { throw new Error(`Host tidak terjangkau: ${host}`); });
  if (!addrs.length || addrs.some((a) => isPrivateIp(a.address))) {
    throw new Error('Host mengarah ke alamat privat, ditolak');
  }
  return url;
}

const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export function htmlToText(html) {
  return String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, '\n')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&(\w+);/g, (m, name) => ENTITIES[name] ?? m)
    .split('\n').map((l) => l.replace(/\s+/g, ' ').trim()).filter(Boolean).join('\n');
}

export async function webFetch(raw, fetchImpl = fetch, lookup) {
  let url = await assertPublicUrl(raw, lookup);
  for (let hop = 0; hop <= 3; hop++) {
    const res = await fetchImpl(url, {
      redirect: 'manual',
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'ReyCode/0.8R (+local coding agent)', Accept: 'text/html,application/json,text/plain' },
    });
    if ([301, 302, 303, 307, 308].includes(res.status)) {
      const loc = res.headers.get('location');
      if (!loc) throw new Error(`Redirect tanpa tujuan (${res.status})`);
      url = await assertPublicUrl(new URL(loc, url).href, lookup);
      continue;
    }
    if (!res.ok) throw new Error(`HTTP ${res.status} dari ${url.host}`);
    const type = res.headers.get('content-type') || '';
    if (!/(text\/|application\/json|application\/xml)/.test(type)) {
      throw new Error(`Tipe konten tidak didukung: ${type || 'tidak diketahui'}`);
    }
    const buf = Buffer.from(await res.arrayBuffer());
    const body = buf.subarray(0, MAX_BYTES).toString('utf8');
    const text = type.includes('html') || type.includes('xml') ? htmlToText(body) : body;
    return `Sumber: ${url.href}\n\n${text.slice(0, MAX_TEXT)}${text.length > MAX_TEXT ? '\n... (dipotong)' : ''}`;
  }
  throw new Error('Terlalu banyak redirect');
}

export function parseSearchResults(html, limit = 8) {
  const out = [];
  const re = /<a[^>]+class="result__a"[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>[\s\S]*?(?:class="result__snippet"[^>]*>([\s\S]*?)<\/a>)?/g;
  for (const m of String(html).matchAll(re)) {
    let href = m[1].replace(/&amp;/g, '&');
    const uddg = /[?&]uddg=([^&]+)/.exec(href);
    if (uddg) href = decodeURIComponent(uddg[1]);
    out.push({ title: htmlToText(m[2]), url: href, snippet: m[3] ? htmlToText(m[3]) : '' });
    if (out.length >= limit) break;
  }
  return out;
}

export async function webSearch(query, fetchImpl = fetch) {
  const res = await fetchImpl(`https://html.duckduckgo.com/html/?q=${encodeURIComponent(query)}`, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'Mozilla/5.0 (compatible; ReyCode/0.8R)' },
  });
  if (!res.ok) throw new Error(`Pencarian gagal (HTTP ${res.status})`);
  const results = parseSearchResults(await res.text());
  if (!results.length) return 'Tidak ada hasil (atau mesin pencari memblokir permintaan).';
  return results.map((r, i) => `${i + 1}. ${r.title}\n   ${r.url}${r.snippet ? `\n   ${r.snippet}` : ''}`).join('\n');
}
