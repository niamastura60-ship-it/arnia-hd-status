# ARNIA HD STATUS

Aplikasi iOS dan Android untuk meningkatkan gambar dan video sebelum dimuat naik ke WhatsApp Status atau Instagram Stories. Pemilik: ARNIA DIGITAL.

**Versi 1.0.0.** Web app iPhone: https://niamastura60-ship-it.github.io/arnia-hd-status/ (Safari > Share > Add to Home Screen, iOS 16.4 ke atas).

## Struktur

| Folder | Isi |
|---|---|
| `app/www` | Aplikasi penuh (UI + enjin). Tiada langkah build. |
| `app/plugins/arnia-media` | Plugin native: simpan ke galeri, kongsi ke WhatsApp/Instagram |
| `server` | Backend AI cloud. Node 22, tiada pustaka luar |
| `tools/train_upscaler.py` | Latih dan ukur semula penapis upscale |
| `.github/workflows/build.yml` | Bina APK Android dan semak binaan iOS secara automatik |
| `docs` | Kos AI dan cara mengaktifkan langganan |

## Uji percuma pada komputer (termasuk AI gambar)

1. Pasang Node.js 22.13 atau lebih baharu dari nodejs.org.
2. Muat turun Real-ESRGAN ncnn untuk Windows, macOS atau Linux di https://github.com/xinntao/Real-ESRGAN (bahagian Portable executable files). Percuma, sumber terbuka BSD-3-Clause.
3. Ekstrak zip itu ke folder `server/realesrgan`.
4. Dalam folder `server`, jalankan `node uji-percuma.mjs`.
5. Buka http://localhost:5173 dalam Chrome atau Edge. Pilih gambar, hidupkan **AI cloud**, tekan **Tingkatkan gambar**.

Media tidak keluar dari komputer. AI ini untuk gambar sahaja; video menggunakan enjin peranti. Komputer perlu GPU (Intel, AMD atau Nvidia) yang menyokong Vulkan.

## Dapatkan APK tanpa memasang apa-apa

1. Muat naik folder ini ke repositori GitHub peribadi, cabang `main`.
2. Buka tab **Actions**, tunggu kerja `android` selesai.
3. Muat turun `arnia-hd-status-debug-apk` dan pasang pada telefon Android.

## Bina sendiri

```
cd app
npm install
npm run native:add
npm run native:icons
npx cap sync
npx cap open android    # atau: npx cap open ios (perlu Mac + Xcode)
```

iPhone memerlukan akaun Apple Developer untuk TestFlight/App Store. Versi minimum: iOS 16.4, Android 7 dengan Android System WebView terkini.

## Teknologi

Capacitor 7: satu kod untuk iOS dan Android. Enjin menggunakan WebGL2 (GPU) dan WebCodecs (encoder video perkakasan telefon) dalam Web Worker, jadi UI tidak membeku.

- **Upscale**: penapis super-resolusi terlatih, dipilih ikut arah tepi setiap piksel. Ini pembelajaran mesin klasik, bukan AI generatif. Ia tidak mencipta butiran yang tiada.
- **AI gambar**: Real-ESRGAN `realesr-general-x4v3` (BSD-3-Clause) dijalankan terus pada GPU telefon oleh `js/ai.js`. Ditukar oleh `tools/tukar_model.py`; keluaran dibandingkan dengan PyTorch (beza purata bawah 0.1 daripada 255). Untuk gambar sahaja, bukan video.
- **Denoise**: tahap automatik berdasarkan ukuran hingar dan petak mampatan JPEG/H.264.
- **Audio**: disalin terus, tidak dikod semula.
- **Ketahanan**: video disimpan setiap ~2 saat ke IndexedDB dan boleh disambung selepas aplikasi ditutup.

## Status ujian

Diuji automatik dalam Chrome (tanpa GPU sebenar):

- Upscale 2x pada gambar yang tidak digunakan dalam latihan: 1.1 hingga 1.8 dB PSNR lebih baik daripada bicubic pada mampatan ringan; -0.3 hingga +0.5 dB pada JPEG kualiti 80 tanpa denoise.
- Video H.264 dengan B-frame, MOV diputar 90 darjah, video tanpa audio, potongan masa.
- Audio keluaran sama bait demi bait dengan asal.
- Batal, tutup aplikasi di tengah proses lalu sambung, fail rosak, format salah, had Free, tera air, batch, padam.
- Aliran AI cloud penuh melalui server dengan penyedia ujian.

**Belum diuji:** pelbagai model iPhone/Android fizikal, plugin iOS native, API fal.ai sebenar, pembelian App Store/Google Play, video HEVC/HDR.

### Senarai semak pada telefon sebenar

1. Pilih gambar 12 MP dan gambar WhatsApp lama yang kabur.
2. Video 10 s, 30 s dan 90 s. Catat masa dan suhu telefon.
3. Kunci skrin semasa video diproses, buka semula, pastikan ia bersambung.
4. Video iPhone (HEVC/HDR) dan video 60 fps.
5. Simpan ke galeri, kongsi ke WhatsApp Status dan Instagram.

## Had yang diketahui

- iOS dan Android menghentikan pemprosesan web semasa aplikasi di latar. Kerja bersambung apabila dibuka semula, bukan di latar.
- iOS tidak membenarkan aplikasi menghantar terus ke WhatsApp Status. Helaian kongsi rasmi digunakan; pengguna memilih WhatsApp di situ.
- Butiran wajah pada peranti menguatkan ciri sedia ada sahaja. Pemulihan wajah yang sangat kabur memerlukan AI cloud.
- WebM, AVI, MKV dan fragmented MP4 belum disokong.

## Server

```
cd server
cp .env.example .env     # isi SIGNING_SECRET dan PUBLIC_URL
npm test && npm start
```

Atau guna `Dockerfile`. Server mesti berada di belakang HTTPS. Dengan `AI_PROVIDER=none` tiada AI berjalan dan aplikasi memaparkannya sebagai tidak aktif.

## Terbitkan kemas kini laman

Laman iPhone dihidangkan daripada cabang `gh-pages`, yang mengandungi salinan `app/www`. Alat ujian (pelan Free/Premium, server AI) hanya muncul dengan `?uji` pada alamat.
