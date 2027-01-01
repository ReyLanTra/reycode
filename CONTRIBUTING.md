# Berkontribusi ke ReyCode

Makasih sudah mau membantu. ReyCode sengaja **tanpa dependency**:
hanya Node.js ≥18 dan fitur bawaannya. Pull request yang menambah
dependency kemungkinan besar ditolak, kecuali alasannya sangat kuat.

## Mulai

```bash
git clone https://github.com/ReyLanTra/reycode.git
cd reycode
npm test
node bin/reycode.js --version
```

## Aturan main

- Tambahkan test untuk fitur atau perbaikanmu; `npm test` harus lolos.
- Test tidak boleh menyentuh config/sesi asli pengguna. Pakai folder
  sementara dan hormati override `HOME`.
- Perintah di test dan hooks harus lintas platform (hindari sintaks
  shell Unix; pakai `node -e` bila perlu).
- Jangan commit `.env`, API key, atau file rahasia apa pun.
- Fitur baru harus tersambung ke permukaan yang relevan (TUI, CLI,
  web) dan terdokumentasi di README + CHANGELOG.
- Approval tidak boleh menampilkan argumen terpotong secara diam-diam,
  dan kebijakan deny selalu menang atas allow.

## Melaporkan bug

Pakai template issue bug. Sertakan versi ReyCode (`reycode --version`),
sistem operasi, dan output `reycode doctor` (hapus API key bila ada).
