import readline from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { createAgent } from '../agent.mjs';
import { listModels } from '../api.mjs';
import { PRESETS, saveProvider, saveFallbacks, savePrices, savePolicies, saveGeneration, listProfiles, saveProfile, applyProfile, deleteProfile } from '../config.mjs';
import { parsePolicy, formatPolicies } from '../policy.mjs';
import { loadImage } from '../image.mjs';
import { getExtra, setExtra, saveSession, loadSession, listSessions, renameSession, deleteSession, exportSessionMarkdown, mcpTools, mcpStatus } from '../extra.mjs';
import { c, bg, THEMES, setTheme, stringWidth, charWidth } from './ui.mjs';
import { createEditor } from './input.mjs';
import { createRenderer } from './markdown.mjs';
import { approvalKey, approvalText } from '../approval.mjs';
import { needsSetup, applySetup, providerList } from '../setup.mjs';
import { doctor } from '../doctor.mjs';
import { checkUpdate, updateNotice } from '../update.mjs';
import { VERSION } from '../version.mjs';
import { isTermux, isNarrow } from '../platform.mjs';
import { clipboardImage } from '../clipboard.mjs';
import { loadIgnore } from '../ignore.mjs';
import { runTool, needsApproval } from '../tools.mjs';

const pad = (s, w) => s + ' '.repeat(Math.max(0, w - stringWidth(s)));
function wrap(s, w) {
  const out = [''];
  let n = 0;
  for (const [t] of s.replace(/\t/g, '  ').matchAll(/\x1b\[[\d;]*m|./gu)) {
    if (t.length > 1 && t[0] === '\x1b') out[out.length - 1] += t;
    else {
      const cw = charWidth(t);
      if (n + cw > w && n > 0) { out.push(''); n = 0; }
      out[out.length - 1] += t; n += cw;
    }
  }
  return out;
}

export function startTui(cfg) {
  const agent = createAgent(cfg), always = new Set();
  let lines = [], scroll = 0, abort = null, ask = null, id = Date.now(), found = [], pal = null;
  const editor = createEditor();
  let pendingImages = [];
  let setup = needsSetup(cfg) ? { step: 'provider', provider: '' } : null;
  setTheme(getExtra().theme);
  const log = (s = '') => String(s).split('\n').forEach((l) => lines.push(l));
  const CMD = {
    '/help': () => log(Object.keys(CMD).join('  ') + '\nTab: Build/Plan · ↑↓: riwayat · Alt+Enter: baris baru · PgUp/PgDn: gulir · Ctrl+C: stop/keluar'),
    '/new': () => { agent.reset(); lines = []; id = Date.now(); },
    '/plan': () => { cfg.mode = 'plan'; }, '/build': () => { cfg.mode = 'build'; },
    '/provider': (a) => { if (!PRESETS[a]) return log(Object.keys(PRESETS).join(', ')); saveProvider(cfg, { baseUrl: PRESETS[a] }); log('Provider diganti. Isi key: /key <key>'); },
    '/url': (a) => saveProvider(cfg, { baseUrl: a }),
    '/key': (a) => { saveProvider(cfg, { apiKey: a }); log('API key disimpan'); },
    '/model': (a) => saveProvider(cfg, { model: a }),
    '/models': async () => log((await listModels(cfg)).join('\n')),
    '/fallback': (a) => {
      const [sub, x, y] = a.split(' ');
      if (sub === 'add' && x && y) { saveFallbacks(cfg, [...(cfg.fallbacks || []), { baseUrl: PRESETS[x] || x, model: y, apiKey: '' }]); log(`Fallback ditambah. Isi key: /fallback key ${(cfg.fallbacks || []).length} <key>`); }
      else if (sub === 'key' && x && y) { const list = [...(cfg.fallbacks || [])]; if (list[x - 1]) { list[x - 1] = { ...list[x - 1], apiKey: y }; saveFallbacks(cfg, list); log('Key fallback disimpan'); } }
      else if (sub === 'remove') { saveFallbacks(cfg, (cfg.fallbacks || []).filter((_, i) => i !== Number(x) - 1)); log('Fallback dihapus'); }
      else if (sub === 'clear') { saveFallbacks(cfg, []); log('Semua fallback dihapus'); }
      else log((cfg.fallbacks || []).map((f, i) => `${i + 1}. ${f.baseUrl} · ${f.model} · key ${f.apiKey ? 'terisi' : 'kosong'}`).join('\n') || 'Belum ada fallback. /fallback add <preset|url> <model>');
    },
    '/persona': (a) => { if (a) setExtra({ persona: a === 'clear' ? '' : a }); log(`Kepribadian: ${getExtra().persona || '(default)'}`); },
    '/skill': (a) => { if (a) setExtra({ skills: a === 'clear' ? '' : `${getExtra().skills}\n- ${a}`.trim() }); log(getExtra().skills || '(belum ada skill)'); },
    '/mcp': async (a) => {
      if (a === 'reload') await mcpTools(true);
      const st = mcpStatus();
      if (!st.length) return log('Tambahkan "mcp" di ~/.reycode/extra.json, lalu /mcp reload');
      st.forEach((x) => log(x.ok ? `${x.name}: ${x.tools} tool` : `${x.name}: GAGAL ${x.error}`));
    },
    '/hooks': () => log(agent.hooks()),
    '/profile': (a) => {
      const [sub, name] = a.split(' ');
      if (sub === 'save' && name) log(`Profil disimpan: ${saveProfile(cfg, name)}`);
      else if (sub === 'use' && name) log(`Profil aktif: ${applyProfile(cfg, name)} · ${cfg.model}`);
      else if (sub === 'delete' && name) log(deleteProfile(name) ? 'Profil dihapus' : 'Profil tidak ditemukan');
      else log(listProfiles().map((n) => `${n === cfg.profile ? '● ' : '  '}${n}`).join('\n') || 'Belum ada profil. /profile save <nama>');
    },
    '/paste': async () => { pendingImages.push(await clipboardImage()); log(`Gambar clipboard dilampirkan (${pendingImages.length})`); },
    '/map': () => log(agent.map()),
    '/memory': (a) => log(a === 'clear' ? (agent.forgetMemory() ? 'Memori proyek dihapus' : 'Memori sudah kosong') : agent.memory()),
    '/remember': (a) => { if (!a) return log('/remember <catatan>'); agent.remember(a); log('Tersimpan ke memori proyek'); },
    '/image': (a) => { pendingImages.push(loadImage(a, cfg.workspace)); log(`Gambar dilampirkan (${pendingImages.length}), terkirim bersama pesan berikutnya`); },
    '/policy': (a) => {
      const [sub, n] = a.split(' ');
      if (sub === 'remove') { savePolicies(cfg, (cfg.policies || []).filter((_, i) => i !== Number(n) - 1)); log('Kebijakan dihapus'); }
      else if (sub === 'clear') { savePolicies(cfg, []); log('Semua kebijakan dihapus'); }
      else if (sub === 'allow' || sub === 'deny') { savePolicies(cfg, [...(cfg.policies || []), parsePolicy(a)]); log('Kebijakan disimpan'); }
      else log(formatPolicies(cfg.policies));
    },
    '/doctor': async () => log(await doctor(cfg)),
    '/status': () => log(agent.status()),
    '/compact': async () => log(await agent.compactNow()),
    '/temp': (a) => { if (a) saveGeneration(cfg, { temperature: a === 'clear' ? null : a }); log(`Temperature: ${cfg.temperature ?? '(bawaan provider)'} · /temp 0.7 atau /temp clear`); },
    '/maxtokens': (a) => { if (a) saveGeneration(cfg, { maxTokens: a === 'clear' ? null : a }); log(`Max token: ${cfg.maxTokens ?? '(bawaan provider)'} · /maxtokens 4096 atau /maxtokens clear`); },
    '/update': async () => log(updateNotice(await checkUpdate({ force: true }))),
    '/git': async () => log(await agent.git()),
    '/commit': async (a) => log(await agent.commit(a)),
    '/checkpoints': () => log(agent.checkpoints().map((x, i) => `${i + 1}. ${x.at.slice(0, 19).replace('T', ' ')} · ${x.files} file · ${x.label}`).join('\n') || 'Belum ada checkpoint'),
    '/restore': (a) => log(agent.restore(a)),
    '/cost': () => log(agent.cost()),
    '/price': (a) => {
      const [sub, model, inp, out] = a.split(' ');
      if (sub === 'set' && model && inp !== undefined) { savePrices(cfg, { ...(cfg.prices || {}), [model]: { input: Number(inp) || 0, output: Number(out) || 0 } }); log(`Harga ${model} disimpan`); }
      else log(Object.entries(cfg.prices || {}).map(([m, v]) => `${m}: masuk $${v.input}/1jt, keluar $${v.output}/1jt`).join('\n') || 'Belum ada harga. /price set <model> <masuk> <keluar>');
    },
    '/undo': async () => log(await agent.undo()),
    '/redo': async () => log(await agent.redo()),
    '/cd': (a) => { if (!a) return log(cfg.workspace); cfg.workspace = a.startsWith('/') ? a : `${cfg.workspace}/${a}`; agent.reset(); log(`Folder: ${cfg.workspace}`); },
    '/sessions': (a) => { found = listSessions(a); if (!found.length) log('Tidak ada sesi yang cocok'); found.forEach((s, i) => log(`${i + 1}. ${s.title}`)); },
    '/rename': (a) => { if (!a) return log('/rename <judul baru>'); saveSession(id, agent.messages, a); log(`Judul sesi: ${a}`); },
    '/delete-session': (a) => { const s = found[a - 1]; if (!s) return log('Jalankan /sessions lalu /delete-session <nomor>'); log(deleteSession(s.id) ? `Sesi dihapus: ${s.title}` : 'Gagal menghapus'); found = listSessions(); },
    '/export': () => { saveSession(id, agent.messages); const md = exportSessionMarkdown(id); const f = path.join(cfg.workspace, `reycode-sesi-${id}.md`); fs.writeFileSync(f, md); log(`Diekspor: ${f}`); },
    '/resume': (a) => {
      const s = found[a - 1], m = s && loadSession(s.id);
      if (!m) return log('Jalankan /sessions dulu');
      agent.load(m); id = s.id; lines = [];
      m.filter((x) => x.content && x.role !== 'system' && x.role !== 'tool').forEach((x) => log(`${x.role === 'user' ? c.violet('┃ ') : ''}${x.content}`));
    },
    '/theme': (a) => { if (setTheme(a)) setExtra({ theme: a }); else log(`Tema: ${Object.keys(THEMES).join(', ')} atau /theme #ff8800`); },
    '/exit': () => quit(),
  };

  const panel = bg(28, 28, 28); const sidePanel = bg(22, 22, 22); let tick = 0;
  setInterval(() => { if (abort) { tick++; draw(); } }, 120).unref?.();
  const matches = () => Object.keys(CMD).filter((k) => k.includes(editor.text));
  let fileCache = null;
  const projectFiles = () => {
    if (fileCache && Date.now() - fileCache.at < 5000) return fileCache.list;
    const ignored = loadIgnore(agent.dir);
    const list = [];
    const walk = (cur, depth) => {
      if (list.length >= 500 || depth > 4) return;
      let entries = [];
      try { entries = fs.readdirSync(cur, { withFileTypes: true }); } catch { return; }
      for (const e of entries) {
        const rel = path.relative(agent.dir, path.join(cur, e.name));
        if (ignored(rel, e.isDirectory()) || e.name.startsWith('.') || e.name === 'node_modules') continue;
        if (e.isDirectory()) walk(path.join(cur, e.name), depth + 1);
        else list.push(rel);
      }
    };
    walk(agent.dir, 0);
    fileCache = { at: Date.now(), list };
    return list;
  };
  const atQuery = () => {
    const m = /(?:^|\s)@([\w./-]*)$/.exec(editor.text.slice(0, editor.cursor));
    return m ? m[1] : null;
  };
  const fileMatches = () => {
    const q = atQuery();
    if (q === null) return [];
    return projectFiles().filter((f) => f.toLowerCase().includes(q.toLowerCase())).slice(0, 6);
  };

  function draw() {
    const W = process.stdout.columns || 80, H = process.stdout.rows || 24;
    const home = !lines.length && !pal;
    const side = !home && W >= 110 ? 34 : 0;
    const main = W - side - 4;
    const bw = home ? Math.min(76, main) : main;
    const left = ' '.repeat(home ? (W - bw) >> 1 : 2);
    const color = cfg.mode === 'plan' ? c.yellow : c.violet;
    const row = (t = '') => color('┃') + panel(pad('  ' + t, bw - 1));
    const host = new URL(cfg.baseUrl).host;
    const rawChars = [...editor.text];
    const masked = setup?.step === 'key' ? [...'•'.repeat(rawChars.length)]
      : editor.text.startsWith('/key ') ? [...('/key ' + '•'.repeat(Math.max(0, rawChars.length - 5)))]
      : editor.text.startsWith('/fallback key ') ? [...(editor.text.replace(/(\/fallback key \d+ ).*/, '$1') + '•'.repeat(Math.max(0, rawChars.length - editor.text.replace(/(\/fallback key \d+ ).*/, '$1').length)))]
      : rawChars;
    const withCursor = [...masked.slice(0, editor.cursor), '█', ...masked.slice(editor.cursor)].join('');
    const inputRows = editor.text
      ? withCursor.split('\n').flatMap((l) => wrap(l, bw - 5)).slice(-6)
      : [c.gray(setup ? (setup.step === 'provider' ? '█ Nomor/nama provider atau base URL...' : setup.step === 'key' ? '█ API key (tersembunyi)...' : '█ Nama model (Enter = bawaan)...') : '█ Ask anything...  "Perbaiki TODO di codebase"')];
    const argLines = ask ? (ask.preview || approvalText(ask.name, ask.args)).split('\n').flatMap((l) => wrap(l, bw - 5)) : [];
    const argView = Math.max(3, Math.min(argLines.length, H - 12));
    if (ask) ask.off = Math.max(0, Math.min(ask.off || 0, argLines.length - argView));
    const boxed = ask
      ? [row(), row(c.yellow(`△ Izin diperlukan: ${ask.name}`.slice(0, bw - 4))),
         ...argLines.slice(ask.off, ask.off + argView).map((l) => row(ask.preview && l.startsWith('+ ') ? c.green(l) : ask.preview && l.startsWith('- ') ? c.red(l) : l)),
         ...(argLines.length > argView ? [row(c.gray(`PgUp/PgDn lihat argumen (${ask.off + 1}-${Math.min(argLines.length, ask.off + argView)}/${argLines.length})`))] : []),
         row(), row('y sekali   a selalu (aksi sama persis)   n tolak'), row()]
      : [row(), ...inputRows.map(row), row(), row(`${color('●')} ${color(cfg.mode === 'plan' ? 'Plan' : 'Build')} ${c.gray('·')} ${cfg.model.slice(0, 30)} ${c.gray('· ' + host.slice(0, Math.max(0, bw - 48)))}${cfg.profile ? c.gray(' · profil ' + cfg.profile) : ''}`), row()];
    const slash = !pal && editor.text.startsWith('/') && !editor.text.includes(' ') && !editor.text.includes('\n') ? matches().slice(0, 6).map((k) => row(c.violet(k))) : [];
    const fileRows = !pal && !ask ? fileMatches().map((f, i) => row((i === 0 ? c.violet('› @' + f) : c.gray('  @' + f)) + (i === 0 ? c.gray('  Tab pilih') : ''))) : [];
    const spin = '⠋⠙⠹⠸⠼⠴⠦⠧⠇⠏'[tick % 10];
    const keys = abort ? `${spin} bekerja...   ctrl+c hentikan` : isNarrow(W) ? 'tab mode   ctrl+p perintah' : 'tab agents   ctrl+p commands   ↑↓ riwayat   @file';
    const bottom = [...slash, ...fileRows, ...boxed, ' '.repeat(Math.max(0, bw - keys.length)) + c.gray(keys)].map((l) => left + l);
    const foot = '  ' + pad(c.gray(agent.dir.slice(-(W - 30))), W - 24) + c.gray(`±${agent.contextEstimate} tok  `) + c.gray(VERSION);

    let view;
    if (home) {
      const logo = ['█▀█ █▀▀ █▄█ █▀▀ █▀█ █▀▄ █▀▀', '█▀▄ ██▄  █  █▄▄ █▄█ █▄▀ ██▄'].map((l) => ' '.repeat(Math.max(0, (W - 28) >> 1)) + c.gray(l.slice(0, 12)) + c.bold(l.slice(12)));
      const tipText = isNarrow(W) ? '/help perintah · @file konteks' : 'ketik /help untuk perintah, /theme untuk warna, Tab untuk Plan/Build';
      const tip = ' '.repeat(Math.max(0, (W - tipText.length - 6) >> 1)) + c.violet('● Tip ') + c.gray(tipText);
      const top = Math.max(0, (H - logo.length - bottom.length - 5) >> 1);
      view = [...Array(top).fill(''), ...logo, '', ...bottom, '', tip];
      while (view.length < H - 2) view.push('');
    } else {
      const height = Math.max(1, H - bottom.length - 3);
      let body = lines.flatMap((l) => wrap(l, main));
      if (pal) {
        const list = matches();
        pal.i = Math.max(0, Math.min(pal.i, list.length - 1));
        const from = Math.max(0, pal.i - height + 4);
        body = [c.bold('Perintah') + c.gray('   esc tutup'), c.gray('Cari: ') + editor.text, '', ...list.slice(from, from + height - 3).map((k) => (list[pal.i] === k ? c.violet('› ' + k) : '  ' + k))];
      }
      scroll = Math.min(scroll, Math.max(0, body.length - height));
      view = body.slice(Math.max(0, body.length - height - scroll), body.length - scroll);
      while (view.length < height) view.push('');
      view = [...view.map((l) => '  ' + l), '', ...bottom];
    }
    if (side) {
      const pct = Math.min(100, Math.round(agent.contextEstimate / (cfg.contextLimit || 60000) * 100));
      const info = ['', c.bold('ReyCode'), c.gray(agent.dir.split('/').at(-1) || agent.dir), '',
        c.bold('Context'), c.gray(`± ${agent.contextEstimate} tokens`), c.gray(`${pct}% used`),
        c.gray(agent.cost().split('\n').at(-1).slice(0, side - 4)), '',
        c.bold('Agent'), c.gray(`${cfg.mode === 'plan' ? 'Plan' : 'Build'} · ${cfg.model}`.slice(0, side - 4)),
        c.gray(host.slice(0, side - 4)), '',
        c.bold('MCP'), c.gray(Object.keys(getExtra().mcp).join(', ').slice(0, side - 4) || 'tidak ada'), '',
        c.bold('Profil'), c.gray(cfg.profile || '(default)'), '',
        c.bold('Checkpoint'), c.gray(`${agent.checkpoints().length} tersimpan`)];
      view = view.map((l, i) => pad(l, W - side) + sidePanel(pad('  ' + (info[i] || ''), side)));
    }
    process.stdout.write('\x1b[H' + [...view.slice(0, H - 2), foot].map((l) => l + '\x1b[K').join('\n') + '\x1b[J');
  }

  async function run(text) {
    for (const [, f] of text.matchAll(/(?:^|\s)@(\S+)/g)) {
      if (await needsApproval({ ...cfg, workspace: agent.dir }, 'read_file', { path: f })) continue;
      const body = await runTool({ ...cfg, workspace: agent.dir }, 'read_file', { path: f }).catch(() => null);
      if (body !== null) text += `\n\nIsi ${f}:\n\`\`\`\n${body.slice(0, 20000)}\n\`\`\``;
    }
    abort = new AbortController();
    log(`\n${c.violet('┃')}\n${c.violet('┃')}  ${text}\n${c.violet('┃')}\n`);
    const md = createRenderer(log);
    try {
      const images = pendingImages; pendingImages = [];
      await agent.send(text, {
        images,
        signal: abort.signal,
        onText: (t) => { md.push(t); draw(); },
        onTool: (n, a) => { md.end(); log(c.gray(`◆ ${n} `) + c.gray(JSON.stringify(a).slice(0, 110))); draw(); },
        onResult: (r) => { log(c.gray('  └ ' + r.split('\n')[0].slice(0, 100))); draw(); },
        onUsage: (u) => { if (u.total_tokens) log(c.gray(`  ${u.total_tokens} token`)); },
        onNotice: (t) => log(c.yellow(t)),
        approve: (name, args, preview) => always.has(approvalKey(name, args)) || new Promise((done) => {
          const end = (ok) => { ask = null; done(ok); };
          ask = { name, args, preview, end, off: 0 };
          abort.signal.addEventListener('abort', () => end(false), { once: true });
          draw();
        }),
      });
      md.end();
      saveSession(id, agent.messages);
    } catch (e) { md.end(); log(c.red(e.name === 'AbortError' ? 'Dihentikan.' : e.message)); try { saveSession(id, agent.messages); } catch { /* abaikan */ } }
    abort = null;
    draw();
  }

  const quit = () => { process.stdout.write('\x1b[?2004l\x1b[?25h\x1b[?1049l'); process.exit(0); };
  let pasteBuf = null; // bracketed paste: tempelan multi-baris tidak ke-submit di tengah
  async function onKey(str, key = {}) {
    if (pasteBuf !== null) return;
    if (key.ctrl && key.name === 'c') return abort ? abort.abort() : quit();
    if (ask) {
      const k = str?.toLowerCase();
      if (key.name === 'pageup') ask.off = Math.max(0, (ask.off || 0) - 8);
      else if (key.name === 'pagedown') ask.off = (ask.off || 0) + 8;
      else {
        if (k === 'a') always.add(approvalKey(ask.name, ask.args));
        if (['y', 'a', 'n'].includes(k) || key.name === 'escape') ask.end(k === 'y' || k === 'a');
      }
    } else if (key.ctrl && key.name === 'p') { pal = pal ? null : { i: 0 }; editor.clear(); }
    else if (pal && ['up', 'down', 'escape', 'return'].includes(key.name)) {
      if (key.name === 'up') pal.i--;
      else if (key.name === 'down') pal.i++;
      else { const pick = key.name === 'return' && matches()[pal.i]; pal = null; editor.set(pick ? pick + ' ' : ''); }
    } else if (key.name === 'pageup') scroll += 8;
    else if (key.name === 'pagedown') scroll = Math.max(0, scroll - 8);
    else if (key.name === 'backspace') editor.backspace();
    else if (key.name === 'delete') editor.del();
    else if (key.name === 'left') key.meta || key.ctrl ? editor.wordLeft() : editor.left();
    else if (key.name === 'right') key.meta || key.ctrl ? editor.wordRight() : editor.right();
    else if (key.name === 'home' || (key.ctrl && key.name === 'a')) editor.home();
    else if (key.name === 'end' || (key.ctrl && key.name === 'e')) editor.end();
    else if (key.ctrl && key.name === 'w') editor.deleteWord();
    else if (key.ctrl && key.name === 'u') editor.clear();
    else if (key.name === 'up') editor.up();
    else if (key.name === 'down') editor.down();
    else if ((key.meta && key.name === 'return') || (key.ctrl && key.name === 'j')) editor.insert('\n');
    else if (key.name === 'tab') {
      const hit = editor.text.startsWith('/') && Object.keys(CMD).find((k) => k.startsWith(editor.text));
      if (hit) editor.set(hit + ' '); else cfg.mode = cfg.mode === 'plan' ? 'build' : 'plan';
    } else if (key.name === 'return') {
      if (abort || !editor.text.trim()) return;
      const text = editor.submit().trim();
      scroll = 0;
      if (setup) {
        try {
          if (setup.step === 'provider') {
            if (!text) throw new Error('Provider wajib dipilih');
            setup = { step: 'key', provider: text };
            log(c.violet('┃ ') + `Provider: ${text}`);
            log('Masukkan API key-nya (tidak ditampilkan):');
          } else if (setup.step === 'key') {
            applySetup(cfg, { provider: setup.provider, apiKey: text });
            setup = { step: 'model', provider: setup.provider };
            log(c.green('API key tersimpan lokal.'));
            log(`Model (Enter = ${cfg.model}, atau ketik nama model lain):`);
          } else {
            if (text) saveProvider(cfg, { model: text });
            setup = null;
            log(c.green(`Siap. Provider ${cfg.baseUrl} · model ${cfg.model}`));
            log('Ketik tugasmu, atau /help untuk daftar perintah.');
          }
        } catch (e) { log(c.red(e.message)); }
        draw();
        return;
      }
      const [cmd, ...rest] = text.split(' ');
      if (cmd.startsWith('/') && !text.includes('\n')) { try { await (CMD[cmd] || CMD['/help'])(rest.join(' ').trim()); } catch (e) { log(c.red(e.message)); } }
      else return run(text);
    } else if (str && !key.ctrl && !key.meta) editor.insert(str.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, ' '));
    draw();
  }

  process.stdin.on('data', (chunk) => {
    const str = chunk.toString();
    if (pasteBuf === null && !str.includes('\x1b[200~')) return;
    pasteBuf = (pasteBuf || '') + str;
    if (pasteBuf.includes('\x1b[201~')) {
      const content = pasteBuf.split('\x1b[200~')[1]?.split('\x1b[201~')[0] || '';
      pasteBuf = null;
      editor.insert(content);
      draw();
    }
  });
  readline.emitKeypressEvents(process.stdin);
  process.stdin.setRawMode(true);
  process.stdout.write('\x1b[?1049h\x1b[?25l\x1b[?2004h');
  process.on('exit', () => process.stdout.write('\x1b[?2004l\x1b[?25h\x1b[?1049l'));
  process.stdin.on('keypress', onKey).resume();
  process.stdout.on('resize', draw);
  if (setup) {
    log(c.bold('Selamat datang di ReyCode'));
    log('Sebelum mulai, pilih API provider dan masukkan API key-nya.');
    log('Key tersimpan lokal di ~/.reycode/config.json (izin 600).');
    log('');
    log(providerList());
    log('');
    log('Ketik nomor/nama provider atau base URL kustom, lalu Enter:');
  } else {
    if (isTermux()) log(c.gray('Mode Termux: TUI ringkas aktif. /doctor untuk cek lingkungan.'));
    checkUpdate().then((latest) => { if (latest) { log(c.yellow(updateNotice(latest))); draw(); } }).catch(() => {});
  }
  draw();
}
