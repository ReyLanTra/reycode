// Streaming chat completions (format OpenAI) dengan timeout & retry terbatas.
// Retry hanya untuk kegagalan yang jelas belum menghasilkan jawaban:
// error jaringan sebelum respons, 429, dan 5xx. Maksimal 2x ulang.
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Gabungkan sinyal pengguna dengan timeout tanpa AbortSignal.any (Node 18 aman).
function withTimeout(signal, ms) {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(new Error(`API tidak merespons dalam ${Math.round(ms / 1000)} detik`)), ms);
  const onAbort = () => ctl.abort(signal.reason);
  if (signal) {
    if (signal.aborted) ctl.abort(signal.reason);
    else signal.addEventListener('abort', onAbort, { once: true });
  }
  return { signal: ctl.signal, done: () => { clearTimeout(timer); signal?.removeEventListener('abort', onAbort); } };
}

async function request(cfg, messages, tools, signal) {
  const t = withTimeout(signal, cfg.timeoutMs ?? 60_000);
  try {
    return await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST', signal: t.signal,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${cfg.apiKey}` },
      body: JSON.stringify({ model: cfg.model, messages, tools, stream: true, ...(cfg.temperature !== undefined && cfg.temperature !== null && cfg.temperature !== '' ? { temperature: Number(cfg.temperature) } : {}), ...(cfg.maxTokens ? { max_tokens: Number(cfg.maxTokens) } : {}) }),
    });
  } finally { t.done(); }
}

const textOf = (v) => typeof v === 'string' ? v
  : Array.isArray(v) ? v.map((x) => x?.text || x?.content || '').join('') : '';

async function chatOnce(cfg, messages, tools, onText, signal, onUsage, onThinking) {
  let res, lastErr;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await sleep(Math.min(cfg.retryDelayMs ?? 1000, 8000) * attempt);
    try {
      res = await request(cfg, messages, tools, signal);
    } catch (e) {
      if (signal?.aborted) throw e;
      lastErr = e; res = null; continue;
    }
    if (res.ok) break;
    const body = (await res.text()).slice(0, 300);
    lastErr = new Error(`API ${res.status}: ${body}`);
    if (![429, 500, 502, 503, 504].includes(res.status)) throw lastErr;
    res = null;
  }
  if (!res) throw lastErr || new Error('API tidak terjangkau');

  if (res.headers.get('content-type')?.includes('application/json')) {
    const data = await res.json();
    const m = data.choices?.[0]?.message;
    if (!m) throw new Error('Respons API kosong');
    const body = textOf(m.content);
    if (body) onText(body);
    else if (m.reasoning_content || m.reasoning) onThinking?.(textOf(m.reasoning_content || m.reasoning));
    m.content = body;
    if (data.usage) onUsage?.(data.usage);
    return { ...m, ...(data.usage && { usage: data.usage }) };
  }

  let buf = '', content = '', usage;
  const calls = [];
  const dec = new TextDecoder();
  const reader = res.body.getReader();
  const idleMs = cfg.timeoutMs ?? 60_000;
  for (;;) {
    let timer;
    const { value, done } = await Promise.race([
      reader.read(),
      new Promise((_, no) => { timer = setTimeout(() => { reader.cancel().catch(() => {}); no(new Error(`Stream API berhenti ${Math.round(idleMs / 1000)} detik`)); }, idleMs); }),
    ]).finally(() => clearTimeout(timer));
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const lines = buf.split('\n');
    buf = lines.pop();
    for (const line of lines) {
      if (!line.startsWith('data:')) continue;
      let chunk;
      try { chunk = JSON.parse(line.slice(5)); } catch { continue; }
      if (chunk.usage) { usage = chunk.usage; onUsage?.(usage); }
      const delta = chunk.choices?.[0]?.delta;
      if (!delta) continue;
      const piece = textOf(delta.content) || textOf(delta.text);
      if (piece) { content += piece; onText(piece); }
      const think = textOf(delta.reasoning_content) || textOf(delta.reasoning) || textOf(delta.thinking);
      if (think) onThinking?.(think);
      for (const t of delta.tool_calls || []) {
        const c = (calls[t.index ?? 0] ||= { id: '', type: 'function', function: { name: '', arguments: '' } });
        if (t.id) c.id = t.id;
        const name = t.function?.name || '';
        // Provider beda-beda: ada yang mengirim nama per potongan, ada yang
        // mengulang nama penuh tiap potongan. Ambil yang masuk akal.
        if (name) {
          if (!c.function.name || name.startsWith(c.function.name)) c.function.name = name;
          else if (!c.function.name.startsWith(name)) c.function.name += name;
        }
        c.function.arguments += t.function?.arguments || '';
      }
    }
  }
  const tool_calls = calls.filter(Boolean).map((c, i) => ({ ...c, id: c.id || `call_${Date.now()}_${i}` }));
  return { role: 'assistant', content, ...(tool_calls.length && { tool_calls }), ...(usage && { usage }) };
}

export async function listModels(cfg) {
  const res = await fetch(`${cfg.baseUrl}/models`, { headers: { Authorization: `Bearer ${cfg.apiKey}` }, signal: AbortSignal.timeout(15000) });
  if (!res.ok) throw new Error(`Gagal memuat model (${res.status})`);
  return ((await res.json()).data || []).map((m) => m.id).sort();
}

// Fallback multi-provider: bila provider utama gagal sebelum ada teks yang
// terkirim ke pengguna, coba provider cadangan satu per satu. Kegagalan di
// tengah stream (teks sudah tampil) tidak di-fallback agar jawaban tidak dobel.
const FALLBACKABLE = (e) => {
  const m = /^API (\d+):/.exec(e.message || '');
  if (!m) return true; // jaringan / timeout
  return [401, 403, 408, 429, 500, 502, 503, 504].includes(Number(m[1]));
};
export async function chat(cfg, messages, tools, onText, signal, onUsage, onFallback, onThinking) {
  const providers = [cfg, ...(cfg.fallbacks || []).map((f) => ({ ...cfg, ...f, fallbacks: [] }))];
  let lastErr;
  for (let i = 0; i < providers.length; i++) {
    let emitted = false;
    try {
      return await chatOnce(providers[i], messages, tools, (t) => { if (t) emitted = true; onText(t); }, signal,
        (u) => onUsage?.({ ...u, model: providers[i].model, host: new URL(providers[i].baseUrl).host }), onThinking);
    } catch (e) {
      lastErr = e;
      if (signal?.aborted || emitted || !FALLBACKABLE(e) || i === providers.length - 1) throw e;
      onFallback?.(providers[i], providers[i + 1], e);
    }
  }
  throw lastErr;
}
