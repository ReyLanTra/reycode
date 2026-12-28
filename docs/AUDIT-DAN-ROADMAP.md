# ReyCode — Audit & Roadmap

Audit 2026-12-28 atas ReyCode 0.4.0-R (1.097 baris, Node murni tanpa dependency).
Catatan: ZIP sumber berisi `.env`; file itu tidak dibuka/diekstrak saat audit.

## Yang sudah jalan

- Tiga permukaan: TUI terminal, REPL fallback, web lokal (token acak, bind 127.0.0.1).
- Streaming chat completions format OpenAI + tool calling, termasuk respons JSON non-stream.
- Mode Plan (baca saja) dan Build, approval per tool, sub-agent riset baca-saja (`delegate`).
- Tool file/shell: list, read, search, write, edit unik, mkdir, delete, run_command, system_info.
- Sesi tersimpan di `~/.reycode/sessions`, persona + skill kustom, tema TUI, klien MCP stdio.
- Provider preset (OpenAI, Anthropic, Gemini, OpenRouter, Groq, DeepSeek, Mistral, Ollama, LM Studio, 9router)
  dan base URL kustom; key lama dibuang saat ganti host.
- Smoke test audit: parsing SSE + rakitan tool-call, approval baca `.env`/luar workspace,
  dan search — semua lolos. `node --check` bersih untuk semua file.

## Temuan penting (urut dampak)

1. **Belum jadi coding agent untuk proyek yang sudah ada.** Semua penulisan dikunci ke
   `response/<nama-proyek>` dan tool baca relatif ke folder itu, bukan folder tempat
   `reycode` dijalankan. README menyuruh masuk folder proyek dan `/init` membuat
   AGENTS.md, tapi agent tidak bisa menulis AGENTS.md di folder asal. Ini keputusan
   produk terbesar: generator proyek baru vs agent yang mengedit repo pengguna
   (dengan approval + diff + undo).
2. **Approval bisa menyetujui yang tidak terlihat.** Di TUI, argumen tool dipotong
   5 baris saat minta izin; perintah shell panjang bisa terpotong. Pilihan "selalu"
   berlaku per nama tool, jadi `run_command` sekali "a" = semua perintah berikutnya
   bebas izin selama sesi.
3. **Escape lewat symlink.** Guard tulis hanya memeriksa path secara leksikal
   (`path.resolve`), symlink di dalam folder proyek yang menunjuk keluar tetap
   diikuti `write_file`/`delete_file`. Perlu `realpath` pada direktori induk.
4. **Tidak ada batas konteks.** Riwayat tumbuh tanpa compaction; sesi panjang
   akhirnya ditolak API. Error di tengah jalan me-rollback pesan tapi efek tool
   (file terbuat) tetap ada dan sesi TUI/REPL tidak tersimpan saat error.
5. **Undo rapuh.** Satu stack global untuk semua chat/agent, hanya isi file,
   backup diambil sebelum validasi (edit gagal ikut mengotori stack), `make_dir`
   tidak bisa di-undo, tidak ada diff/redo.
6. **API rapuh di provider lain.** Nama function tool-call ditimpa, bukan
   disambung (sebagian provider mengirim nama per potongan). Tidak ada timeout
   atau retry untuk chat; `reasoning_content` diabaikan; usage/token tidak dicatat.
7. **MCP setengah matang.** Server di-cache selamanya (ubah config = restart),
   tidak mendukung `env`/`cwd`, stderr dibuang sehingga gagal diam-diam,
   nama tool hasil truncate bisa bertabrakan.
8. **Web berbagi state global.** Mode/model/provider dipakai bersama semua chat;
   map chat tumbuh tanpa batas; tidak ada header keamanan (CSP dll).
9. **CLI parsing longgar.** `reycode --port 4321` tanpa `web` dianggap prompt;
   argumen ekstra setelah `cli` diabaikan; `/model` tanpa argumen diam saja.
10. **Belum ada test sama sekali.** Tidak ada script test/lint di package.json,
    tidak ada `.env.example` dan LICENSE.

## Roadmap usulan

### v0.5 — Fondasi aman ✅ selesai 2026-12-28 (20 test lolos, web terverifikasi)
- Test suite bawaan Node (`node --test`): api streaming, tools, approval, agent loop
  dengan fetch stub. Tanpa dependency tetap terjaga.
- Approval menampilkan argumen penuh (scroll/expand), "selalu" dibatasi per
  pola perintah untuk shell, bukan per nama tool.
- Guard symlink (`realpath`) untuk tulis/hapus; baca file dibatasi ukuran;
  search tahan file biner/tidak terbaca.
- Timeout + retry terbatas untuk API; sambung nama tool-call per potongan;
  tampilkan usage bila provider mengirimnya.
- `.env.example`, LICENSE, script `test` di package.json, parsing argumen CLI rapi.

### v0.6 — Agent beneran di folder pengguna ✅ selesai 2026-12-28 (28 test lolos, E2E diff approval terverifikasi)
- Mode workspace: agent bekerja di folder tempat dijalankan, membaca struktur
  proyek, menghormati `.gitignore`, memuat `AGENTS.md`/`REYCODE.md` sebagai konteks.
- Diff preview sebelum edit disetujui; undo per sesi dengan redo.
- Konteks: compaction otomatis + ringkasan sesi; indikator token yang jujur.
- `response/` tetap ada sebagai mode "buat proyek baru".

### v0.7 — Kenyamanan ✅ selesai 2026-12-28 (34 test lolos, TUI PTY + web per-chat terverifikasi)
- TUI: riwayat input (panah atas), edit kursor, paste multi-baris, lebar Unicode benar.
- Sesi: cari, ganti nama, hapus; ekspor Markdown.
- MCP: `env`/`cwd`, reload tanpa restart, error yang kelihatan.
- Web: state per chat, header keamanan, hapus sesi dari UI.

### Nanti ✅ selesai 2026-12-28 sebagai 0.8R
- Multi-provider fallback (gagal di satu provider, lanjut ke berikutnya).
- Tool web fetch/search bawaan dengan approval + guard SSRF.
- Paket rilis: tarball + checksum + panduan npm publish (binary tunggal
  ditunda, alasannya di PUBLISHING.md).

## Saran versi berikutnya (setelah 0.8R)

### v0.9 — Percaya diri di repo asli ✅ selesai 2026-12-28, rilis open source pertama di GitHub (46 test lolos)
- Integrasi git: status/diff ringkas di konteks, saran pesan commit,
  peringatan bila branch utama kotor sebelum edit besar.
- Checkpoint per tugas: snapshot file sebelum agent mulai, `/restore`
  mengembalikan semuanya sekaligus (undo sekarang per file).
- Auto-test setelah edit: deteksi perintah test proyek, tawarkan jalan
  dengan approval, hasil gagal masuk konteks untuk diperbaiki agent.
- Catatan biaya: tabel harga per model (diisi pengguna), total token +
  estimasi biaya per sesi/provider termasuk fallback.

### v0.10 — Lebih pintar, tetap terkendali ✅ selesai 2026-12-28 (50 test lolos)
- Delegate paralel: beberapa sub-agent riset jalan bersamaan, hasil
  digabung; daftar tugas (plan file) yang terlihat di TUI/web.
- Kebijakan approval per pola path/perintah yang bisa disimpan
  (mis. `npm test` selalu boleh, `src/**` boleh edit, `.github/**` tidak).
- Pemindai rahasia sebelum kirim: peringatkan bila konteks mengandung
  pola API key/token agar tidak terkirim ke provider tanpa sadar.
- Input gambar (vision) untuk model yang mendukung: tempel screenshot
  error, agent membaca.

### v1.0 — Rilis publik ✅ selesai 2026-12-28 (53 test lolos; npm publish tinggal dijalankan pemilik akun)
- `npm publish` (cek nama `reycode`, scoped bila perlu), semver bersih
  tanpa akhiran -R, changelog per versi.
- Hooks plugin: perintah pengguna sebelum/sesudah tool (format, lint).
- Profil config (kerja/pribadi/hemat) dan dokumentasi pengguna lengkap.
- Uji di Windows/macOS beneran, bukan hanya Linux.
