# Kos AI cloud dan alternatif

Harga disemak pada 22 Disember 2026. Semak semula sebelum mengaktifkan.

| Pilihan | Gambar | Video 1080p, 30 fps | Nota |
|---|---|---|---|
| Pada peranti (sudah ada) | USD 0 | USD 0 | Tiada butiran baharu dicipta |
| Server sendiri, Real-ESRGAN | USD 0 setiap gambar | Tidak disediakan | Perlu sewa server GPU. `AI_PROVIDER=ncnn` |
| fal.ai ESRGAN | USD 0.00111 sesaat masa GPU | - | Lalai `AI_PROVIDER=fal`. Anggaran dalaman kami USD 0.01 setiap gambar |
| fal.ai ByteDance Upscaler | - | USD 0.0072 sesaat | 30 s = USD 0.22, 90 s = USD 0.65. Ganda dua untuk 60 fps |
| fal.ai SeedVR2 | - | USD 0.001 setiap megapiksel | 30 s 1080x1920 = lebih kurang USD 1.87 |

Sumber: halaman model rasmi fal.ai (fal-ai/esrgan, fal-ai/bytedance-upscaler/upscale/video, fal-ai/seedvr/upscale/video).

Kawalan kos dalam server: had kerja setiap peranti (`DAILY_LIMIT`), had belanja harian (`MAX_DAILY_USD`), had panjang video, dan pilihan Premium sahaja (`REQUIRE_PREMIUM`).

Contoh: 1,000 pengguna Premium x 10 video 30 s sebulan = 10,000 x USD 0.216 = USD 2,160 sebulan. Tetapkan harga langganan berdasarkan angka ini.

Yuran lain: Apple Developer Program USD 99 setahun, Google Play Console USD 25 sekali.

## Mengaktifkan

1. Daftar fal.ai, cipta kunci API, letakkan dalam `server/.env` (`FAL_KEY`). Jangan letak dalam aplikasi.
2. Tetapkan `AI_PROVIDER=fal`, pasang server dengan HTTPS.
3. Isi `cloudUrl` dalam `app/www/js/config.js`.
4. Uji satu gambar dan satu video pendek; bandingkan caj sebenar dengan jadual di atas.
5. Kemas kini dasar privasi: media dihantar kepada fal.ai sebagai pemproses.
