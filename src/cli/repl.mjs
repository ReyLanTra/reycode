import readline from 'node:readline/promises';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createAgent } from '../agent.mjs';
import { listModels } from '../api.mjs';
import { PRESETS, saveProvider, saveFallbacks, savePrices, savePolicies, saveGeneration, listProfiles, saveProfile, applyProfile, deleteProfile } from '../config.mjs';
import { parsePolicy, formatPolicies } from '../policy.mjs';
import { loadImage } from '../image.mjs';
import { runTool, needsApproval } from '../tools.mjs';
import { c, box, banner, width, spinner } from './ui.mjs';
import { createRenderer } from './markdown.mjs';
import { approvalKey, approvalText } from '../approval.mjs';
import { saveSession, loadSession, listSessions, deleteSession, exportSessionMarkdown, mcpTools, mcpStatus } from '../extra.mjs';
import { needsSetup, applySetup, providerList } from '../setup.mjs';
import { doctor } from '../doctor.mjs';
import { checkUpdate, updateNotice } from '../update.mjs';
import { clipboardImage } from '../clipboard.mjs';

export async function chooseMode() {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  console.log(box([c.bold('ReyCode'), '', `${c.cyan('1')}  CLI di terminal`, `${c.cyan('2')}  Website lokal`]));
  const a = await rl.question(c.violet('Pilih (1/2): '));
  rl.close();
  return a.trim() === '2' ? 'web' : 'cli';
}

const HELP = {
  '/connect': 'atur provider, API key, model', '/fallback': 'provider cadangan: list/add/remove/clear', '/models': 'daftar dan pilih model', '/model': '<nama> model kustom',
  '/plan': 'mode baca saja', '/build': 'mode bisa mengubah', '/undo': 'batalkan perubahan file', '/redo': 'terapkan lagi',
  '/git': 'status git', '/commit': '[pesan] commit semua perubahan', '/checkpoints': 'daftar checkpoint', '/restore': '[nomor] pulihkan checkpoint',
  '/cost': 'pemakaian token + estimasi biaya', '/policy': 'allow|deny <tool> [pola], remove <nomor>, clear', '/image': '<path> lampirkan gambar ke pesan berikutnya', '/price': 'set <model> <masuk> <keluar> per 1jt token',
  '/new': 'obrolan baru', '/sessions': '[kata] cari sesi', '/resume': '<nomor> lanjutkan sesi', '/rename': '<judul> sesi ini', '/delete-session': '<nomor>', '/export': 'ekspor sesi ke Markdown', '/mcp': '[reload] status MCP',
  '/doctor': 'cek kesehatan instalasi', '/status': 'status agent/provider/konteks', '/compact': 'ringkas konteks sekarang', '/temp': '[0-2|clear] temperature', '/maxtokens': '[n|clear] batas token jawaban', '/paste': 'lampirkan gambar clipboard', '/map': 'peta repo', '/memory': '[clear] memori proyek', '/remember': '<catatan> simpan ke memori proyek', '/update': 'cek versi terbaru di npm', '/init': 'buat AGENTS.md', '/cd': '<folder> pindah kerja', '/help': 'bantuan', '/exit': 'keluar',
};

export async function startRepl(cfg, once) {
  let agent = createAgent(cfg), id = Date.now(), abort = null, sessions = [], pendingImages = [];
  const always = new Set();
  const rl = readline.createInterface({
    input: process.stdin, output: process.stdout,
    completer: (l) => {
      if (!l) { cfg.mode = cfg.mode === 'plan' ? 'build' : 'plan'; process.stdout.write(`\n${c.yellow('mode: ' + cfg.mode)}\n`); return [[], l]; }
      return [Object.keys(HELP).filter((k) => k.startsWith(l)), l];
    },
  });
  rl.on('SIGINT', () => (abort ? abort.abort() : process.exit(0)));
  rl.on('close', () => process.exit(0));

  async function secret(q) {
    const orig = rl._writeToOutput;
    process.stdout.write(q);
    rl._writeToOutput = () => {};
    const v = await rl.question('');
    rl._writeToOutput = orig;
    process.stdout.write('\n');
    return v.trim();
  }

  async function pickModel() {
    try {
      const list = await listModels(cfg);
      list.slice(0, 60).forEach((m, i) => console.log(`${c.cyan(String(i + 1).padStart(3))}  ${m}`));
      const a = (await rl.question('Nomor atau nama model (Enter = tetap): ')).trim();
      if (a) saveProvider(cfg, { model: list[a - 1] || a });
    } catch (e) { console.log(c.red(e.message)); }
  }

  async function connect() {
    const names = Object.keys(PRESETS);
    names.forEach((n, i) => console.log(`${c.cyan(String(i + 1).padStart(3))}  ${n.padEnd(12)}${c.gray(PRESETS[n])}`));
    const a = (await rl.question('Nomor preset atau base URL kustom: ')).trim();
    if (a) saveProvider(cfg, { baseUrl: PRESETS[names[a - 1]] || a });
    saveProvider(cfg, { apiKey: await secret('API key (tersembunyi, Enter = lewati): ') });
    await pickModel();
  }

  async function ask(text) {
    // @file menyertakan isi file (hanya di dalam folder kerja)
    for (const [, f] of text.matchAll(/(?:^|\s)@(\S+)/g)) {
      if (await needsApproval(cfg, 'read_file', { path: f })) continue;
      const body = await runTool(cfg, 'read_file', { path: f }).catch(() => null);
      if (body !== null) text += `\n\nIsi ${f}:\n\`\`\`\n${body.slice(0, 20000)}\n\`\`\``;
    }
    abort = new AbortController();
    const md = createRenderer(), t0 = Date.now();
    let tokens = 0;
    const save = async () => saveSession(id, agent.messages);
    let stop = spinner('berpikir... (Ctrl+C berhenti)');
    const halt = () => { stop(); stop = () => {}; };
    try {
      const images = pendingImages; pendingImages = [];
      await agent.send(text, {
        images,
        signal: abort.signal,
        onText: (t) => { halt(); md.push(t); },
        onTool: (n, a) => { halt(); md.end(); console.log(`${c.violet('│')} ${c.bold(n)} ${c.gray(JSON.stringify(a).slice(0, width() - n.length - 4))}`); },
        onUsage: (u) => { tokens += u.total_tokens || 0; },
        onNotice: (t) => console.log(c.yellow(t)),
        approve: async (n, a, preview) => {
          const key = approvalKey(n, a);
          if (always.has(key)) return true;
          // Diff (bila ada) atau argumen utuh; baris panjang dipecah, tidak dipotong.
          const w = Math.max(20, width() - 4);
          const body = preview || approvalText(n, a);
          const rows = body.split('\n').flatMap((l) => (l.match(new RegExp(`.{1,${w}}`, 'g')) || [''])
            .map((x) => preview && x.startsWith('+ ') ? c.green(x) : preview && x.startsWith('- ') ? c.red(x) : x));
          console.log(box([c.yellow(`Izinkan ${n}${a.path ? ' ' + a.path : ''}?`), ...rows], c.yellow));
          const r = (await rl.question('y = sekali, a = selalu untuk aksi yang sama persis, N = tolak: ', { signal: abort.signal })).trim().toLowerCase();
          if (r === 'a') always.add(key);
          return r === 'y' || r === 'a';
        },
        onResult: (r) => { console.log(`${c.violet('│')} ${c.gray(r.split('\n')[0].slice(0, width() - 4))}`); stop = spinner('melanjutkan...'); },
      });
      halt(); md.end();
      console.log(c.gray(`■ ${cfg.mode} · ${cfg.model} · ${((Date.now() - t0) / 1000).toFixed(1)}s${tokens ? ` · ${tokens} token` : ` · konteks ±${agent.contextEstimate} token (estimasi)`}`));
      await save();
    } catch (e) {
      halt(); md.end();
      console.log(c.red(e.name === 'AbortError' ? 'Dihentikan.' : e.message));
      await save().catch(() => {}); // sesi tetap tersimpan walau error di tengah
    }
    abort = null;
  }

  if (needsSetup(cfg)) {
    if (once || !process.stdin.isTTY) {
      console.error('ReyCode belum diatur: provider dan API key wajib diisi dulu. Jalankan `reycode` di terminal dan ikuti wizard awal, atau set REYCODE_API_KEY.');
      process.exit(2);
    }
    console.log(box([c.bold('Selamat datang di ReyCode'), '', 'Sebelum mulai, pilih API provider dan masukkan API key-nya.', 'Key tersimpan lokal di ~/.reycode/config.json (izin 600).']));
    for (;;) {
      try {
        console.log(providerList());
        const provider = (await rl.question('Nomor/nama provider atau base URL kustom: ')).trim();
        if (!provider) throw new Error('Provider wajib dipilih');
        const apiKey = await secret('API key (tersembunyi): ');
        applySetup(cfg, { provider, apiKey });
        break;
      } catch (e) { console.log(c.red(e.message)); }
    }
    await pickModel();
    console.log(c.green(`Siap. Provider ${cfg.baseUrl} · model ${cfg.model}`));
  }
  console.log(banner(cfg));
  checkUpdate().then((latest) => { if (latest) console.log(c.yellow(updateNotice(latest))); }).catch(() => {});
  if (once) { await ask(once); return rl.close(); }

  for (;;) {
    const color = cfg.mode === 'plan' ? c.yellow : c.violet;
    console.log(`\n${color('┃')} ${c.bold(cfg.mode === 'plan' ? 'Plan' : 'Build')}  ${cfg.model}  ${c.gray(new URL(cfg.baseUrl).host)}\n${color('┃')} ${c.gray('Tab: ganti mode/lengkapi  /help  @file  !shell')}`);
    const input = (await rl.question(`${color('┃')} `)).trim();
    const [cmd, ...rest] = input.split(' ');
    const arg = rest.join(' ');
    if (!input) continue;
    try {
      if (cmd === '/exit') break;
      else if (cmd === '/help') console.log(box(Object.entries(HELP).map(([k, v]) => `${c.cyan(k.padEnd(11))}${v}`)));
      else if (cmd === '/connect') await connect();
      else if (cmd === '/fallback') {
        const [sub, n] = arg.split(' ');
        if (sub === 'add') {
          const names = Object.keys(PRESETS);
          names.forEach((x, i) => console.log(`${c.cyan(String(i + 1).padStart(3))}  ${x.padEnd(12)}${c.gray(PRESETS[x])}`));
          const a = (await rl.question('Nomor preset atau base URL cadangan: ')).trim();
          const model = (await rl.question('Model cadangan: ')).trim();
          if (a && model) {
            saveFallbacks(cfg, [...(cfg.fallbacks || []), { baseUrl: PRESETS[names[a - 1]] || a, model, apiKey: await secret('API key cadangan (tersembunyi): ') }]);
            console.log(c.green('Fallback ditambahkan'));
          }
        } else if (sub === 'remove') { saveFallbacks(cfg, (cfg.fallbacks || []).filter((_, i) => i !== Number(n) - 1)); console.log(c.green('Fallback dihapus')); }
        else if (sub === 'clear') { saveFallbacks(cfg, []); console.log(c.green('Semua fallback dihapus')); }
        else console.log((cfg.fallbacks || []).map((f, i) => `${i + 1}. ${f.baseUrl} · ${f.model} · key ${f.apiKey ? 'terisi' : 'kosong'}`).join('\n') || 'Belum ada fallback. /fallback add');
      }
      else if (cmd === '/models') await pickModel();
      else if (cmd === '/model') { if (!arg) console.log(c.gray(`Model sekarang: ${cfg.model}. Pakai /model <nama> atau /models`)); else { saveProvider(cfg, { model: arg }); console.log(c.green(cfg.model)); } }
      else if (cmd === '/plan' || cmd === '/build') cfg.mode = cmd.slice(1);
      else if (cmd === '/hooks') console.log(agent.hooks());
      else if (cmd === '/profile') {
        const [sub, name] = arg.split(' ');
        if (sub === 'save' && name) console.log(c.green(`Profil disimpan: ${saveProfile(cfg, name)}`));
        else if (sub === 'use' && name) console.log(c.green(`Profil aktif: ${applyProfile(cfg, name)} · ${cfg.model}`));
        else if (sub === 'delete' && name) console.log(deleteProfile(name) ? c.green('Profil dihapus') : c.gray('Profil tidak ditemukan'));
        else console.log(listProfiles().map((n) => `${n === cfg.profile ? '● ' : '  '}${n}`).join('\n') || 'Belum ada profil. /profile save <nama>');
      }
      else if (cmd === '/image') { pendingImages.push(loadImage(arg, cfg.workspace)); console.log(c.green(`Gambar dilampirkan (${pendingImages.length}), terkirim bersama pesan berikutnya`)); }
      else if (cmd === '/policy') {
        const [sub, n] = arg.split(' ');
        if (sub === 'remove') { savePolicies(cfg, (cfg.policies || []).filter((_, i) => i !== Number(n) - 1)); console.log(c.green('Kebijakan dihapus')); }
        else if (sub === 'clear') { savePolicies(cfg, []); console.log(c.green('Semua kebijakan dihapus')); }
        else if (sub === 'allow' || sub === 'deny') { savePolicies(cfg, [...(cfg.policies || []), parsePolicy(arg)]); console.log(c.green('Kebijakan disimpan')); }
        else console.log(formatPolicies(cfg.policies));
      }
      else if (cmd === '/git') console.log(await agent.git());
      else if (cmd === '/commit') console.log(c.green(await agent.commit(arg)));
      else if (cmd === '/checkpoints') console.log(agent.checkpoints().map((x, i) => `${i + 1}. ${x.at.slice(0, 19).replace('T', ' ')} · ${x.files} file · ${x.label}`).join('\n') || 'Belum ada checkpoint');
      else if (cmd === '/restore') console.log(c.green(agent.restore(arg)));
      else if (cmd === '/cost') console.log(agent.cost());
      else if (cmd === '/price') {
        const [sub, model, inp, out] = arg.split(' ');
        if (sub === 'set' && model && inp !== undefined) { savePrices(cfg, { ...(cfg.prices || {}), [model]: { input: Number(inp) || 0, output: Number(out) || 0 } }); console.log(c.green(`Harga ${model} disimpan`)); }
        else console.log(Object.entries(cfg.prices || {}).map(([m, v]) => `${m}: masuk $${v.input}/1jt, keluar $${v.output}/1jt`).join('\n') || 'Belum ada harga. /price set <model> <masuk> <keluar>');
      }
      else if (cmd === '/undo') console.log(await agent.undo());
      else if (cmd === '/redo') console.log(await agent.redo());
      else if (cmd === '/new') { agent.reset(); id = Date.now(); console.clear(); console.log(banner(cfg)); }
      else if (cmd === '/sessions') {
        sessions = listSessions(arg);
        if (!sessions.length) console.log(c.gray('Tidak ada sesi yang cocok'));
        sessions.forEach((s, i) => console.log(`${c.cyan(i + 1)}  ${s.title}`));
      } else if (cmd === '/resume') {
        const s = sessions[arg - 1], m = s && loadSession(s.id);
        if (!m) console.log(c.gray('Jalankan /sessions lalu /resume <nomor>'));
        else { agent.load(m); id = s.id; console.log(c.green('Sesi dimuat')); }
      } else if (cmd === '/rename') { if (!arg) console.log(c.gray('/rename <judul baru>')); else { saveSession(id, agent.messages, arg); console.log(c.green(`Judul sesi: ${arg}`)); } }
      else if (cmd === '/delete-session') { const s = sessions[arg - 1]; console.log(s && deleteSession(s.id) ? c.green(`Sesi dihapus: ${s.title}`) : c.gray('Jalankan /sessions lalu /delete-session <nomor>')); sessions = listSessions(); }
      else if (cmd === '/export') { saveSession(id, agent.messages); const f = path.join(cfg.workspace, `reycode-sesi-${id}.md`); await fs.writeFile(f, exportSessionMarkdown(id)); console.log(c.green(`Diekspor: ${f}`)); }
      else if (cmd === '/mcp') {
        if (arg === 'reload') await mcpTools(true);
        const st = mcpStatus();
        console.log(st.length ? st.map((x) => x.ok ? `${x.name}: ${x.tools} tool` : `${x.name}: GAGAL ${x.error}`).join('\n') : 'Tambahkan "mcp" di ~/.reycode/extra.json, lalu /mcp reload');
      } else if (cmd === '/init') await ask('Pelajari proyek ini lalu buat AGENTS.md ringkas berisi struktur, perintah, dan gaya kode.');
      else if (cmd === '/cd') {
        const dir = path.resolve(cfg.workspace, arg);
        if (!(await fs.stat(dir)).isDirectory()) throw new Error('Bukan folder');
        cfg.workspace = dir; agent = createAgent(cfg); id = Date.now(); always.clear(); console.log(c.green(dir));
      } else if (input.startsWith('!')) console.log(await runTool({ ...cfg, mode: 'build' }, 'run_command', { command: input.slice(1) }));
      else await ask(input);
    } catch (e) { console.log(c.red(e.message)); }
  }
  rl.close();
}
