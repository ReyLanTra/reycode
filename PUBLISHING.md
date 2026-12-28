# Menerbitkan ReyCode

## Tarball rilis (tanpa akun apa pun)

    npm test
    npm run package        # dist/reycode-<versi>.tar.gz + .sha256

Pengguna memasang dari tarball:

    tar -xzf reycode-0.8.0-R.tar.gz
    cd reycode && npm link

## npm publish (butuh akun npm pemilik)

1. Cek nama masih tersedia: `npm view reycode`
   Bila sudah dipakai orang, pakai nama scoped, misalnya
   `@<username-npm>/reycode` (ubah `name` di package.json;
   perintah `reycode` tetap sama karena dari field `bin`).
2. Pastikan `.env` tidak ada di folder ini dan `npm run pack:check`
   hanya menampilkan file yang memang mau diterbitkan
   (field `files` di package.json yang menentukan).
3. Naikkan `version` di package.json (semver, tanpa akhiran `-R`
   untuk rilis publik, mis. `0.8.0`).
4. `npm login` lalu `npm publish`.

Catatan: versi `0.8.0-R` adalah prerelease menurut semver;
`npm publish` akan menerbitkannya dengan tag `latest` kecuali
diberi `--tag next`. Untuk rilis pertama ke publik lebih bersih
memakai `0.8.0` atau langsung `1.0.0` setelah masa coba.

## Binary tunggal

Belum disediakan. Node SEA (single executable application) butuh
bundler + postject sebagai dev-dependency, yang mengorbankan sifat
zero-dependency ReyCode. Tarball + `npm link` adalah jalur rilis
resmi untuk sekarang; SEA bisa jadi proyek terpisah bila memang
dibutuhkan pengguna non-Node.
