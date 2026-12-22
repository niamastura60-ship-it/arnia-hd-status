# Mengaktifkan langganan

Buat masa ini `billing.enabled = false`. Tiada pembayaran boleh dibuat dan skrin Premium menyatakannya dengan jelas.

1. Cipta produk langganan dalam App Store Connect dan Google Play Console.
2. Cipta projek RevenueCat, sambungkan kedua-dua kedai, cipta entitlement bernama `premium`.
3. `cd app && npm install @revenuecat/purchases-capacitor` (versi yang sepadan dengan Capacitor 7), kemudian `npx cap sync`.
4. Dalam `app/www/js/config.js`: `billing: { enabled: true, rcIos: 'appl_...', rcAndroid: 'goog_...' }`. Ini kunci SDK awam, bukan rahsia.
5. Server: tetapkan `REQUIRE_PREMIUM=true` dan `BILLING_WEBHOOK_SECRET`. Dalam RevenueCat, webhook ke `/v1/billing/webhook` dengan header `Authorization: Bearer <rahsia>`.
6. Uji pembelian sandbox pada kedua-dua platform sebelum pelancaran.

Had setiap pelan berada dalam `PLANS` di `app/www/js/config.js`. Suis "Uji Free / Premium" hilang sendiri apabila billing aktif.
Had harian pada peranti boleh ditetapkan semula oleh pengguna mahir; had AI cloud dikuatkuasakan di server.
