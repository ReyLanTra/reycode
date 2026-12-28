# Menerbitkan ReyCode

## Tarball rilis (tanpa akun apa pun)

    npm test
    npm run package        # dist/reycode-<versi>.tar.gz + .sha256

Pengguna memasang dari tarball:

    tar -xzf reycode-1.0.0.tar.gz
    cd reycode && npm link

## npm publish (butuh akun npm pemilik)

Paket sudah siap: versi `1.0.0`, field `files` bersih,
`prepublishOnly` menjalankan test, dan instalasi global dari tarball
sudah diuji (`npm install -g <tarball>` lalu `reycode --version`).
Nama tanpa scope `reycode` ditolak npm karena terlalu mirip paket
`keycode` (403 saat publish 2026-12-28), jadi paket diterbitkan
dengan nama scoped `@reylanz/reycode`; perintahnya tetap `reycode`.

1. `npm login` dengan akun pemilik (2FA wajib aktif).
2. `npm publish --access=public` — sesudah ini siapa pun bisa
   `npm install -g @reylanz/reycode`.
4. Rilis berikutnya: naikkan `version`, perbarui CHANGELOG,
   `npm publish`, lalu buat GitHub Release dengan tarball.

## Binary tunggal

Belum disediakan. Node SEA (single executable application) butuh
bundler + postject sebagai dev-dependency, yang mengorbankan sifat
zero-dependency ReyCode. Tarball + `npm link` adalah jalur rilis
resmi untuk sekarang; SEA bisa jadi proyek terpisah bila memang
dibutuhkan pengguna non-Node.
