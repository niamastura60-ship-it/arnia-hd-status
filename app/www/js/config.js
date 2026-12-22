// Konfigurasi awam sahaja. JANGAN letak API key di sini: kunci AI hanya berada di server.
export const CONFIG = {
  version: '1.0.1',
  cloudUrl: '',              // cth. 'https://api.arnia.my' selepas server dipasang
  billing: { enabled: false }, // tukar kepada true selepas produk App Store / Google Play siap (lihat docs/LANGGANAN.md)
  whatsapp: { maxSeconds: 90, maxBytes: 64e6 },
};
export const PLANS = {
  free: { name: 'Free', daily: 5, video: false, batch: false, maxEdge: 1920, watermark: true, cloud: false, ai: false },
  premium: { name: 'Premium', daily: 200, video: true, batch: true, maxEdge: 3840, watermark: false, cloud: true, ai: true },
};
