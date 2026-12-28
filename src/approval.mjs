// Kunci persetujuan "selalu": hanya berlaku untuk aksi yang sama persis,
// bukan untuk semua pemanggilan tool yang sama. Perintah shell yang berbeda
// satu karakter pun harus minta izin lagi.
export function approvalKey(name, args = {}) {
  if (name === 'run_command') return `run_command\n${String(args.command ?? '')}`;
  return `${name}\n${stable(args)}`;
}

function stable(v) {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${stable(v[k])}`).join(',')}}`;
  }
  return JSON.stringify(v) ?? 'null';
}

// Argumen lengkap untuk ditampilkan saat minta izin. Tidak pernah dipotong:
// yang disetujui pengguna harus yang terlihat pengguna.
export function approvalText(name, args = {}) {
  if (name === 'run_command') return String(args.command ?? '');
  return JSON.stringify(args, null, 2);
}
