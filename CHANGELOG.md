# Changelog

Semua perubahan penting ReyCode dicatat di sini. Format versi memakai
akhiran `-R` selama masa pengembangan pribadi (0.4R–0.9R).

## 1.3.0 — 2027-01-02

- **Perbaikan web "Berpikir..." tanpa akhir**: server mengirim status
  bertahap (terhubung, konteks/checkpoint, menghubungi provider, model
  berpikir) plus heartbeat tiap 5 detik dan event selesai; stream
  di-flush langsung tanpa buffering. Klien menampilkan status dengan
  hitungan detik, parser NDJSON tangguh terhadap baris kosong/rusak,
  watchdog 90 detik tanpa kabar memberi pesan jelas, dan jawaban kosong
  tidak lagi diam.
- **Reasoning provider dikenali**: delta `reasoning_content`/
  `reasoning`/`thinking` dan content berbentuk array kini ditangani;
  status berpikir tampil terpisah dari jawaban.
- **Web lebih enak**: tombol Salin jawaban dan Coba lagi, daftar file
  proyek di Pengaturan, klik file menyisipkan `@path` dan isinya ikut
  terkirim, endpoint file dibatasi folder aktif.
- **Tool baru**: `find_files` (glob), `file_info`, `copy_file`,
  `move_file` (approval + undo).
- **Perintah baru**: `/status`, `/compact` (ringkas konteks sekarang),
  `/temp` dan `/maxtokens` untuk temperature dan batas token jawaban,
  tersimpan di config dan profil.
- 62 test lolos.

## 1.2.0 — 2027-01-02

- **Mode Termux/HP resmi**: deteksi Termux, TUI ringkas otomatis di
  layar sempit (sidebar dan petunjuk menyesuaikan), `/doctor` memberi
  saran paket Termux (`pkg install git`, `termux-setup-storage`).
- **`@file` di TUI**: ketik `@` untuk daftar file proyek, Tab memilih;
  isi file masuk konteks. Berlaku juga di CLI.
- **Tool call paralel**: tool baca-saja dalam satu langkah jalan
  bersamaan; tool yang mengubah keadaan tetap berurutan.
- **Paste gambar clipboard**: `/paste` di TUI/CLI (macOS, Windows,
  Linux X11/Wayland) dan Ctrl+V langsung di composer web.
- **Diagnostik pasca-edit**: tsc/eslint lokal dan `node --check`
  dijalankan sesudah perubahan; error masuk konteks untuk diperbaiki
  agent sekali (`REYCODE_DIAGNOSTICS=off` untuk mematikan).
- **Peta repo**: file kode dan simbol utamanya masuk konteks;
  `/map` untuk melihatnya.
- **Memori proyek**: `/remember`, `/memory`, dan tool `remember`
  menyimpan catatan per folder di `~/.reycode/projects/`, dimuat
  otomatis di sesi berikutnya.
- **Tumbuh**: website dokumentasi (GitHub Pages), logo dan gambar
  README, social preview, template issue/PR, panduan kontribusi, dan
  workflow publish npm dengan provenance saat Release diterbitkan.
- 60 test lolos.

## 1.1.0 — 2026-12-28

- **Wizard awal wajib**: pertama kali menjalankan ReyCode (TUI, CLI,
  atau web), pengguna wajib memilih API provider dan memasukkan API
  key sebelum bisa chat. Key tersimpan lokal dengan izin 600 dan
  tidak ditampilkan saat diketik. Mode sekali-jalan tanpa key
  menolak dengan petunjuk, bukan error provider yang membingungkan.
- **`/doctor`** (juga `reycode doctor`): cek Node, folder config,
  API key, keterjangkauan provider dan daftar modelnya, MCP, hooks,
  folder kerja, git, dan update, lengkap dengan saran perbaikan.
- **Cek update**: ReyCode memberi tahu bila ada versi baru di npm
  (di-cache 24 jam, matikan dengan `REYCODE_NO_UPDATE_CHECK=1`);
  `/update` untuk cek manual.
- **CI 3 OS**: GitHub Actions menjalankan seluruh test dan cek isi
  paket di Windows, macOS, dan Linux (Node 20 dan 22) tiap push.
- 56 test lolos.

## 1.0 — 2026-12-28

Rilis stabil pertama.

- **Hooks plugin**: perintah pengguna di `~/.reycode/hooks.json`
  (`preTool`, `postTool`, `onStart`, `onEnd`) dengan pola match tool
  dan variabel `REYCODE_TOOL`/`REYCODE_PATH`/`REYCODE_ARGS_JSON`/
  `REYCODE_RESULT`. `preTool` yang gagal memblokir tool. Hooks hanya
  dari config pengguna, tidak pernah dari proyek. `/hooks` untuk daftar.
- **Profil config**: `/profile save|use|delete <nama>` dan flag
  `--profile <nama>` menyimpan/memanggil potret provider, model, mode,
  fallback, harga, policy, dan auto-test.
- **Tampilan baru**: TUI bergaya terminal agent modern (logo blok
  tengah, panel input beraksen, sidebar Context/Agent/MCP/Profil/
  Checkpoint, spinner, status bar) dan web bergaya aplikasi chat
  modern (sidebar ramping, composer pill, bubble pengguna, empty
  state dengan saran, tema terang/gelap mengikuti sistem).
- **Siap npm**: versi semver bersih `1.0.0`, `prepublishOnly`
  menjalankan test, isi paket diverifikasi; setelah diterbitkan
  pemilik, instalasi cukup `npm install -g @reylanz/reycode`.
- 53 test lolos.

## 0.10R — 2026-12-28

- **Delegate paralel**: tool `delegate_many` menjalankan sampai 4
  sub-agent riset baca-saja bersamaan dan menggabungkan hasilnya.
- **Kebijakan approval tersimpan** (`/policy`): pola per tool yang
  selalu diizinkan atau selalu ditolak, misalnya
  `/policy allow run_command npm test*`,
  `/policy allow edit_file src/**`, `/policy deny run_command rm *`.
  Deny selalu menang atas allow.
- **Pemindai rahasia**: pola API key/token/private key/JWT di pesan
  pengguna dan hasil tool dideteksi sebelum dikirim ke provider;
  pengguna diminta persetujuan dengan pratinjau tersamar, dan hasil
  tool bisa disembunyikan dari provider bila ditolak.
- **Vision**: lampirkan gambar (PNG/JPEG/GIF/WebP, maks 5 MB, dicek
  magic bytes) lewat `/image <path>` di CLI/TUI atau tombol lampiran
  di web; terkirim sebagai `image_url` untuk model yang mendukung.
- 50 test lolos.

## 0.9R — 2026-12-28

Rilis open source pertama di GitHub.

- **Integrasi git**: branch + file berubah masuk konteks agent (dengan
  peringatan bila branch utama kotor), tool `git_status`/`git_diff`
  baca-saja, perintah `/git` dan `/commit [pesan]` dengan saran pesan
  commit otomatis dari jenis file yang berubah.
- **Checkpoint per tugas**: sebelum agent bekerja di mode Build, folder
  aktif di-snapshot ke `~/.reycode/checkpoints` (menghormati
  `.gitignore`, maks 2.000 file/100 MB, 10 checkpoint terakhir per
  folder). `/checkpoints` untuk daftar, `/restore [nomor]` untuk
  memulihkan semuanya sekaligus termasuk menghapus file yang dibuat
  sesudahnya.
- **Auto-test setelah edit**: perintah test proyek dideteksi otomatis
  (npm, go, cargo, pytest, make). Bila ada perubahan file, ReyCode
  menawarkan menjalankannya lewat approval; bila gagal, output-nya
  masuk konteks dan agent dapat satu ronde perbaikan. Matikan dengan
  `REYCODE_AUTO_TEST=off`.
- **Catatan biaya**: pemakaian token dicatat per provider/model
  (termasuk fallback), `/cost` menampilkan total dan estimasi biaya,
  harga per 1 juta token diisi pengguna lewat `/price set` karena harga
  provider berubah-ubah dan tidak ditebak.
- Web: panel git/checkpoint/biaya di Pengaturan.
- 46 test lolos.

## 0.8R — 2026-12-28

- **Fallback multi-provider**: bila provider utama gagal (jaringan,
  timeout, 401/403, 429, 5xx) sebelum ada teks terkirim, ReyCode lanjut
  ke provider cadangan dan memberitahu pengguna. Kegagalan di tengah
  stream tidak di-fallback agar jawaban tidak dobel. Atur lewat
  `/fallback` di CLI/TUI atau Pengaturan di web; key cadangan tidak
  pernah ditampilkan kembali.
- **Tool web bawaan**: `web_search` dan `web_fetch` dengan guard SSRF
  (alamat privat/lokal, `169.254.169.254`, dan redirect ke sana
  ditolak; hasil DNS dicek). Selalu minta izin karena akses jaringan
  keluar. Catatan jujur: masih ada celah kecil DNS-rebinding
  (TOCTOU) antara cek dan fetch.
- **Paket rilis**: `npm run package` menghasilkan tarball + checksum
  SHA-256 di `dist/`, isi `npm pack` diverifikasi bersih, panduan
  publish di `PUBLISHING.md`. Binary tunggal ditunda agar tetap
  zero-dependency.
- 42 test lolos, tarball diuji pasang dari nol.

## 0.7R — 2026-12-28

- **Editor input TUI beneran**: riwayat panah atas/bawah (draft tidak
  hilang), edit kursor kiri/kanan, Home/End, Ctrl+W/A/E/U, paste
  multi-baris lewat bracketed paste (tidak ke-submit di tengah),
  Alt+Enter untuk baris baru, lebar Unicode benar untuk CJK/emoji.
- **Kelola sesi**: `/sessions <kata>` mencari isi sesi, `/rename`,
  `/delete-session`, `/export` ke Markdown; di web ada kotak cari,
  tombol hapus, dan klik dua kali untuk ganti judul. Format sesi lama
  tetap terbaca.
- **MCP matang**: config mendukung `env` dan `cwd`, `/mcp reload`
  tanpa restart (otomatis reload bila config berubah), error server
  ditampilkan jelas. Server MCP yang gagal start tidak lagi membuat
  pengguna menunggu timeout 30 detik.
- **Web per chat**: mode Plan/Build dan model melekat per chat, tidak
  bocor ke chat lain.
- 34 test lolos, TUI diverifikasi di terminal PTY asli.

## 0.6R — 2026-12-28

- **Agent bekerja di folder pengguna**: menjalankan `reycode` di folder
  proyek langsung mengedit di sana; `response/<proyek>` hanya untuk
  proyek baru yang diminta eksplisit (`new_project`, `use_workspace`,
  `/cd` untuk pindah).
- **Konteks proyek otomatis**: struktur folder dibaca tiap pesan,
  instruksi `REYCODE.md`/`AGENTS.md` dimuat.
- **`.gitignore` dihormati** di list/search/approval baca dan struktur
  proyek; `.git/` dan `node_modules/` selalu disembunyikan.
- **Diff preview sebelum edit disetujui** (merah/hijau) untuk
  `write_file`, `edit_file`, `delete_file` di REPL, TUI, dan web.
- **Undo/redo per sesi** (`/undo`, `/redo`), terisolasi antar agent.
- **Compaction konteks otomatis** melewati batas token estimasi
  (`REYCODE_CONTEXT_LIMIT`, default ±60.000), dengan label jujur antara
  angka provider dan estimasi.
- 28 test lolos, uji ujung-ke-ujung dengan provider mock.

## 0.5R — 2026-12-28

Fondasi + keamanan, hasil audit menyeluruh atas 0.4R.

- **Test suite** bawaan Node (`npm test`), 20 test: streaming API,
  tools, approval, parsing CLI, agent loop.
- **Approval jujur**: argumen ditampilkan utuh (TUI bisa digulir
  PgUp/PgDn), pilihan "selalu" hanya berlaku untuk aksi yang sama
  persis, bukan per nama tool.
- **Guard symlink** untuk write/edit/delete/mkdir agar tidak bisa
  keluar folder proyek.
- `read_file` maks 2 MB dan menolak file biner; file rahasia (`.env`,
  `*.pem`, `*.key`, kredensial) tidak dibaca otomatis dan dilewati
  search.
- **API tahan banting**: timeout respons + stream idle, retry terbatas
  (maks 2) untuk jaringan/429/5xx, tidak retry untuk 401, nama
  tool-call yang dikirim per potongan dirakit benar, token usage
  diteruskan ke UI.
- **Parsing CLI tegas**: `reycode`, `reycode cli`, `reycode web
  --port`, prompt sekali jalan, `--help`, `--version`; flag tidak
  dikenal menghasilkan error.
- Header keamanan web (CSP, nosniff, referrer policy, no-store),
  sesi tetap disimpan walau error di tengah, `.env.example`, LICENSE
  MIT.

## 0.4R — versi awal

Versi pertama ReyCode sebelum audit:

- AI coding agent CLI Node.js ≥18, ESM, tanpa dependency.
- Tiga permukaan: TUI terminal, REPL, dan web lokal.
- Provider API kompatibel format OpenAI dengan streaming dan tool
  calling.
- Mode Plan/Build dengan approval tool.
- Sesi, persona, dan skill di `~/.reycode`.
- Klien MCP (stdio) dan sub-agent riset baca-saja.
- Penulisan dikunci ke `response/<nama-proyek>`.

Kekurangan yang ditemukan audit dan diperbaiki bertahap di 0.5R–0.9R:
belum bisa mengedit proyek yang sudah ada, approval memotong argumen,
"selalu" berlaku per nama tool, belum ada test, guard bisa ditembus
symlink, belum ada batas konteks, undo global dan rapuh, API tanpa
timeout/retry, MCP di-cache selamanya tanpa `env`/`cwd`, web berbagi
state antar chat, dan parsing CLI longgar.
