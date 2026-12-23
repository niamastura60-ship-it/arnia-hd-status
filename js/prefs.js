import { CONFIG, PLANS } from './config.js';
const mem = {}; const get = k => { try { return localStorage.getItem(k); } catch { return mem[k] ?? null; } }, set = (k, v) => { mem[k] = v; try { localStorage.setItem(k, v); } catch { } };
const DEF = { onboarded: false, sharp: 55, fit: 'black', fitV: 0, keepOrig: true, wake: true, purge: 0, cloudUrl: '', testPlan: 'premium', token: '', speed: 0, ai: true, aiSpeed: 0, gaya: 'ultra' };
let p = { ...DEF }; try { p = { ...DEF, ...JSON.parse(get('arnia') || '{}') }; } catch { }
if (!p.fitV) p = { ...p, fit: p.fit === 'blur' ? 'black' : p.fit, fitV: 1 }; // latar kabur bukan lagi lalai
export const prefs = p, savePrefs = o => { Object.assign(p, o); set('arnia', JSON.stringify(p)); };
// Bila billing belum aktif, pelan ikut suis ujian. Bila aktif, ikut entitlement yang disahkan oleh billing.js.
export const DEV = new URLSearchParams(location.search).has('uji'); // alat ujian hanya dengan ?uji
export let entitled = false; export const setEntitled = v => entitled = v;
export const planId = () => CONFIG.billing.enabled ? (entitled ? 'premium' : 'free') : DEV ? p.testPlan : 'premium', plan = () => PLANS[planId()];
const day = () => { const d = new Date(); return `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`; };
export const usage = () => { try { const u = JSON.parse(get('arnia-guna') || '{}'); return u.day === day() ? u.n : 0; } catch { return 0; } };
export const addUsage = () => set('arnia-guna', JSON.stringify({ day: day(), n: usage() + 1 }));
export const left = () => Math.max(0, plan().daily - usage());
