// Editor input TUI: kursor, riwayat (panah atas/bawah), multi-baris.
// Kursor dihitung per code point agar emoji/karakter lebar tidak terbelah.
export function createEditor(history = []) {
  let chars = [], cursor = 0, histIdx = -1, draft = '';
  const text = () => chars.join('');
  const set = (t) => { chars = [...String(t)]; cursor = chars.length; };
  const lineStart = (i) => { while (i > 0 && chars[i - 1] !== '\n') i--; return i; };
  const lineEnd = (i) => { while (i < chars.length && chars[i] !== '\n') i++; return i; };

  return {
    get text() { return text(); },
    get cursor() { return cursor; },
    get history() { return history; },
    set,
    clear() { chars = []; cursor = 0; histIdx = -1; draft = ''; },
    insert(s) {
      const ins = [...String(s).replace(/\r\n?/g, '\n')];
      chars.splice(cursor, 0, ...ins);
      cursor += ins.length;
      histIdx = -1;
    },
    backspace() { if (cursor > 0) { chars.splice(--cursor, 1); histIdx = -1; } },
    del() { if (cursor < chars.length) { chars.splice(cursor, 1); histIdx = -1; } },
    left() { cursor = Math.max(0, cursor - 1); },
    right() { cursor = Math.min(chars.length, cursor + 1); },
    home() { cursor = lineStart(cursor); },
    end() { cursor = lineEnd(cursor); },
    wordLeft() {
      let i = cursor;
      while (i > 0 && /\s/.test(chars[i - 1])) i--;
      while (i > 0 && !/\s/.test(chars[i - 1])) i--;
      cursor = i;
    },
    wordRight() {
      let i = cursor;
      while (i < chars.length && /\s/.test(chars[i])) i++;
      while (i < chars.length && !/\s/.test(chars[i])) i++;
      cursor = i;
    },
    deleteWord() {
      const before = cursor;
      this.wordLeft();
      chars.splice(cursor, before - cursor);
      histIdx = -1;
    },
    up() {
      const start = lineStart(cursor);
      if (start > 0) { // masih ada baris di atas: pindah baris, bukan riwayat
        const col = cursor - start;
        const prevEnd = start - 1, prevStart = lineStart(prevEnd);
        cursor = Math.min(prevStart + col, prevEnd);
        return;
      }
      if (!history.length) return;
      if (histIdx === -1) { draft = text(); histIdx = history.length - 1; }
      else histIdx = Math.max(0, histIdx - 1);
      set(history[histIdx]);
    },
    down() {
      const end = lineEnd(cursor);
      if (end < chars.length) {
        const col = cursor - lineStart(cursor);
        const nextStart = end + 1;
        cursor = Math.min(nextStart + col, lineEnd(nextStart));
        return;
      }
      if (histIdx === -1) return;
      histIdx++;
      if (histIdx >= history.length) { histIdx = -1; set(draft); }
      else set(history[histIdx]);
    },
    submit() {
      const t = text();
      if (t.trim() && history[history.length - 1] !== t) history.push(t);
      if (history.length > 200) history.shift();
      this.clear();
      return t;
    },
  };
}
