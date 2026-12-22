// Penyesuai penyedia AI. Setiap satu: cost(job), start(job,url,path)->ref, poll(ref)->{done,stream|path}|{failed}, cancel(ref)
import { spawn } from 'node:child_process'; import { existsSync } from 'node:fs'; import { resolve, dirname } from 'node:path';
const falBase = () => process.env.FAL_BASE || 'https://queue.fal.run', H = () => ({ authorization: 'Key ' + process.env.FAL_KEY, 'content-type': 'application/json', 'x-fal-object-lifecycle-preference': '{"expiration_duration_seconds":3600}' });
const J = async (u, o = {}) => { const r = await fetch(u, { ...o, headers: H(), signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error('fal ' + r.status); return r.json(); };
const fal = {
  name: 'fal.ai', kinds: ['photo', 'video'], ready: () => !!process.env.FAL_KEY && !!process.env.PUBLIC_URL,
  // Video: harga rasmi USD0.0072/saat pada 1080p 30fps, ganda dua hingga 60fps. Gambar: dibil ikut masa GPU; 0.01 ialah anggaran selamat.
  cost: j => j.kind === 'photo' ? .01 : .0072 * Math.max(1, j.seconds) * (j.fps > 30.5 ? 2 : 1),
  start: async (j, url) => { const [m, b] = j.kind === 'photo' ? ['fal-ai/esrgan', { image_url: url, scale: j.pixels > 1.5e6 ? 2 : 4, model: 'RealESRGAN_x4plus', face: true, output_format: 'jpeg' }] : ['fal-ai/bytedance-upscaler/upscale/video', { video_url: url, target_resolution: '1080p', target_fps: j.fps > 30.5 ? 60 : 30, enhancement_preset: 'ugc' }]; const r = await J(`${falBase()}/${m}`, { method: 'POST', body: JSON.stringify(b) }); return { s: r.status_url, r: r.response_url, c: r.cancel_url }; },
  poll: async ref => { const s = await J(ref.s); if (s.status !== 'COMPLETED') return {}; if (s.error) return { failed: 1 }; const r = await J(ref.r), u = (r.image || r.video)?.url; if (!u || !(u.startsWith('https://') || process.env.FAL_BASE)) return { failed: 1 }; const f = await fetch(u); if (!f.ok) throw new Error('muat turun ' + f.status); return { done: 1, stream: f.body }; },
  cancel: ref => J(ref.c, { method: 'PUT' }).catch(() => { }),
};
const procs = new Map();
const ncnn = {
  name: 'Real-ESRGAN (server sendiri)', kinds: ['photo'], ready: () => existsSync(process.env.NCNN_BIN || ''), cost: () => 0,
  start: async (j, url, path) => { const out = path + '.png', st = { out }; const p = spawn(resolve(process.env.NCNN_BIN), ['-i', resolve(path), '-o', resolve(out), '-n', 'realesrgan-x4plus', '-s', '4'], { stdio: 'ignore', cwd: dirname(resolve(process.env.NCNN_BIN)) }); st.p = p; p.on('exit', c => st.code = c ?? 1); p.on('error', () => st.code = 1); procs.set(path, st); return { path }; },
  poll: async ref => { const s = procs.get(ref.path); if (!s) return { failed: 1 }; if (s.code === undefined) return {}; procs.delete(ref.path); return s.code === 0 ? { done: 1, path: s.out } : { failed: 1 }; }, cancel: async ref => procs.get(ref.path)?.p.kill(),
};
export const provider = () => ({ fal, ncnn })[process.env.AI_PROVIDER] || null;
