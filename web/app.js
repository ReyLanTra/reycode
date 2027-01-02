const $ = (s) => document.querySelector(s);
const el = (tag, cls, html = '') => Object.assign(document.createElement(tag), { className: cls || '', innerHTML: html });
const token = location.hash.slice(1) || sessionStorage.t;
if (token) sessionStorage.t = token;
history.replaceState(null, '', '/');

const esc = (s) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const inline = (s) => esc(s).split(/(`[^`]+`)/).map((p, i) => i % 2 ? `<code>${p.slice(1, -1)}</code>` : p
  .replace(/\*\*(.+?)\*\*/g, '<b>$1</b>').replace(/~~(.+?)~~/g, '<s>$1</s>')
  .replace(/(?<![\w*])\*(?!\s)(.+?)\*(?![\w*])/g, '<i>$1</i>')
  .replace(/\[(.+?)\]\((https?:[^)\s]+)\)/g, '<a href="$2" target="_blank" rel="noopener">$1</a>')).join('');

function markdown(src) {
  const L = src.split('\n');
  let out = '', i = 0;
  while (i < L.length) {
    const l = L[i];
    let m;
    if ((m = l.match(/^\s*```(\w*)/))) {
      const code = [];
      while (++i < L.length && !/^\s*```/.test(L[i])) code.push(L[i]);
      out += editor(m[1], code.join('\n'));
      i++;
    } else if (l.startsWith('|')) {
      const rows = [];
      for (; L[i]?.startsWith('|'); i++) if (!/^[\s|:-]+$/.test(L[i])) rows.push(L[i].replace(/^\||\|\s*$/g, '').split('|'));
      out += '<table>' + rows.map((r, n) => '<tr>' + r.map((c) => (n ? `<td>${inline(c)}</td>` : `<th>${inline(c)}</th>`)).join('') + '</tr>').join('') + '</table>';
    } else if (/^\s*([-*+]|\d+\.)\s/.test(l)) {
      const tag = /^\s*\d/.test(l) ? 'ol' : 'ul';
      out += `<${tag}>`;
      for (; /^\s*([-*+]|\d+\.)\s/.test(L[i] ?? ''); i++) out += `<li>${inline(L[i].replace(/^\s*([-*+]|\d+\.)\s/, ''))}</li>`;
      out += `</${tag}>`;
    } else {
      if ((m = l.match(/^(#{1,6})\s+(.*)/))) out += `<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`;
      else if (/^(-{3,}|\*{3,})$/.test(l.trim())) out += '<hr>';
      else if (l.startsWith('>')) out += `<blockquote>${inline(l.slice(1))}</blockquote>`;
      else if (l.trim()) out += `<p>${inline(l)}</p>`;
      i++;
    }
  }
  return out;
}

// Riwayat tampilan disimpan di memori tab ini
const chats = [];
let current, controller;
const log = $('#log'), input = $('#input'), send = $('#send');

function drawList() {
  const q = ($('#search')?.value || '').toLowerCase();
  $('#list').replaceChildren(...chats.filter((c) => !q || c.title.toLowerCase().includes(q)).map((c) => {
    const row = el('div', 'row');
    const b = el('button', c === current ? 'on' : '');
    b.textContent = c.title;
    b.onclick = () => { if (!controller) open(c); };
    b.ondblclick = async () => {
      const title = prompt('Judul sesi baru:', c.title);
      if (title) { await api('/rename-session', { id: c.id, title }); c.title = title; drawList(); }
    };
    const del = el('button', 'del', '×');
    del.title = 'Hapus sesi';
    del.onclick = async () => {
      if (controller || !confirm(`Hapus sesi "${c.title}"?`)) return;
      await api('/delete-session', { id: c.id });
      chats.splice(chats.indexOf(c), 1);
      if (current === c) { if (chats.length) open(chats[0]); else newChat(); }
      drawList();
    };
    row.append(b, del);
    return row;
  }));
}
function open(c) {
  current = c;
  log.replaceChildren(c.view);
  $('#side').classList.remove('open');
  drawList();
  config(); // mode/model mengikuti chat yang dibuka
}
function newChat() {
  if (controller) return;
  const view = el('div', '', '<p class="empty">Ada yang bisa saya bantu?</p><div class="chips"></div>');
  for (const t of ['Jelaskan struktur proyek ini', 'Cari bug di kode saya', 'Buatkan AGENTS.md', 'Tulis test untuk modul utama']) {
    const chip = el('button', 'chip'); chip.textContent = t;
    chip.onclick = () => { input.value = t; input.focus(); };
    view.querySelector('.chips').append(chip);
  }
  chats.unshift({ id: crypto.randomUUID(), title: 'Obrolan baru', view });
  open(chats[0]);
}
const api = (url, body, signal) => fetch(url, { method: 'POST', headers: { 'x-token': token }, body: JSON.stringify(body), signal });

async function submit() {
  if (controller) return controller.abort();
  const text = input.value.trim();
  if (!text) return;
  input.value = '';
  const view = current.view;
  view.querySelector('.empty')?.remove(); view.querySelector('.chips')?.remove();
  if (current.title === 'Obrolan baru') { current.title = text.slice(0, 40); drawList(); }
  const user = el('div', 'user', '<div></div>');
  user.firstChild.textContent = text;
  const bot = el('div', '', '<p class="status">Menghubungi server...</p>');
  const t0 = Date.now();
  let statusText = 'Menghubungi server';
  const tick = setInterval(() => {
    const n = bot.querySelector('.status');
    if (n) n.textContent = `${statusText}... ${Math.round((Date.now() - t0) / 1000)} dtk`;
  }, 1000);
  view.append(user, bot);
  controller = new AbortController();
  send.innerHTML = '<svg viewBox="0 0 24 24" width="15" height="15" fill="currentColor"><rect x="5" y="5" width="14" height="14" rx="2"/></svg>'; send.setAttribute('aria-label','Berhenti');
  let part, raw = '', tool, started = false;
  const add = (node) => { if (!started) { bot.innerHTML = ''; started = true; } bot.append(node); return node; };
  let answer = '';
  const handle = (e) => {
    if (e.type === 'ping') return;
    if (e.type === 'status' || e.type === 'thinking') {
      statusText = e.type === 'thinking' ? 'Model sedang berpikir' : (e.text || 'Bekerja');
      const n = bot.querySelector('.status');
      if (n) n.textContent = `${statusText}... ${Math.round((Date.now() - t0) / 1000)} dtk`;
      return;
    }
    if (e.type === 'done') return;
    if (e.type === 'text') {
      answer += e.text;
      if (!part) { part = add(el('div')); raw = ''; }
      raw += e.text;
      part.innerHTML = markdown(raw);
    } else if (e.type === 'tool') {
      part = null;
      tool = add(el('details', '', `<summary>${esc(e.name)}</summary><pre></pre>`));
      tool.querySelector('pre').textContent = JSON.stringify(e.args, null, 2);
    } else if (e.type === 'notice') {
      add(el('p', '', esc(e.text)));
    } else if (e.type === 'usage') {
      if (e.usage?.total_tokens) add(el('p', '', esc(`${e.usage.total_tokens} token`)));
    } else if (e.type === 'result') {
      tool.querySelector('pre').textContent += '\n\n' + e.out;
    } else if (e.type === 'approve') {
      const box = add(el('div', 'ask', `<b>Izinkan ${esc(e.name)}?</b><pre></pre><button>Izinkan</button><button>Tolak</button>`));
      box.querySelector('pre').textContent = e.preview || JSON.stringify(e.args, null, 2);
      box.querySelectorAll('button').forEach((b, i) => (b.onclick = () => { api('/approve', { id: e.id, ok: i === 0 }); box.remove(); }));
    } else add(el('p', '', esc(e.text)));
    log.scrollTop = log.scrollHeight;
  };
  try {
    const images = pendingImages; pendingImages = []; $('#attached').textContent = '';
    let sendText = text;
    for (const m of text.matchAll(/@([\w./-]+)/g)) {
      if (!projectFiles.includes(m[1])) continue;
      const r = await (await api('/file', { chat: current.id, path: m[1] })).json().catch(() => null);
      if (r?.text) sendText += `\n\n--- isi @${m[1]} ---\n${r.text.slice(0, 20000)}`;
    }
    const res = await api('/chat', { chat: current.id, text: sendText, images }, controller.signal);
    if (!res.ok) throw new Error(res.status === 403 ? 'Buka ulang lewat tautan dari terminal.' : `Server error ${res.status}`);
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
    let buf = '', lastByte = Date.now();
    const watchdog = setInterval(() => {
      if (Date.now() - lastByte > 90_000) controller.abort(new Error('Tidak ada kabar dari server 90 detik. Cek terminal Termux/PC, lalu coba lagi.'));
    }, 5000);
    try {
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        lastByte = Date.now();
        const lines = (buf + value).split('\n');
        buf = lines.pop();
        for (const l of lines) {
          if (!l.trim()) continue;
          try { handle(JSON.parse(l)); } catch { /* baris rusak dilewati */ }
        }
      }
      if (buf.trim()) { try { handle(JSON.parse(buf)); } catch { /* abaikan sisa */ } }
    } finally { clearInterval(watchdog); }
  } catch (e) {
    add(el('p', '', e.name === 'AbortError' ? 'Dihentikan.' : esc(e.message)));
  }
  clearInterval(tick);
  bot.querySelector('.status')?.remove();
  if (!started) add(el('p', '', 'Tidak ada jawaban dari provider. Coba lagi, atau ganti model/provider di Pengaturan.'));
  const actions = el('div', 'actions');
  if (answer) {
    const copy = el('button', '', 'Salin jawaban');
    copy.onclick = () => navigator.clipboard.writeText(answer).then(() => (copy.textContent = 'Tersalin'));
    actions.append(copy);
  }
  const retry = el('button', '', 'Coba lagi');
  retry.onclick = () => { if (!controller) { input.value = text; submit(); } };
  actions.append(retry);
  bot.append(actions);
  view.querySelectorAll('.ask').forEach((n) => n.remove());
  controller = null;
  send.innerHTML = '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.4"><path d="M12 19V5m-6 6 6-6 6 6"/></svg>'; send.setAttribute('aria-label','Kirim');
}

send.onclick = submit;
input.oninput = () => { input.style.height = 'auto'; input.style.height = input.scrollHeight + 'px'; };
input.onkeydown = (e) => { if (e.key === 'Enter' && !e.shiftKey && !controller) { e.preventDefault(); submit(); } };
log.onclick = (e) => { if (e.target.matches('.copy')) navigator.clipboard.writeText(e.target.closest('.ed').querySelector('code').textContent).then(() => (e.target.textContent = 'Tersalin')); };
$('#new').onclick = newChat;
$('#menu').onclick = () => $('#side').classList.toggle('open');
newChat();

async function config(body = {}) {
  const c = await (await api('/config', { chat: current?.id, ...body })).json();
  if (c.error) { $('#note').textContent = c.error; return false; }
  $('#url').value = c.baseUrl; $('#model').value = c.model; $('#model-label').firstChild.textContent = `ReyCode · ${c.model} `; $('#mode').value = c.mode; $('#key').value = '';
  $('#key').placeholder = c.hasKey ? 'Tersimpan, kosongkan jika tidak diganti' : 'Belum diisi';
  if ($('#preset').length === 1) Object.entries(c.presets).forEach(([n, u]) => $('#preset').add(new Option(n, u)));
  return c;
}
$('#gear').onclick = () => { $('#note').textContent = ''; config(); $('#dlg').showModal(); };
$('#close').onclick = () => $('#dlg').close();
$('#preset').onchange = (e) => { if (e.target.value) $('#url').value = e.target.value; };
$('#mode').onchange = (e) => config({ mode: e.target.value });
$('#save').onclick = async () => {
  if (await config({ save: { baseUrl: $('#url').value.trim(), apiKey: $('#key').value.trim(), model: $('#model').value.trim() } })) $('#note').textContent = 'Tersimpan.';
};
$('#load').onclick = async () => {
  const r = await (await api('/models', { chat: current?.id })).json();
  $('#models').replaceChildren(...(r.models || []).map((m) => new Option(m)));
  $('#note').textContent = r.error || `${r.models.length} model dimuat (dari provider yang tersimpan).`;
};
config().then((c) => {
  if (c && !c.hasKey) {
    $('#note').textContent = 'Selamat datang di ReyCode. Pilih provider dan masukkan API key dulu, wajib sebelum bisa chat.';
    $('#dlg').showModal();
  }
});

const EXT = { javascript: 'js', js: 'js', typescript: 'ts', python: 'py', py: 'py', html: 'html', css: 'css', json: 'json', bash: 'sh', sh: 'sh', php: 'php', java: 'java', go: 'go', rust: 'rs', sql: 'sql' };
function editor(lang, code) {
  const hash = /^(py|python|sh|bash|ya?ml|ruby)$/.test(lang);
  const re = new RegExp(`(\\/\\*[\\s\\S]*?\\*\\/|<!--[\\s\\S]*?-->|${hash ? '#' : '\\/\\/'}.*)|("(?:\\\\.|[^"\\n])*"|'(?:\\\\.|[^'\\n])*'|\`[^\`]*\`)|\\b(const|let|var|function|class|def|new|import|from|export|async|await|public|private|static|true|false|null|None|SELECT|FROM|WHERE)\\b|\\b(if|else|for|while|return|try|catch|switch|case|break)\\b|\\b(\\d+(?:\\.\\d+)?)\\b|([A-Za-z_]\\w*)(?=\\()|(<\\/?[\\w-]+)`, 'g');
  const kind = ['com', 'str', 'kw', 'flow', 'num', 'fn', 'kw'];
  let out = '', last = 0;
  for (const m of code.matchAll(re)) {
    out += esc(code.slice(last, m.index)) + `<span class="${kind[m.slice(1).findIndex((x) => x !== undefined)]}">${esc(m[0])}</span>`;
    last = m.index + m[0].length;
  }
  out += esc(code.slice(last));
  const nums = code.split('\n').map((_, i) => i + 1).join('\n');
  return `<div class="ed"><div class="bar"><span>file.${EXT[lang] || 'txt'}</span><button class="copy">Salin</button></div><div class="src"><pre class="ln">${nums}</pre><pre><code>${out}</code></pre></div></div>`;
}

async function loadHistory() {
  const { sessions } = await (await api('/history', {})).json();
  for (const s of sessions) if (!chats.some((c) => c.id === s.id)) chats.push({ id: s.id, title: s.title, view: el('div'), stored: true });
  drawList();
}
const openLocal = open;
open = async (c) => {
  if (c.stored) {
    const { messages } = await (await api('/history', { id: c.id })).json();
    for (const m of messages) {
      const n = el('div', m.role === 'user' ? 'user' : '', m.role === 'user' ? '<div></div>' : markdown(m.content));
      if (m.role === 'user') n.firstChild.textContent = m.content;
      c.view.append(n);
    }
    c.stored = false;
  }
  openLocal(c);
};
loadHistory();

const extra = async (save) => { const x = await (await api('/extra', { save })).json(); $('#persona').value = x.persona; $('#skills').value = x.skills; };
$('#gear').addEventListener('click', () => extra());
$('#save').addEventListener('click', () => extra({ persona: $('#persona').value, skills: $('#skills').value }));

$('#search').oninput = drawList;

async function loadFallbacks(body = {}) {
  const r = await (await api('/fallbacks', { chat: current?.id, ...body })).json();
  if (r.error) { $('#note').textContent = r.error; return; }
  $('#fallbacks').replaceChildren(...(r.fallbacks || []).map((f, i) => {
    const row = el('div', 'row');
    const t = el('span'); t.textContent = `${i + 1}. ${f.baseUrl} · ${f.model} · key ${f.hasKey ? 'terisi' : 'kosong'}`;
    const del = el('button', 'del', '×'); del.type = 'button';
    del.onclick = () => loadFallbacks({ remove: i });
    row.append(t, del);
    return row;
  }));
}
$('#fb-add').onclick = async () => {
  const baseUrl = $('#fb-url').value.trim(), model = $('#fb-model').value.trim();
  if (!baseUrl || !model) { $('#note').textContent = 'Isi base URL dan model cadangan dulu.'; return; }
  await loadFallbacks({ add: { baseUrl, model, apiKey: $('#fb-key').value.trim() } });
  $('#fb-url').value = $('#fb-model').value = $('#fb-key').value = '';
};
$('#gear').addEventListener('click', () => loadFallbacks());

const showInfo = async (url, body = {}) => {
  const r = await (await api(url, { chat: current?.id, ...body })).json();
  $('#gitinfo').textContent = r.error || r.text
    || (r.checkpoints ? r.checkpoints.map((x, i) => `${i + 1}. ${x.at.slice(0, 19).replace('T', ' ')} · ${x.files} file · ${x.label}`).join('\n') || 'Belum ada checkpoint' : '');
  return r;
};
$('#git-refresh').onclick = () => showInfo('/git');
$('#git-commit').onclick = async () => { const m = prompt('Pesan commit (kosong = saran otomatis):', ''); if (m !== null) showInfo('/commit', { message: m }); };
$('#cp-list').onclick = () => showInfo('/checkpoints');
$('#cp-restore').onclick = () => { if (confirm('Pulihkan checkpoint terakhir? File yang dibuat sesudahnya akan dihapus.')) showInfo('/restore'); };
$('#price-save').onclick = async () => {
  await api('/price', { chat: current?.id, set: { model: $('#price-model').value.trim(), input: $('#price-in').value, output: $('#price-out').value } });
  loadCost();
};
async function loadCost() {
  const r = await (await api('/cost', { chat: current?.id })).json();
  $('#costinfo').textContent = r.error || r.text || '';
}
$('#gear').addEventListener('click', () => { loadCost(); showInfo('/git'); });

let pendingImages = [];
$('#image').onchange = (e) => {
  const file = e.target.files[0];
  if (!file) return;
  if (file.size > 5_000_000) { alert('Gambar terlalu besar (maks 5 MB)'); return; }
  const reader = new FileReader();
  reader.onload = () => {
    pendingImages.push(reader.result);
    $('#attached').textContent = `${pendingImages.length} gambar dilampirkan, terkirim bersama pesan berikutnya`;
  };
  reader.readAsDataURL(file);
  e.target.value = '';
};
async function loadPolicies(body = {}) {
  const r = await (await api('/policy', { chat: current?.id, ...body })).json();
  $('#policies').textContent = r.error || r.text || '';
}
$('#policy-add').onclick = async () => { await loadPolicies({ add: $('#policy-new').value.trim() }); $('#policy-new').value = ''; };
$('#gear').addEventListener('click', () => loadPolicies());

$('#collapse').onclick = () => $('#side').classList.remove('open');
$('#menu').onclick = () => $('#side').classList.add('open');
$('#model-label').onclick = () => $('#gear').click();
async function loadProfiles(body = {}) {
  const r = await (await api('/profile', { chat: current?.id, ...body })).json();
  if (r.error) { $('#note').textContent = r.error; return; }
  $('#profiles').replaceChildren(...(r.profiles || []).map((name) => {
    const row = el('div', 'row');
    const t = el('span'); t.textContent = `${name === r.active ? '● ' : ''}${name}`;
    const use = el('button', '', 'Pakai'); use.type = 'button';
    use.onclick = async () => { await loadProfiles({ use: name }); config(); };
    const del = el('button', 'del', '×'); del.type = 'button';
    del.onclick = () => loadProfiles({ delete: name });
    row.append(t, use, del);
    return row;
  }));
}
$('#profile-save').onclick = async () => { await loadProfiles({ save: $('#profile-name').value.trim() }); $('#profile-name').value = ''; };
async function loadHooks() {
  const r = await (await api('/hooks', { chat: current?.id })).json();
  $('#hooks').textContent = r.error || r.text || '';
}
$('#gear').addEventListener('click', () => { loadProfiles(); loadHooks(); });

$('#doctor-run').onclick = async () => { $('#doctor').textContent = 'Memeriksa...'; const r = await (await api('/doctor', { chat: current?.id })).json(); $('#doctor').textContent = r.text || r.error || ''; };
$('#update-run').onclick = async () => { const r = await (await api('/update', { chat: current?.id })).json(); $('#doctor').textContent = r.text || r.error || ''; };

// Paste gambar langsung ke composer (Ctrl+V).
document.addEventListener('paste', (e) => {
  for (const item of e.clipboardData?.items || []) {
    if (!item.type.startsWith('image/')) continue;
    const file = item.getAsFile();
    if (!file) continue;
    const reader = new FileReader();
    reader.onload = () => {
      pendingImages.push(reader.result);
      $('#attached').textContent = `${pendingImages.length} gambar dilampirkan, terkirim bersama pesan berikutnya`;
    };
    reader.readAsDataURL(file);
  }
});


// File proyek: klik nama file untuk menyisipkan @path; isinya ikut terkirim.
let projectFiles = [];
async function loadFiles() {
  const r = await (await api('/files', { chat: current?.id })).json();
  projectFiles = r.files || [];
  const box = $('#files');
  if (!box) return;
  box.replaceChildren(...projectFiles.slice(0, 200).map((f) => {
    const b = el('button', 'file-chip'); b.type = 'button'; b.textContent = f;
    b.onclick = () => { input.value += (input.value && !input.value.endsWith(' ') ? ' ' : '') + '@' + f + ' '; input.focus(); };
    return b;
  }));
  const info = $('#project-info');
  if (info) info.textContent = r.error || `${r.dir} · ${projectFiles.length} file`;
}
$('#gear').addEventListener('click', () => loadFiles());
