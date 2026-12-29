# Kedai 3 Bidadari Barokah — Aplikasi Pelanggan (Firebase RTDB + Lokasi + Notifikasi)

## Setup Firebase Realtime Database (3 Menit)
1. Buka https://console.firebase.google.com/ → buat project baru.
2. Pilih **Build → Realtime Database → Create Database** (lokasi Singapura / `asia-southeast1` → Start in test mode).
3. Salin URL database Anda (contoh: `https://kedai-3-bidadari-default-rtdb.asia-southeast1.firebasedatabase.app`).
4. Buka file `firebase-config.js`, tempel URL ke bagian `databaseURL`.
5. (Opsional) Di tab **Rules** Firebase RTDB, paste isi file `firebase-rules.json` lalu klik **Publish**.

## Deploy ke GitHub Pages
1. Upload seluruh isi ZIP ini ke repository `kedai-3-bidadari-pelanggan`.
2. Buka **Settings → Pages → Source: GitHub Actions**.
3. Setiap commit perubahan otomatis meng-update HP member tanpa uninstall.

## Fitur Baru
- **Firebase RTDB Real-time:** Pesanan, booking biliar, sewa acara, & member langsung masuk ke HP Admin.
- **Lokasi GPS:** Cek jarak ke kedai, tombol Rute Google Maps, dan opsi lampirkan GPS saat memesan.
- **Notifikasi:** Tombol lonceng **Aktifkan Notifikasi** untuk pemberitahuan real-time saat status pesanan berubah.
