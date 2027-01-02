# ReyCode

<p align="center"><img src="assets/logo.svg" width="120" alt="Logo ReyCode"></p>


[![CI](https://github.com/ReyLanTra/reycode/actions/workflows/ci.yml/badge.svg)](https://github.com/ReyLanTra/reycode/actions/workflows/ci.yml)
**AI coding agent CLI tanpa dependency** — TUI terminal, REPL, dan web
lokal untuk API yang kompatibel dengan format OpenAI (OpenAI,
OpenRouter, Groq, DeepSeek, Mistral, Gemini, Ollama, LM Studio, dan
gateway sejenisnya).

ReyCode bekerja langsung di folder proyekmu, menunjukkan diff sebelum
mengedit, meminta izin untuk aksi berisiko, dan tidak menginstal apa
pun selain Node.js. Seluruhnya JavaScript murni (ESM, Node ≥18)
dengan 62 test bawaan.

> 🇮🇩 ReyCode dibuat oleh [Reyzar](https://github.com/ReyLanTra) dan
> dikembangkan terbuka. Panduan cepat bahasa Indonesia ada di
> [bagian bawah](#panduan-cepat-bahasa-indonesia). Riwayat versi
> lengkap: [CHANGELOG.md](CHANGELOG.md).

## Tampilan

![TUI ReyCode](assets/tui.svg)

![Web lokal ReyCode](assets/web.svg)

## Fitur

- **Tiga permukaan, satu agent**: TUI terminal penuh (editor input
  dengan riwayat, kursor, paste multi-baris, tema warna), REPL
  sederhana, dan web lokal dengan streaming, diff berwarna, dan
  approval yang sama.
- **Mode Plan / Build**: Plan hanya membaca dan menyusun rencana;
  Build boleh mengubah file setelah izinmu.
- **Approval yang jujur**: argumen tool ditampilkan utuh, edit file
  ditampilkan sebagai diff merah/hijau sebelum disetujui, dan pilihan
  "selalu" hanya berlaku untuk aksi yang sama persis — bukan untuk
  semua perintah berikutnya.
- **Konteks proyek otomatis**: struktur folder, `REYCODE.md` /
  `AGENTS.md`, branch git + file yang berubah, dan `.gitignore`
  dihormati di semua pembacaan.
- **Checkpoint per tugas**: snapshot folder sebelum agent bekerja;
  `/restore` mengembalikan semuanya sekaligus.
- **Auto-test setelah edit**: perintah test proyek terdeteksi
  (npm/go/cargo/pytest/make), ditawarkan lewat approval, dan bila
  gagal agent dapat satu ronde perbaikan dengan output test-nya.
- **Fallback multi-provider**: provider utama gagal (jaringan,
  timeout, 401/403, 429, 5xx) sebelum ada teks terkirim → lanjut ke
  provider cadangan, dengan pemberitahuan. Tidak pernah fallback di
  tengah stream.
- **Tool web bawaan**: `web_search` + `web_fetch` dengan guard SSRF
  (alamat privat/lokal dan redirect ke sana ditolak), selalu minta
  izin karena akses jaringan keluar.
- **MCP client** (stdio): server MCP dari `~/.reycode/extra.json`
  dengan dukungan `env`/`cwd`, reload tanpa restart, error terlihat.
- **Sub-agent riset** baca-saja lewat tool `delegate`.
- **Sesi lengkap**: cari isi sesi, ganti judul, hapus, ekspor ke
  Markdown; compaction konteks otomatis untuk sesi panjang.
- **Catatan biaya**: token per provider/model dan estimasi biaya dari
  harga yang kamu isi sendiri (`/price set`), tidak ditebak.
- **Delegate paralel**: sampai 4 sub-agent riset baca-saja jalan
  bersamaan (`delegate_many`).
- **Kebijakan approval tersimpan**: `/policy allow run_command npm test*`,
  `/policy allow edit_file src/**`, `/policy deny run_command rm *`
  (deny menang atas allow).
- **Pemindai rahasia**: pola kredensial di pesan dan hasil tool
  dideteksi sebelum terkirim ke provider, dengan persetujuan dan
  pratinjau tersamar.
- **Vision**: `/image <path>` di CLI/TUI atau tombol lampiran di web
  (PNG/JPEG/GIF/WebP, maks 5 MB).
- **Web yang jujur soal status**: tahapan kerja dan hitungan detik
  tampil selama model berpikir, heartbeat anti-nyangkut, tombol salin
  jawaban dan coba lagi, file proyek bisa diklik jadi `@file`.
- **Tool file lengkap**: `find_files`, `file_info`, `copy_file`,
  `move_file`, plus `/status`, `/compact`, `/temp`, `/maxtokens`.
- **Termux/HP**: TUI ringkas di layar sempit, `/doctor` mengenali
  Termux dan menyarankan paket yang kurang.
- **`@file`**: ketik `@` di TUI, Tab memilih file, isinya masuk konteks.
- **Tool paralel + diagnostik**: tool baca-saja jalan bersamaan;
  tsc/eslint/`node --check` memeriksa hasil edit.
- **Peta repo + memori proyek**: `/map`, `/remember`, `/memory`.
- **Paste gambar**: `/paste` atau Ctrl+V di web.
- **Wizard awal wajib**: pertama kali jalan, pilih provider dan
  masukkan API key dulu; tidak bisa chat sebelum terisi.
- **`/doctor` + cek update**: diagnosis instalasi dan pemberitahuan
  versi baru di npm.
- **Hooks plugin**: perintahmu sendiri sebelum/sesudah tool
  (`~/.reycode/hooks.json`), misalnya lint sebelum edit dan format
  sesudah tulis; `preTool` yang gagal memblokir tool.
- **Profil config**: `/profile save kerja`, lalu
  `reycode --profile kerja` untuk potret provider/model/mode/policy.
- **Integrasi git**: `/git`, `/commit [pesan]` dengan saran pesan
  commit otomatis, tool `git_status`/`git_diff` untuk agent.

## Instalasi

Syarat: **Node.js ≥18**. Tidak ada dependency lain.

### Dari npm

```bash
npm install -g @reylanz/reycode
reycode --version
```

### Dari GitHub

```bash
git clone https://github.com/ReyLanTra/reycode.git
cd reycode
npm link          # membuat perintah `reycode` tersedia global
reycode --version
```

Tanpa `npm link` juga bisa: `node reycode.mjs` dari folder repo.

### Dari tarball rilis

```bash
npm run package   # menghasilkan dist/reycode-<versi>.tar.gz + .sha256
tar -xzf dist/reycode-0.9.0-R.tar.gz
cd reycode && npm link
```

## Mulai cepat

```bash
cd folder-proyekmu
reycode           # TUI (terminal interaktif)
reycode cli       # REPL sederhana
reycode web       # web lokal, buka URL bertoken yang ditampilkan
reycode "jelaskan struktur proyek ini"   # prompt sekali jalan
```

Pertama kali, atur provider:

- Di REPL: `/connect`. Di TUI: `/provider`, `/key`, `/model`. Preset
  tersedia: `openai`, `anthropic`, `gemini`, `openrouter`, `groq`,
  `deepseek`, `mistral`, `ollama`, `lmstudio`, dan gateway kustom
  lewat `/url <base-url>`.
- Di web: tombol Pengaturan.
- Atau lewat environment / file `.env` di folder ReyCode (lihat
  `.env.example`): `REYCODE_BASE_URL`, `REYCODE_API_KEY`,
  `REYCODE_MODEL`.

Konfigurasi tersimpan di `~/.reycode/config.json` (mode 0600).
API key tidak pernah ditampilkan kembali dan tidak terkirim ke host
lain saat base URL diganti.

## Perintah

| Perintah | Fungsi |
| --- | --- |
| `/help` | Daftar perintah |
| `/plan` · `/build` | Ganti mode (Tab di TUI juga bisa) |
| `/connect` · `/provider` · `/url` · `/key` · `/model` · `/models` | Atur provider dan model |
| `/fallback` | Provider cadangan: `list`/`add`/`remove`/`clear` |
| `/policy` · `/image <path>` | Kebijakan approval / lampirkan gambar |
| `/profile` · `/hooks` | Profil config / daftar hooks plugin |
| `/doctor` · `/update` | Cek kesehatan instalasi / cek versi baru |
| `/map` · `/remember` · `/memory` | Peta repo / memori proyek |
| `/paste` | Lampirkan gambar dari clipboard | Kebijakan approval / lampirkan gambar |
| `/git` · `/commit [pesan]` | Status git / commit semua perubahan |
| `/checkpoints` · `/restore [nomor]` | Daftar / pulihkan checkpoint |
| `/undo` · `/redo` | Urungkan / terapkan lagi perubahan file |
| `/cost` · `/price set <model> <masuk> <keluar>` | Token + estimasi biaya / isi harga per 1jt token |
| `/sessions [kata]` · `/resume <nomor>` · `/rename` · `/delete-session` · `/export` | Kelola sesi |
| `/persona` · `/skill` | Kepribadian dan skill tambahan agent |
| `/mcp [reload]` | Status / muat ulang server MCP |
| `/init` | Minta agent membuat `AGENTS.md` untuk proyek |
| `/cd <folder>` | Pindah folder kerja |
| `/theme` | Ganti warna TUI |
| `/new` · `/exit` | Obrolan baru / keluar |

Di TUI: `Ctrl+P` palet perintah, `↑↓` riwayat input, `Alt+Enter`
baris baru, `PgUp/PgDn` gulir, `Ctrl+C` hentikan/keluar.

## Tool yang dimiliki agent

`list_dir`, `read_file`, `search`, `write_file`, `edit_file`,
`make_dir`, `delete_file`, `run_command`, `system_info`,
`web_search`, `web_fetch`, `git_status`, `git_diff`, `new_project`,
`use_workspace`, `delegate`, plus semua tool dari server MCP-mu.

## Model keamanan

- Penulisan hanya di dalam folder aktif; guard symlink menolak jalan
  keluar. `run_command` tidak bisa dikurung ke folder setelah
  disetujui — approval adalah pertahanan utamanya, bacalah perintah
  sebelum menyetujui.
- File rahasia (`.env`, `*.pem`, `*.key`, kredensial) tidak dibaca
  otomatis, dilewati search, dan butuh izin eksplisit untuk dibaca.
- Tool web menolak alamat privat/lokal (termasuk hasil DNS dan
  redirect) dan selalu minta izin. Masih ada celah kecil
  DNS-rebinding (TOCTOU) antara cek dan fetch.
- Web lokal dilindungi token acak per jalan, CSP, dan header
  keamanan; hanya bind ke localhost.
- Isi file, output tool, dan halaman web diperlakukan sebagai data,
  bukan instruksi.

## Konfigurasi

| Variabel | Default | Fungsi |
| --- | --- | --- |
| `REYCODE_BASE_URL` | preset OpenAI | Base URL API |
| `REYCODE_API_KEY` | — | API key |
| `REYCODE_MODEL` | `Combo-Gratisan` | Model |
| `REYCODE_CONTEXT_LIMIT` | `60000` | Batas token estimasi sebelum compaction |
| `REYCODE_AUTO_TEST` | `ask` | `off` untuk mematikan auto-test |
| `REYCODE_FALLBACKS` | — | JSON array provider cadangan |

File di `~/.reycode/`: `config.json` (provider, fallback, harga),
`extra.json` (persona, skill, tema, MCP), `sessions/`,
`checkpoints/`.

### Contoh hooks

`~/.reycode/hooks.json`:

```json
{
  "preTool": [{ "match": "edit_file", "command": "npm run lint --silent" }],
  "postTool": [{ "match": "write_file", "command": "npx prettier --write $REYCODE_PATH" }]
}
```

Variabel: `REYCODE_TOOL`, `REYCODE_PATH`, `REYCODE_ARGS_JSON`,
`REYCODE_RESULT`. Event lain: `onStart`, `onEnd`.

### Contoh MCP

`~/.reycode/extra.json`:

```json
{
  "mcp": {
    "filesystem": {
      "command": "npx",
      "args": ["-y", "@modelcontextprotocol/server-filesystem", "/home/kamu/proyek"],
      "env": {},
      "cwd": "/home/kamu/proyek"
    }
  }
}
```

Lalu `/mcp reload`. Tool MCP selalu lewat approval.

## Pengembangan

```bash
npm test           # 62 test bawaan Node, tanpa dependency
npm run package    # tarball rilis + checksum di dist/
npm run pack:check # cek isi paket npm sebelum publish
```

Struktur: `reycode.mjs` (entry), `src/agent.mjs` (loop agent),
`src/api.mjs` (streaming + fallback), `src/tools.mjs`,
`src/git.mjs`, `src/checkpoint.mjs`, `src/quality.mjs` (auto-test +
biaya), `src/webtool.mjs` (web + SSRF), `src/extra.mjs` (sesi/MCP),
`src/cli/` (TUI/REPL), `src/web/` + `web/` (web lokal), `test/`.

Detail perjalanan versi ada di
[docs/AUDIT-DAN-ROADMAP.md](docs/AUDIT-DAN-ROADMAP.md) dan
[CHANGELOG.md](CHANGELOG.md). Panduan menerbitkan: [PUBLISHING.md](PUBLISHING.md).

## Panduan cepat (Bahasa Indonesia)

1. Pasang Node.js ≥18, lalu:
   `git clone https://github.com/ReyLanTra/reycode.git && cd reycode && npm link`
2. Masuk ke folder proyekmu, jalankan `reycode`.
3. Atur provider sekali saja: `/provider groq` (atau preset lain),
   `/key <api-key-kamu>`, `/model <nama-model>`. Di web lewat tombol
   Pengaturan.
4. Ketik tugasmu, misalnya "perbaiki bug di login.js". Agent membaca
   proyek, menunjukkan diff, dan menunggu izinmu (`y` sekali, `a`
   selalu untuk aksi yang sama persis, `n` tolak).
5. Salah langkah? `/restore` mengembalikan folder ke sebelum tugas,
   `/undo` mengurungkan perubahan terakhir, `/commit` menyimpan
   hasil ke git.
6. Provider sering error? Tambahkan cadangan lewat `/fallback add`.
   Mau tahu biaya? `/cost`, isi harga modelmu lewat `/price set`.

## Lisensi

MIT © Reyzar. Lihat [LICENSE](LICENSE).
