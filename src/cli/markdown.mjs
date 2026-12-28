import { c, line, width } from './ui.mjs';

const inline = (s) => s.split(/(`[^`]+`)/).map((p, i) => i % 2 ? c.yellow(p.slice(1, -1)) : p
  .replace(/\*\*(.+?)\*\*/g, (_, t) => c.bold(t))
  .replace(/~~(.+?)~~/g, (_, t) => c.strike(t))
  .replace(/(?<![\w*])[*_](?!\s)(.+?)(?<!\s)[*_](?![\w*])/g, (_, t) => c.italic(t))
  .replace(/\[(.+?)\]\((.+?)\)/g, (_, t, u) => `${c.under(c.cyan(t))} ${c.gray(u)}`)).join('');

const KEYWORDS = /(\/\/.*$|^\s*#.*$)|("[^"]*"|'[^']*')|\b(const|let|var|function|return|if|else|for|while|import|from|export|class|await|async|def|new|try|catch)\b|\b(\d+)\b/g;
const code = (s) => s.replace(KEYWORDS, (m, com, str, kw) => com ? c.gray(m) : str ? c.green(m) : kw ? c.violet(m) : c.yellow(m));

// Renderer per baris agar tetap bisa streaming
export function createRenderer(write = (s) => process.stdout.write(s + '\n')) {
  let buf = '', inCode = false, table = [];

  const flushTable = () => {
    if (!table.length) return;
    const rows = table.filter((r) => !/^[\s|:-]+$/.test(r)).map((r) => r.trim().replace(/^\||\|$/g, '').split('|').map((x) => x.trim().replace(/\*\*|`/g, '')));
    table = [];
    if (!rows.length) return;
    const w = rows[0].map((_, i) => Math.max(...rows.map((r) => (r[i] || '').length)));
    const bar = (l, m, r) => c.gray(l + w.map((n) => '─'.repeat(n + 2)).join(m) + r);
    write(bar('┌', '┬', '┐'));
    rows.forEach((r, n) => {
      write(c.gray('│') + w.map((len, i) => { const v = ` ${(r[i] || '').padEnd(len)} `; return n ? v : c.bold(c.cyan(v)); }).join(c.gray('│')) + c.gray('│'));
      if (!n) write(bar('├', '┼', '┤'));
    });
    write(bar('└', '┴', '┘'));
  };

  const render = (l) => {
    const fence = l.match(/^\s*```(\w*)/);
    if (fence) {
      flushTable();
      inCode = !inCode;
      return write(c.gray(inCode ? `╭─ ${fence[1] || 'code'} ${'─'.repeat(Math.max(0, width() - 12))}` : `╰${'─'.repeat(width() - 8)}`));
    }
    if (inCode) return write(`${c.gray('│')} ${code(l)}`);
    if (l.trim().startsWith('|')) return table.push(l);
    flushTable();
    let m;
    if ((m = l.match(/^(#{1,6})\s+(.*)/))) return write(c.bold((m[1].length < 3 ? c.violet : c.cyan)(inline(m[2]))) + (m[1].length === 1 ? '\n' + line('═') : ''));
    if (/^\s*([-*_])\1{2,}\s*$/.test(l)) return write(line());
    if ((m = l.match(/^>\s?(.*)/))) return write(`${c.violet('▌')} ${c.italic(inline(m[1]))}`);
    if ((m = l.match(/^(\s*)[-*+]\s+\[([ xX])\]\s+(.*)/))) return write(`${m[1]}${m[2] === ' ' ? '☐' : c.green('☑')} ${inline(m[3])}`);
    if ((m = l.match(/^(\s*)([-*+]|\d+\.)\s+(.*)/))) return write(`${m[1]}${c.cyan(/\d/.test(m[2]) ? m[2] : '•')} ${inline(m[3])}`);
    write(inline(l));
  };

  return {
    push(text) { const lines = (buf + text).split('\n'); buf = lines.pop(); lines.forEach(render); },
    end() { if (buf) render(buf); buf = ''; flushTable(); inCode = false; },
  };
}
