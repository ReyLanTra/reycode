const rgb = (r, g, b) => (s) => (process.stdout.isTTY ? `\x1b[38;2;${r};${g};${b}m${s}\x1b[39m` : s);
const sgr = (a, b) => (s) => (process.stdout.isTTY ? `\x1b[${a}m${s}\x1b[${b}m` : s);

export const THEMES = { peach: [250, 178, 131], violet: [167, 139, 250], ocean: [96, 165, 250], matrix: [74, 222, 128], rose: [244, 114, 182], mono: [220, 220, 220] };
let accent = THEMES.peach;
export function setTheme(v) {
  const hex = /^#([0-9a-f]{6})$/i.exec(v || '');
  const next = hex ? [0, 2, 4].map((i) => parseInt(hex[1].slice(i, i + 2), 16)) : THEMES[v];
  if (next) accent = next;
  return !!next;
}
export const bg = (r, g, b) => (s) => `\x1b[48;2;${r};${g};${b}m${s}\x1b[49m`;
export const c = {
  violet: (s) => rgb(...accent)(s), cyan: rgb(103, 232, 249), green: rgb(134, 239, 172),
  yellow: rgb(253, 224, 71), red: rgb(252, 165, 165), gray: rgb(140, 140, 155),
  bold: sgr(1, 22), italic: sgr(3, 23), under: sgr(4, 24), strike: sgr(9, 29),
};
export const width = () => Math.min(process.stdout.columns || 80, 100);
export const line = (ch = '─') => c.gray(ch.repeat(width()));

// Lebar tampil Unicode: CJK & emoji = 2, tanda gabung/variation selector = 0.
export function charWidth(ch) {
  const cp = ch.codePointAt(0);
  if (cp === 0) return 0;
  if (cp < 32 || (cp >= 0x7f && cp < 0xa0)) return 0;
  if ((cp >= 0x300 && cp <= 0x36f) || (cp >= 0xfe00 && cp <= 0xfe0f) || cp === 0x200d) return 0;
  if ((cp >= 0x1100 && cp <= 0x115f) || (cp >= 0x2e80 && cp <= 0xa4cf) || (cp >= 0xac00 && cp <= 0xd7a3)
    || (cp >= 0xf900 && cp <= 0xfaff) || (cp >= 0xfe30 && cp <= 0xfe6f) || (cp >= 0xff00 && cp <= 0xff60)
    || (cp >= 0x1f300 && cp <= 0x1f9ff) || (cp >= 0x20000 && cp <= 0x3fffd)) return 2;
  return 1;
}
export const stringWidth = (s) => [...String(s).replace(/\x1b\[[\d;]*m/g, '')].reduce((n, ch) => n + charWidth(ch), 0);
const visible = stringWidth;

export function box(rows, color = c.violet) {
  const w = Math.min(Math.max(...rows.map(visible)) + 2, width() - 2);
  const body = rows.map((r) => `${color('│')} ${r}${' '.repeat(Math.max(0, w - visible(r) - 1))}${color('│')}`);
  return [color(`╭${'─'.repeat(w)}╮`), ...body, color(`╰${'─'.repeat(w)}╯`)].join('\n');
}

export function banner(cfg) {
  const logo = ['█▀█ █▀▀ █▄█ █▀▀ █▀█ █▀▄ █▀▀', '█▀▄ ██▄  █  █▄▄ █▄█ █▄▀ ██▄'];
  return box([c.violet(logo[0]), c.cyan(logo[1]), '', `${c.gray('model ')} ${c.green(cfg.model)}`,
    `${c.gray('folder')} ${cfg.workspace}`, c.gray('/help untuk daftar perintah')]);
}

export function spinner(text) {
  if (!process.stdout.isTTY) return () => {};
  const f = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏';
  let i = 0;
  const t = setInterval(() => process.stdout.write(`\r${c.violet(f[i++ % f.length])} ${c.gray(text)}`), 90);
  return () => { clearInterval(t); process.stdout.write('\r\x1b[K'); };
}
