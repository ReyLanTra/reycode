// Estimasi token & pemotongan riwayat untuk compaction konteks.
// Estimasi kasar ±4 karakter/token; selalu dilabeli estimasi di UI.
export const estimateTokens = (messages) => Math.ceil(JSON.stringify(messages).replace(/data:image\/[^\"]+/g, '[gambar]').length / 4);

// Pilih titik potong: bagian lama diringkas, ekor dipertahankan mulai dari
// pesan user agar pasangan tool_call/tool tidak terpisah.
export function planCompaction(messages, limit) {
  if (estimateTokens(messages) <= limit || messages.length < 8) return null;
  let cut = Math.max(1, messages.length - 12);
  while (cut < messages.length && messages[cut].role !== 'user') cut++;
  if (cut <= 1 || cut >= messages.length) return null;
  return { old: messages.slice(1, cut), tail: messages.slice(cut) };
}

export function transcript(messages) {
  return messages.map((m) => {
    const body = (typeof m.content === 'string' ? m.content : JSON.stringify(m.content ?? '')).replace(/data:image\/[^\"]+/g, '[gambar terlampir]');
    const calls = m.tool_calls?.map((c) => `${c.function.name}(${c.function.arguments.slice(0, 200)})`).join(', ');
    return `[${m.role}] ${body.slice(0, 2000)}${calls ? `\n(tool: ${calls})` : ''}`;
  }).join('\n\n').slice(0, 60000);
}
