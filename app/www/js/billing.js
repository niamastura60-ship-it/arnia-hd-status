// Struktur langganan. Tiada pembelian palsu: selagi CONFIG.billing.enabled = false, tiada apa boleh dibeli.
import { CONFIG } from './config.js'; import { setEntitled } from './prefs.js'; import { cloudUrl, ensureDevice } from './cloud.js';
const rc = () => window.Capacitor?.Plugins?.Purchases;
export const billingReady = () => CONFIG.billing.enabled && !!rc();
const apply = i => setEntitled(!!(i?.customerInfo || i)?.entitlements?.active?.premium);
export async function initBilling() { if (!billingReady()) return; const ios = window.Capacitor.getPlatform() === 'ios'; const appUserID = cloudUrl() ? await ensureDevice().catch(() => null) : null; // ID yang sama dipakai server untuk sahkan Premium
  await rc().configure({ apiKey: ios ? CONFIG.billing.rcIos : CONFIG.billing.rcAndroid, ...(appUserID && { appUserID }) }); apply(await rc().getCustomerInfo()); }
export async function offers() { if (!billingReady()) return []; const o = await rc().getOfferings(); return (o.current?.availablePackages || []); }
export async function buy(pkg) { apply(await rc().purchasePackage({ aPackage: pkg })); }
export async function restore() { apply(await rc().restorePurchases()); }
