// Barisan kerja: satu demi satu, boleh batal, boleh sambung selepas aplikasi ditutup.
import { db } from './store.js'; import { prefs, savePrefs, addUsage } from './prefs.js'; import { wake } from './native.js'; import { cloudProcess } from './cloud.js';
function host() { // worker jika boleh, jika tidak thread utama. sleep() menutup enjin dan memulangkan semua memori GPU kepada telefon
  let n = 0, w = null, direct = null, ready = null, pend = 0, tired = false; const cb = {};
  const boot = () => ready ||= new Promise(ok => { const fall = async () => { w?.terminate(); w = null; direct = await import('./engine.js'); ok(); }; if (direct) return ok(); try { w = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' }); const t = setTimeout(fall, 8000); w.onerror = () => { clearTimeout(t); fall(); }; w.onmessage = e => { const d = e.data; if (d.ready) { clearTimeout(t); return ok(); } if (d.tiada) { clearTimeout(t); return fall(); } const c = cb[d.n]; if (!c) return; if (d.prog) return c.prog?.(...d.prog); delete cb[d.n]; d.err ? c.no(Object.assign(new Error(d.err), { code: d.err, detail: d.detail })) : c.ok(d.r); }; } catch { fall(); } });
  const rest = () => { if (!tired || pend) return; tired = false; if (direct) return direct.call('release', {}); if (w) { const x = w; w = null; ready = null; x.postMessage({ n: 0, op: 'release', args: {} }); setTimeout(() => x.terminate(), 300); } };
  const f = async (op, args, prog) => { tired = false; pend++; try { await boot(); if (direct) return await direct.call(op, args, prog); return await new Promise((ok, no) => { cb[++n] = { ok, no, prog }; w.postMessage({ n, op, args }); }); } finally { pend--; rest(); } };
  f.sleep = () => { tired = true; rest(); }; return f;
}
export const preview = host(), work = host();
export const jobs = new Map(); const subs = new Set(); export const onJobs = f => (subs.add(f), () => subs.delete(f)); const emit = j => [...subs].forEach(f => f(j)); // salinan: pendengar boleh mendaftar semula semasa dipanggil
let running = null; const queue = []; const aborts = {};
export async function initJobs() { for (const j of await db.jobs().catch(() => [])) { if (['processing', 'queued'].includes(j.status)) { j.status = 'paused'; await db.putJob(j); } jobs.set(j.id, j); } if (prefs.purge) for (const j of [...jobs.values()]) if (Date.now() - j.created > prefs.purge * 864e5 && j.status !== 'paused') await removeJob(j.id); }
export const list = () => [...jobs.values()].sort((a, b) => b.created - a.created), active = () => running && jobs.get(running), waiting = () => queue.length;
export async function own(b) { const a = [], N = 8 << 20; for (let o = 0; o < b.size; o += N) a.push(await b.slice(o, o + N).arrayBuffer()); return new Blob(a, { type: b.type }); }
let recent = {}; // hasil terakhir dalam memori, tidak bergantung pada storan
export const file = async (id, k) => k === 'out' && recent.id === id ? recent.blob : db.getFile(id + ':' + k);
let warm; export const setWatermark = b => warm = b;
export async function addJob(d) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6), j = { id, kind: d.kind, name: d.name, created: Date.now(), status: 'queued', settings: d.settings, out: d.out, start: d.start || 0, end: d.end || 0, cloud: !!d.cloud, mute: !!d.mute, origSize: d.blob.size, info: d.info, p: 0, label: 'Menunggu giliran' };
  const q = await navigator.storage?.estimate?.().catch(() => null); if (q && q.quota - q.usage < d.blob.size * 2 + 3e7) throw Object.assign(new Error(), { code: 'STORAN' });
  await db.putFile(id + ':orig', d.blob); await db.putJob(j); jobs.set(id, j); queue.push(id); pump(); return id;
}
export function resume(id) { const j = jobs.get(id); if (!j || queue.includes(id) || running === id) return; j.status = 'queued'; j.error = null; queue.push(id); emit(j); pump(); }
export async function cancel(id) { const i = queue.indexOf(id); if (i >= 0) { queue.splice(i, 1); const j = jobs.get(id); j.status = 'cancelled'; await db.putJob(j); emit(j); return; } if (running === id) { aborts[id]?.abort(); work('cancel', { id }); } }
export async function removeJob(id) { if (running === id) return; const i = queue.indexOf(id); if (i >= 0) queue.splice(i, 1); jobs.delete(id); await db.delJob(id); emit(null); }
export async function clearAll() { for (const j of list()) await removeJob(j.id); }
// AI membesarkan 4x, jadi had 1024 piksel sudah cukup untuk hasil 4K dan mengelakkan kehabisan memori GPU
async function shrink(b, max = 1024) { const i = await createImageBitmap(b), k = Math.min(1, max / Math.max(i.width, i.height)), c = document.createElement('canvas'); c.width = Math.round(i.width * k); c.height = Math.round(i.height * k); const s = k < 1 ? await createImageBitmap(i, { resizeWidth: c.width, resizeHeight: c.height, resizeQuality: 'high' }) : i; c.getContext('2d').drawImage(s, 0, 0); i.close(); return new Promise(r => c.toBlob(r, 'image/jpeg', .95)); }
async function pump() {
  if (running || !queue.length) return; const id = running = queue.shift(), j = jobs.get(id), ab = aborts[id] = new AbortController(); j.status = 'processing'; j.error = null; j.started = Date.now(); await db.putJob(j); emit(j); if (prefs.wake) wake(true);
  const prog = (lo, hi) => (p, label, eta, x) => { j.p = lo + p * (hi - lo); j.label = label; j.eta = eta ?? null; j.frames = x || j.frames; emit(j); };
  for (let tries = 0; ; tries++) {
    try {
      await work('uncancel', { id }); const orig = await file(id, 'orig'); let src = orig, s = j.settings; if (!orig) throw Object.assign(new Error(), { code: 'FAIL_HILANG' });
      if (j.cloud) { src = await file(id, 'cloud'); if (!src) { src = await cloudProcess({ blob: j.kind === 'photo' ? await shrink(orig) : orig, kind: j.kind, remote: j.remote, onRemote: r => { j.remote = r; return db.putJob(j); }, signal: ab.signal }, prog(0, 1)); await db.putFile(id + ':cloud', src); } s = { ...s, ai: false, denoise: 0, sharp: Math.round(s.sharp * .4) }; }
      const t0 = performance.now(), r = await work(j.kind, { id, blob: src, audioBlob: j.cloud && j.kind === 'video' ? orig : null, settings: s, out: j.out, wm: warm, start: j.start, end: j.end, mute: j.mute }, prog(j.cloud ? .5 : 0, 1));
      r.blob = await own(r.blob); // salinan milik thread utama sebelum worker ditutup
      recent = { id, blob: r.blob }; await db.putFile(id + ':out', r.blob); // hasil disimpan dahulu, barulah status ditukar
      if (j.kind === 'video' && r.frames - r.resumedFrom > 20) savePrefs({ speed: (performance.now() - t0) / (r.frames - r.resumedFrom) / (r.W * r.H) });
      if (r.ai) savePrefs({ aiSpeed: r.ai.ms / r.ai.px });
      j.result = { W: r.W, H: r.H, size: r.blob.size, ai: !!r.ai, audio: r.audio, duration: r.duration, quality: r.quality, fps: r.fps }; j.status = 'done'; j.p = 1; j.finished = Date.now(); await db.putJob(j); await db.delParts(id); await db.delFile(id + ':cloud'); if (!prefs.keepOrig) await db.delFile(id + ':orig'); addUsage(); break;
    } catch (e) {
      const c = e.code && typeof e.code === 'string' ? e.code : String(e.message || e);
      if (c === 'DIBATAL') { j.status = 'cancelled'; await db.delParts(id).catch(() => { }); break; }
      if (c === 'CHECKPOINT_BEZA' || c === 'YUV_TIADA') await db.delParts(id);
      // Sistem boleh merampas GPU/codec semasa skrin terkunci: tunggu kembali aktif, kemudian sambung dari checkpoint
      if (tries < 3 && !/^(VIDEO_|AUDIO_|GAMBAR_|FAIL_|STORAN|CLOUD|HAD|GPU_TIADA)/.test(c)) { j.label = 'Menyambung semula'; emit(j); if (document.hidden) await new Promise(r => document.addEventListener('visibilitychange', r, { once: true })); await new Promise(r => setTimeout(r, 600)); continue; }
      j.status = 'failed'; j.error = c; j.detail = e.detail; break;
    }
  }
  delete aborts[id]; await db.putJob(j).catch(() => { }); running = null; emit(j); if (queue.length) pump(); else { wake(false); work.sleep(); }
}
document.addEventListener('visibilitychange', () => { if (!document.hidden && running && prefs.wake) wake(true); });
