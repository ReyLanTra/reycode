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
Pencarian web 2026-12-28 tidak menemukan paket `reycode` di npm,
tetapi ketersediaan nama hanya pasti lewat registry:

1. `npm view reycode` — error 404 berarti nama tersedia.
   Bila sudah dipakai orang, pakai nama scoped, misalnya
   `@<username-npm>/reycode` (ubah `name` di package.json;
   perintah `reycode` tetap sama karena dari field `bin`, tetapi
   instalasinya menjadi `npm install -g @<username-npm>/reycode`).
2. `npm login` dengan akun pemilik.
3. `npm publish` — sesudah ini siapa pun bisa
   `npm install -g reycode`.
4. Rilis berikutnya: naikkan `version`, perbarui CHANGELOG,
   `npm publish`, lalu buat GitHub Release dengan tarball.

## Binary tunggal

Belum disediakan. Node SEA (single executable application) butuh
bundler + postject sebagai dev-dependency, yang mengorbankan sifat
zero-dependency ReyCode. Tarball + `npm link` adalah jalur rilis
resmi untuk sekarang; SEA bisa jadi proyek terpisah bila memang
dibutuhkan pengguna non-Node.
