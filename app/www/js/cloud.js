// Klien server ARNIA. Media hanya dihantar selepas pengguna bersetuju untuk kerja itu.
import { CONFIG } from './config.js'; import { prefs, savePrefs } from './prefs.js';
export const cloudUrl = () => (prefs.cloudUrl || CONFIG.cloudUrl).replace(/\/+$/, ''); let st = { ok: false, why: 'Server AI belum ditetapkan.' };
export const cloudState = () => st; const er = c => Object.assign(new Error(c), { code: c });
export async function checkCloud() {
  const u = cloudUrl(); if (!u) return st = { ok: false, why: 'Server AI belum ditetapkan.' };
  try { const r = await fetch(u + '/v1/status', { signal: AbortSignal.timeout(6000) }), j = await r.json(); return st = j.ai ? { ok: true, ...j } : { ok: false, why: 'Server dihubungi, tetapi penyedia AI belum diaktifkan.' }; } catch { return st = { ok: false, why: 'Server AI tidak dapat dihubungi.' }; }
}
export async function ensureDevice() { if (!prefs.token) { const r = await fetch(cloudUrl() + '/v1/devices', { method: 'POST' }); if (!r.ok) throw er('CLOUD'); const j = await r.json(); savePrefs({ token: j.token, deviceId: j.id }); } return prefs.deviceId; }
async function api(path, o = {}, retry = true) {
  await ensureDevice(); const r = await fetch(cloudUrl() + path, { ...o, headers: { ...o.headers, authorization: 'Bearer ' + prefs.token } });
  if (r.status === 401 && retry) { savePrefs({ token: '' }); return api(path, o, false); } if (!r.ok) { const j = await r.json().catch(() => ({})); throw er(j.error || 'CLOUD'); } return r;
}
export async function cloudProcess({ blob, kind, remote, onRemote, signal }, prog) {
  try {
    if (!remote) { prog(.02, 'Memuat naik ke server AI'); const r = await api('/v1/jobs?kind=' + kind, { method: 'POST', body: blob, signal, headers: { 'content-type': blob.type || 'application/octet-stream', 'x-arnia-consent': 'yes' } }); remote = (await r.json()).id; await onRemote(remote); }
    for (let n = 0; ; n++) { await new Promise((r, x) => { const t = setTimeout(r, Math.min(5000, 1200 + n * 200)); signal.onabort = () => { clearTimeout(t); x(er('DIBATAL')); }; }); const j = await (await api('/v1/jobs/' + remote, { signal })).json(); if (j.status === 'done') break; if (j.status === 'failed') throw er(j.error || 'CLOUD'); prog(Math.min(.45, .1 + n * .01), 'AI cloud sedang memproses'); }
    prog(.48, 'Memuat turun hasil AI'); const out = await (await api(`/v1/jobs/${remote}/result`, { signal })).blob(); api('/v1/jobs/' + remote, { method: 'DELETE' }).catch(() => { }); return out;
  } catch (e) { if (signal.aborted) { if (remote) api('/v1/jobs/' + remote, { method: 'DELETE' }).catch(() => { }); throw er('DIBATAL'); } throw e.code && typeof e.code === 'string' ? e : er('CLOUD'); }
}
