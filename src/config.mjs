import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
// HOME dihormati lebih dulu: di Windows os.homedir() mengabaikannya,
// dan test memakai HOME sementara agar tidak menyentuh config asli.
export const HOME = path.join(process.env.HOME || os.homedir(), '.reycode');
const FILE = path.join(HOME, 'config.json');

export const PRESETS = {
  '9router': 'https://rhx2iew.abc-tunnel.us/v1',
  openai: 'https://api.openai.com/v1',
  anthropic: 'https://api.anthropic.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta/openai',
  openrouter: 'https://openrouter.ai/api/v1',
  groq: 'https://api.groq.com/openai/v1',
  deepseek: 'https://api.deepseek.com/v1',
  mistral: 'https://api.mistral.ai/v1',
  ollama: 'http://localhost:11434/v1',
  lmstudio: 'http://localhost:1234/v1',
};

export function loadConfig(profileName) {
  const env = {};
  let saved = {};
  try {
    for (const line of fs.readFileSync(path.join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
      const m = line.match(/^\s*(?:export\s+)?(\w+)\s*=\s*(.*)$/);
      if (m) env[m[1]] = m[2].trim().replace(/^(['"])(.*)\1$/, '$2');
    }
  } catch { /* opsional */ }
  try { saved = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch { /* belum ada */ }
  const pick = (k, s, d) => process.env[k] || (saved[s] ?? env[k] ?? d);
  let fallbacks = saved.fallbacks || [];
  try { if (process.env.REYCODE_FALLBACKS) fallbacks = JSON.parse(process.env.REYCODE_FALLBACKS); } catch { /* abaikan JSON rusak */ }
  fallbacks = (Array.isArray(fallbacks) ? fallbacks : [])
    .filter((f) => f && f.baseUrl && f.model)
    .map((f) => ({ baseUrl: String(f.baseUrl).replace(/\/$/, ''), apiKey: f.apiKey || '', model: String(f.model) }));
  const cfg = {
    fallbacks,
    baseUrl: pick('REYCODE_BASE_URL', 'baseUrl', PRESETS.openai).replace(/\/$/, ''),
    apiKey: pick('REYCODE_API_KEY', 'apiKey', ''),
    model: pick('REYCODE_MODEL', 'model', 'Combo-Gratisan'),
    workspace: process.cwd(),
    mode: 'build',
    contextLimit: Number(pick('REYCODE_CONTEXT_LIMIT', 'contextLimit', 60000)) || 60000,
    prices: (saved.prices && typeof saved.prices === 'object') ? saved.prices : {},
    autoTest: process.env.REYCODE_AUTO_TEST || saved.autoTest || 'ask',
    policies: Array.isArray(saved.policies) ? saved.policies : [],
    temperature: saved.temperature ?? null,
    maxTokens: saved.maxTokens ?? null,
    profile: null,
  };
  const wanted = profileName || process.env.REYCODE_PROFILE;
  if (wanted) applyProfile(cfg, wanted);
  return cfg;
}

export function saveProvider(cfg, { baseUrl, apiKey, model }) {
  if (baseUrl) {
    const url = new URL(baseUrl);
    if (!/^https?:$/.test(url.protocol)) throw new Error('Base URL harus http/https');
    // Key lama tidak boleh terkirim ke host lain
    if (url.host !== new URL(cfg.baseUrl).host) cfg.apiKey = '';
    cfg.baseUrl = baseUrl.replace(/\/$/, '');
  }
  if (apiKey) cfg.apiKey = apiKey;
  if (model) cfg.model = model;
  persist(cfg);
}

function persist(cfg) {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  fs.writeFileSync(FILE, JSON.stringify({
    baseUrl: cfg.baseUrl, apiKey: cfg.apiKey, model: cfg.model,
    fallbacks: cfg.fallbacks || [], contextLimit: cfg.contextLimit,
    prices: cfg.prices || {}, autoTest: cfg.autoTest || 'ask', policies: cfg.policies || [],
    temperature: cfg.temperature ?? null, maxTokens: cfg.maxTokens ?? null,
  }), { mode: 0o600 });
  fs.chmodSync(FILE, 0o600); // mode di atas hanya berlaku saat file baru dibuat
}

export function saveFallbacks(cfg, fallbacks) {
  cfg.fallbacks = fallbacks.map((f) => {
    const url = new URL(f.baseUrl);
    if (!/^https?:$/.test(url.protocol)) throw new Error('Base URL fallback harus http/https');
    return { baseUrl: f.baseUrl.replace(/\/$/, ''), apiKey: f.apiKey || '', model: f.model };
  });
  persist(cfg);
  return cfg.fallbacks;
}

export function savePrices(cfg, prices) {
  cfg.prices = prices;
  persist(cfg);
  return cfg.prices;
}

export function savePolicies(cfg, policies) {
  cfg.policies = policies;
  persist(cfg);
  return cfg.policies;
}

// Profil config: potret provider/model/mode/fallback/harga/policy
// yang bisa disimpan dan dipanggil lagi (/profile, --profile).
const PROFILES_FILE = path.join(HOME, 'profiles.json');
const PROFILE_FIELDS = ['baseUrl', 'apiKey', 'model', 'mode', 'fallbacks', 'prices', 'policies', 'autoTest', 'contextLimit', 'temperature', 'maxTokens'];

export function listProfiles() {
  try { return Object.keys(JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8'))).sort(); } catch { return []; }
}

function readProfiles() {
  try { return JSON.parse(fs.readFileSync(PROFILES_FILE, 'utf8')); } catch { return {}; }
}

function writeProfiles(profiles) {
  fs.mkdirSync(HOME, { recursive: true, mode: 0o700 });
  fs.writeFileSync(PROFILES_FILE, JSON.stringify(profiles, null, 2), { mode: 0o600 });
  fs.chmodSync(PROFILES_FILE, 0o600);
}

export function saveProfile(cfg, name) {
  if (!/^[\w-]+$/.test(name || '')) throw new Error('Nama profil hanya huruf, angka, - dan _');
  const profiles = readProfiles();
  profiles[name] = Object.fromEntries(PROFILE_FIELDS.map((f) => [f, cfg[f]]));
  writeProfiles(profiles);
  cfg.profile = name;
  return name;
}

export function applyProfile(cfg, name) {
  const profile = readProfiles()[name];
  if (!profile) throw new Error(`Profil tidak ditemukan: ${name}. Lihat /profile`);
  for (const f of PROFILE_FIELDS) if (profile[f] !== undefined) cfg[f] = profile[f];
  cfg.profile = name;
  persist(cfg);
  return name;
}

export function deleteProfile(name) {
  const profiles = readProfiles();
  if (!profiles[name]) return false;
  delete profiles[name];
  writeProfiles(profiles);
  return true;
}

export function saveGeneration(cfg, { temperature, maxTokens }) {
  if (temperature !== undefined) cfg.temperature = temperature === null || temperature === '' ? null : Math.min(2, Math.max(0, Number(temperature)));
  if (maxTokens !== undefined) cfg.maxTokens = maxTokens === null || maxTokens === '' ? null : Math.max(1, Math.floor(Number(maxTokens)));
  persist(cfg);
  return cfg;
}
