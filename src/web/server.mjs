import http from 'node:http';
import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { exec } from 'node:child_process';
import { getExtra, setExtra, saveSession, loadSession, listSessions, deleteSession, renameSession } from '../extra.mjs';
import { createAgent } from '../agent.mjs';
import { listModels } from '../api.mjs';
import { ROOT, PRESETS, saveProvider, saveFallbacks, savePrices, savePolicies, listProfiles, saveProfile, applyProfile, deleteProfile } from '../config.mjs';
import { parsePolicy, formatPolicies } from '../policy.mjs';
import { validDataUrl } from '../image.mjs';

const TYPES = { '/': ['index.html', 'text/html'], '/style.css': ['style.css', 'text/css'], '/app.js': ['app.js', 'text/javascript'] };
const SECURITY = {
  'Content-Security-Policy': "default-src 'self'; style-src 'self'; script-src 'self'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cache-Control': 'no-store',
};

export function startWeb(cfg, port) {
  const token = crypto.randomBytes(16).toString('hex');
  const chats = new Map(), pending = new Map();
  // State per chat: tiap chat punya salinan config sendiri (mode/model),
  // perubahan di satu chat tidak bocor ke chat lain.
  const getChat = (id) => {
    if (!chats.has(id)) {
      const chatCfg = { ...cfg, fallbacks: (cfg.fallbacks || []).map((f) => ({ ...f })), prices: { ...(cfg.prices || {}) }, policies: [...(cfg.policies || [])] };
      chats.set(id, { agent: createAgent(chatCfg), busy: false, cfg: chatCfg });
    }
    return chats.get(id);
  };
  const readBody = async (req) => {
    let s = '';
    for await (const d of req) { s += d; if (s.length > 30e6) throw new Error('Terlalu besar'); }
    return JSON.parse(s);
  };

  http.createServer(async (req, res) => {
    const deny = (code) => { res.writeHead(code); res.end(); };
    try {
      if (![`127.0.0.1:${port}`, `localhost:${port}`].includes(req.headers.host)) return deny(403);
      if (req.method === 'GET' && TYPES[req.url]) {
        const [file, type] = TYPES[req.url];
        res.writeHead(200, { 'Content-Type': `${type}; charset=utf-8`, ...SECURITY });
        return res.end(await fs.readFile(path.join(ROOT, 'web', file)));
      }
      if (req.method !== 'POST' || req.headers['x-token'] !== token) return deny(403);
      const body = await readBody(req);
      if (req.url === '/history') {
        const m = body.id && loadSession(body.id);
        if (m && !chats.has(body.id)) getChat(body.id).agent.load(m);
        return res.end(JSON.stringify(body.id ? { messages: (m || []).filter((x) => ['user', 'assistant'].includes(x.role) && x.content) } : { sessions: listSessions() }));
      }
      if (req.url === '/extra') {
        if (body.save) setExtra({ persona: String(body.save.persona), skills: String(body.save.skills) });
        const { persona, skills } = getExtra();
        return res.end(JSON.stringify({ persona, skills }));
      }
      if (req.url === '/approve') { pending.get(body.id)?.(body.ok === true); return res.end('ok'); }
      if (req.url === '/fallbacks') {
        const target = body.chat ? getChat(body.chat).cfg : cfg;
        try {
          if (body.add) saveFallbacks(target, [...(target.fallbacks || []), body.add]);
          if (body.remove !== undefined) saveFallbacks(target, (target.fallbacks || []).filter((_, i) => i !== body.remove));
          cfg.fallbacks = (target.fallbacks || []).map((f) => ({ ...f }));
          return res.end(JSON.stringify({ fallbacks: (target.fallbacks || []).map(({ baseUrl, model, apiKey }) => ({ baseUrl, model, hasKey: !!apiKey })) }));
        } catch (e) { return res.end(JSON.stringify({ error: e.message })); }
      }
      if (['/git', '/commit', '/checkpoints', '/restore', '/cost', '/price'].includes(req.url)) {
        const chat = getChat(body.chat || 'default');
        try {
          let out;
          if (req.url === '/git') out = { text: await chat.agent.git() };
          else if (req.url === '/commit') out = { text: await chat.agent.commit(body.message || '') };
          else if (req.url === '/checkpoints') out = { checkpoints: chat.agent.checkpoints() };
          else if (req.url === '/restore') out = { text: chat.agent.restore(body.n) };
          else if (req.url === '/cost') out = { text: chat.agent.cost(), prices: chat.cfg.prices || {} };
          else {
            if (body.set) { savePrices(chat.cfg, { ...(chat.cfg.prices || {}), [body.set.model]: { input: Number(body.set.input) || 0, output: Number(body.set.output) || 0 } }); cfg.prices = { ...chat.cfg.prices }; }
            out = { prices: chat.cfg.prices || {} };
          }
          return res.end(JSON.stringify(out));
        } catch (e) { return res.end(JSON.stringify({ error: e.message })); }
      }
      if (req.url === '/policy') {
        const target = body.chat ? getChat(body.chat).cfg : cfg;
        try {
          if (body.add) savePolicies(target, [...(target.policies || []), parsePolicy(body.add)]);
          if (body.remove !== undefined) savePolicies(target, (target.policies || []).filter((_, i) => i !== body.remove));
          cfg.policies = [...(target.policies || [])];
          return res.end(JSON.stringify({ text: formatPolicies(target.policies), policies: target.policies || [] }));
        } catch (e) { return res.end(JSON.stringify({ error: e.message })); }
      }
      if (req.url === '/doctor' || req.url === '/update') {
        const chat = getChat(body.chat || 'default');
        const { doctor } = await import('../doctor.mjs');
        const { checkUpdate, updateNotice } = await import('../update.mjs');
        const text = req.url === '/doctor' ? await doctor(chat.cfg) : updateNotice(await checkUpdate({ force: true }));
        return res.end(JSON.stringify({ text }));
      }
      if (req.url === '/profile' || req.url === '/hooks') {
        const chat = getChat(body.chat || 'default');
        try {
          if (req.url === '/hooks') return res.end(JSON.stringify({ text: chat.agent.hooks() }));
          if (body.save) saveProfile(chat.cfg, body.save);
          if (body.use) applyProfile(chat.cfg, body.use);
          if (body.delete) deleteProfile(body.delete);
          return res.end(JSON.stringify({ profiles: listProfiles(), active: chat.cfg.profile, model: chat.cfg.model }));
        } catch (e) { return res.end(JSON.stringify({ error: e.message })); }
      }
      if (req.url === '/delete-session') { chats.delete(body.id); return res.end(JSON.stringify({ ok: deleteSession(body.id) })); }
      if (req.url === '/rename-session') { return res.end(JSON.stringify({ ok: renameSession(body.id, body.title || '') })); }
      if (['/config', '/models'].includes(req.url)) {
        let out;
        const target = body.chat ? getChat(body.chat).cfg : cfg;
        try {
          if (req.url === '/models') out = { models: await listModels(target) };
          else {
            if (body.save) {
              saveProvider(target, body.save);
              Object.assign(cfg, { baseUrl: target.baseUrl, apiKey: target.apiKey, model: target.model }); // default chat baru
            }
            if (['plan', 'build'].includes(body.mode)) target.mode = body.mode;
            out = { baseUrl: target.baseUrl, model: target.model, hasKey: !!target.apiKey, mode: target.mode, presets: PRESETS };
          }
        } catch (e) { out = { error: e.message }; }
        return res.end(JSON.stringify(out));
      }
      if (req.url === '/files' || req.url === '/file' || req.url === '/project') {
        const chat = getChat(body.chat || 'default');
        const { default: fsp } = await import('node:fs/promises');
        const { loadIgnore } = await import('../ignore.mjs');
        try {
          if (req.url === '/project') {
            return res.end(JSON.stringify({ dir: chat.agent.dir, map: chat.agent.map(), memory: chat.agent.memory(), context: chat.agent.contextEstimate }));
          }
          const root = chat.agent.dir;
          if (req.url === '/file') {
            const full = path.resolve(root, String(body.path || ''));
            if (full !== root && !full.startsWith(root + path.sep)) return deny(403);
            const st = await fsp.stat(full);
            if (!st.isFile() || st.size > 512_000) return res.end(JSON.stringify({ error: 'File terlalu besar atau bukan file teks' }));
            return res.end(JSON.stringify({ path: body.path, text: await fsp.readFile(full, 'utf8') }));
          }
          const ignored = loadIgnore(root);
          const out = [];
          const walk = async (rel, depth) => {
            if (depth > 4 || out.length >= 400) return;
            for (const e of await fsp.readdir(path.join(root, rel), { withFileTypes: true }).catch(() => [])) {
              if (e.name.startsWith('.') && e.name !== '.gitignore') continue;
              const r = rel ? `${rel}/${e.name}` : e.name;
              if (ignored(r, e.isDirectory())) continue;
              if (e.isDirectory()) await walk(r, depth + 1);
              else out.push(r);
              if (out.length >= 400) return;
            }
          };
          await walk('', 0);
          return res.end(JSON.stringify({ dir: root, files: out.sort() }));
        } catch (e) { return res.end(JSON.stringify({ error: e.message })); }
      }
      if (req.url !== '/chat') return deny(404);

      const s = getChat(body.chat);
      if (s.busy) return deny(409);
      s.busy = true;
      const abort = new AbortController(), mine = new Set();
      res.on('close', () => { abort.abort(); mine.forEach((id) => pending.get(id)?.(false)); });
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson', 'X-Accel-Buffering': 'no', ...SECURITY });
      res.flushHeaders?.();
      res.socket?.setNoDelay?.(true);
      const emit = (o) => { if (!res.writableEnded) res.write(JSON.stringify(o) + '\n'); };
      emit({ type: 'status', text: 'Terhubung, mengirim ke agent' });
      const heartbeat = setInterval(() => emit({ type: 'ping', at: Date.now() }), 5000);
      try {
        await s.agent.send(String(body.text), {
          images: (Array.isArray(body.images) ? body.images : []).filter(validDataUrl).slice(0, 4),
          signal: abort.signal,
          onText: (text) => emit({ type: 'text', text }),
          onTool: (name, args) => emit({ type: 'tool', name, args }),
          onResult: (out) => emit({ type: 'result', out: out.slice(0, 2000) }),
          onUsage: (usage) => emit({ type: 'usage', usage }),
          onNotice: (text) => emit({ type: 'notice', text }),
          onStatus: (text) => emit({ type: 'status', text }),
          onThinking: () => emit({ type: 'thinking' }),
          approve: (name, args, preview) => new Promise((done) => {
            const id = crypto.randomUUID();
            mine.add(id);
            pending.set(id, (ok) => { pending.delete(id); done(ok); });
            emit({ type: 'approve', id, name, args, preview });
          }),
        });
      } catch (e) { emit({ type: 'error', text: e.message }); }
      clearInterval(heartbeat);
      emit({ type: 'done' });
      saveSession(body.chat, s.agent.messages);
      s.busy = false;
      res.end();
    } catch { if (!res.headersSent) res.writeHead(500); res.end(); }
  }).listen(port, '127.0.0.1', () => {
    const url = `http://127.0.0.1:${port}/#${token}`;
    exec(process.platform === 'win32' ? `start "" "${url}"` : `${process.platform === 'darwin' ? 'open' : 'xdg-open'} "${url}"`, () => {});
    console.log(`\nReyCode Web aktif. Buka:\nhttp://127.0.0.1:${port}/#${token}\n\nCtrl+C untuk berhenti.`);
  })
    .on('error', (e) => console.error(e.code === 'EADDRINUSE' ? `Port ${port} dipakai, coba --port ${port + 1}` : e.message));
}
