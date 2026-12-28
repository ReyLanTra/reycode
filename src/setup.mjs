import { PRESETS, saveProvider } from './config.mjs';

// Wizard awal: ReyCode wajib punya provider + API key sebelum dipakai.
export const needsSetup = (cfg) => !cfg.apiKey;

export function resolveProvider(input) {
  const names = Object.keys(PRESETS);
  const byNumber = names[Number(input) - 1];
  if (byNumber) return PRESETS[byNumber];
  const byName = PRESETS[String(input).trim().toLowerCase()];
  if (byName) return byName;
  const url = String(input).trim().replace(/\/$/, '');
  if (!/^https?:\/\/.+/.test(url)) throw new Error('Pilih nomor/nama provider, atau masukkan base URL http(s) yang valid');
  return url;
}

export function applySetup(cfg, { provider, apiKey, model }) {
  const baseUrl = resolveProvider(provider);
  if (!String(apiKey || '').trim()) throw new Error('API key wajib diisi');
  saveProvider(cfg, { baseUrl, apiKey: apiKey.trim(), ...(model ? { model: model.trim() } : {}) });
  return cfg;
}

export const providerList = () => Object.entries(PRESETS)
  .map(([name, url], i) => `${String(i + 1).padStart(2)}. ${name.padEnd(12)} ${url}`)
  .join('\n');
