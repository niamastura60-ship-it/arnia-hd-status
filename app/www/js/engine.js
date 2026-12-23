// Operasi enjin. Berjalan dalam Web Worker; jika tidak disokong, dipanggil terus di thread utama.
import { Enhancer, layout } from './gl.js';
import { demux, mux, readSample, MediaError } from './mp4.js';
import { db } from './store.js';
import { Net } from './ai.js';
let en; const cancelled = new Set();
const gl = () => { if (en && en.gl.isContextLost()) en = null; return en ||= new Enhancer(); };
let noYuv = false; // ditetapkan jika pelayar menolak bingkai I420
let net, netBuf; const loadNet = async () => { const g = gl(); if (net?.gl === g.gl) return net; netBuf ||= await (async () => { const r = await fetch(new URL('../assets/ai.bin', import.meta.url)); if (!r.ok) throw new Error('AI_MODEL'); return r.arrayBuffer(); })(); return net = new Net(g.gl, netBuf); };
const stop = id => { if (cancelled.has(id)) throw new MediaError('DIBATAL'); };
const tick = () => new Promise(r => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });

async function bitmap(blob, cap = 4096) {
  let b; try { b = await createImageBitmap(blob); } catch { throw new MediaError('GAMBAR_FORMAT'); }
  const m = Math.min(gl().maxTex, cap), W0 = b.width, H0 = b.height, k = m / Math.max(b.width, b.height);
  if (k < 1) { const s = await createImageBitmap(b, { resizeWidth: Math.round(b.width * k), resizeHeight: Math.round(b.height * k), resizeQuality: 'high' }); b.close(); b = s; }
  b.asal = [W0, H0]; return b;
}
const merge = (s, a) => s && ({ sharp: s.sharp, face: s.face ?? 40, denoise: s.denoise ?? a.denoise });
const snap = async () => { gl().finish(); return gl().canvas.transferToImageBitmap ? gl().canvas.transferToImageBitmap() : createImageBitmap(gl().canvas); };

async function decoderFor(m) {
  if (typeof VideoDecoder === 'undefined' || typeof VideoEncoder === 'undefined') throw new MediaError('VIDEO_PERANTI');
  const v = m.video, c = { codec: v.codec, codedWidth: v.w, codedHeight: v.h, ...(v.description && { description: v.description }) };
  const tries = [c]; if (/^h(vc|ev)1/.test(v.codec)) for (const k of ['hvc1.2.4.L153.B0', 'hvc1.1.6.L153.B0']) tries.push({ ...c, codec: k });
  for (const x of tries) if ((await VideoDecoder.isConfigSupported(x).catch(() => ({}))).supported) return x;
  throw new MediaError('VIDEO_CODEC', `${v.type}, ${v.codec}, ${m.width}×${m.height}, ${Math.round(m.fps)} fps`);
}
const keyBefore = (v, t) => { let k = 0; for (let i = 0; i < v.n; i++) if (v.key[i] && v.sec(i) <= t + 1e-4) k = i; return k; };

async function frameAt(m, t) {
  const cfg = await decoderFor(m), v = m.video; let best = null, err; const d = new VideoDecoder({ output: f => { if (!best || (f.timestamp <= t * 1e6 + 500)) { best?.close(); best = f; } else f.close(); }, error: e => err = e });
  d.configure(cfg); const k = keyBefore(v, t);
  for (let i = k; i < v.n && !err; i++) { if (i > k && v.sec(i) > t + .3) break; d.decode(new EncodedVideoChunk({ type: v.key[i] ? 'key' : 'delta', timestamp: Math.round(v.sec(i) * 1e6), data: await readSample(m.blob, v, i) })); }
  try { await d.flush(); } catch (e) { err ||= e; } if (d.state !== 'closed') d.close(); if (!best) throw new MediaError(err ? 'VIDEO_CODEC' : 'VIDEO_ROSAK', `${v.type}, ${v.codec}, ${m.width}×${m.height}, ${err?.message || 'tiada frame'}`); return best;
}

const pvs = []; // cache pratonton: 2 sumber terakhir, dikenal pasti dengan key
async function source(blob, kind, t = 0, key) {
  let p = key && pvs.find(x => x.key === key); if (p && p.t === t) return p;
  if (kind === 'photo') { const img = await bitmap(blob, 2048); p = { img, rot: 0, info: { width: img.asal[0], height: img.asal[1] } }; }
  else { const m = p?.m || await demux(blob), img = await frameAt(m, t); p = { m, img, rot: m.video.rot, info: { width: m.width, height: m.height, duration: m.duration, fps: m.fps, codec: m.video.codec, audio: m.audio ? (m.audio.entry ? m.audio.type : 'x') : null, audioType: m.audio?.type } }; }
  p.key = key; p.t = t; const i = pvs.findIndex(x => x.key === key); if (i >= 0) pvs.splice(i, 1)[0].img.close(); pvs.push(p); while (pvs.length > 2) pvs.shift().img.close();
  p.an = gl().analyze(p.img, p.rot); return p;
}

// Safari: Blob daripada IndexedDB menjadi tidak sah selepas rekodnya dipadam. Salin semua bait supaya hasil berdiri sendiri.
async function solid(b) { const a = [], N = 8 << 20; for (let o = 0; o < b.size; o += N) a.push(new Uint8Array(await b.slice(o, o + N).arrayBuffer())); return new Blob(a, { type: b.type }); }
async function encoderCfg(W, H, fps, bitrate) {
  const px = W * H, lv = px <= 921600 && fps <= 31 ? '1f' : px > 2228224 ? '33' : fps > 31 ? '2a' : '28';
  for (const p of ['6400', '4d00', '42e0', '4200']) for (const hw of ['prefer-hardware', 'no-preference']) { const c = { codec: 'avc1.' + p + lv, width: W, height: H, bitrate, framerate: Math.round(fps), avc: { format: 'avc' }, latencyMode: 'quality', hardwareAcceleration: hw, bitrateMode: 'variable' }; if ((await VideoEncoder.isConfigSupported(c).catch(() => ({}))).supported) return c; }
  throw new MediaError('VIDEO_PERANTI');
}
export function videoPlan(info, out, start, end) {
  const dur = Math.max(.1, end - start), fps = out.mode === 'status' ? Math.min(30, info.fps) : Math.min(60, info.fps), l = layout(info.width, info.height, out), px = l.W * l.H;
  let br = Math.min(px > 2.3e6 ? 30e6 : 14e6, px * Math.max(fps, 24) * .2); const cap = out.mode === 'status' ? 60e6 : 1.5e9; br = Math.min(br, (cap * 8 / dur - 256e3) * .92); if (out.size === 720) br = Math.min(4e6, Math.max(1.6e6, 15e6 * 8 / dur - 160e3)); // WhatsApp: 720p, 30 fps, sasaran bawah 16 MB
  return { fps, bitrate: Math.round(br), frames: Math.round(dur * fps), W: l.W, H: l.H, bytes: Math.round((br + 128e3) * dur / 8) };
}

const ops = {
  async open({ blob, kind, t, key }) { const s = await source(blob, kind, t, key); return { info: s.info, an: s.an }; },
  async preview({ blob, kind, t, key, settings, out, wm, before }) {
    const s = await source(blob, kind, t, key), g = gl(); if (wm && !g.wm) g.setWatermark(wm); const t0 = performance.now(); g.render(s.img, s.rot, out, before ? null : merge(settings, s.an)); const b = await snap(); g.trim(); return { bitmap: b, ms: performance.now() - t0 };
  },
  async photo({ id, blob, settings, out, wm }, prog) {
    prog(.05, 'Membaca gambar'); const g = gl(), b = await bitmap(blob); stop(id); if (wm && !g.wm) g.setWatermark(wm);
    prog(.25, 'Menganalisis hingar dan cahaya'); const an = g.analyze(b); await tick(); stop(id);
    let pre = null, ai = null; if (settings.ai) { prog(.08, 'Menyediakan AI'); const t0 = performance.now(); try { const n = await loadNet(); const r = await g.aiPass(n, b, 0, out, async p => { prog(.1 + p * .65, 'AI sedang memulihkan butiran'); await tick(); stop(id); }); net = null; n.free(); g.trim(); pre = r.tex; ai = { ms: performance.now() - t0, px: r.px }; } catch (e) { if (e.code === 'DIBATAL' || g.gl.isContextLost()) throw e; console.warn('AI', e); } }
    const S = merge(settings, an); if (pre) S.sharp = Math.round(S.sharp * .5); prog(.76, 'Meningkatkan butiran'); const l = g.render(b, 0, out, S, null, pre); g.finish(); b.close(); g.trim(); await tick(); stop(id);
    prog(.8, 'Mengoptimumkan saiz fail'); let q = .95, o = await g.toBlob('image/jpeg', q); const cap = out.mode === 'status' ? 1.6e6 : 12e6; while (o.size > cap && q > .8) { q -= .04; stop(id); o = await g.toBlob('image/jpeg', q); }
    prog(1, 'Siap'); return { blob: o, W: l.W, H: l.H, quality: Math.round(q * 100), noise: an.noise, ai };
  },
  // Video: nyahkod -> enhance -> kod H.264, checkpoint setiap ~2 saat supaya boleh disambung
  async video({ id, blob, audioBlob, settings, out, wm, start, end, mute }, prog) {
    const m = await demux(blob), v = m.video, g = gl(); if (wm && !g.wm) g.setWatermark(wm); end = Math.min(end || m.duration, m.duration);
    const am = audioBlob ? await demux(audioBlob) : m; if (mute) am.audio = null; if (am.audio && !am.audio.entry) throw new MediaError('AUDIO_FORMAT');
    const info = { width: m.width, height: m.height, fps: m.fps }, pl = videoPlan(info, out, start, end), lay = layout(m.width, m.height, out), cfg = await decoderFor(m), ecfg = await encoderCfg(lay.W, lay.H, pl.fps, pl.bitrate);
    const mid = await frameAt(m, (start + end) / 2), S = merge(settings, g.analyze(mid, v.rot)); mid.close();
    let parts = await db.parts(id); const last = parts.length ? parts[parts.length - 1].pts.at(-1) : -1; let desc = parts[0]?.desc || null, seq = parts.length, done = parts.reduce((a, p) => a + p.pts.length, 0); const done0 = done;
    let err = null, cur = [], writes = Promise.resolve(), queue = [], wake = null, encIn = 0, encOut = 0; const poke = () => { wake?.(); wake = null; }, wait = () => new Promise(r => { wake = r; setTimeout(r, 250); }); const fail = e => { err ||= e; poke(); };
    const save = () => { if (!cur.length) return; const p = { job: id, seq: seq++, desc, blob: new Blob(cur.map(c => c.d)), sizes: cur.map(c => c.d.length), pts: cur.map(c => c.t), key: cur.map(c => c.k) }; cur = []; writes = writes.then(() => db.putPart(p)).catch(fail); };
    const enc = new VideoEncoder({ output: (c, md) => {
      encOut++; if (md?.decoderConfig?.description) { const x = md.decoderConfig.description, d = new Uint8Array(x.buffer ? x.buffer.slice(x.byteOffset, x.byteOffset + x.byteLength) : x.slice(0)); if (desc && (desc.length !== d.length || desc.some((b, i) => b !== d[i]))) return fail(new MediaError('CHECKPOINT_BEZA')); desc = d; }
      if (c.type === 'key') save(); const u = new Uint8Array(c.byteLength); c.copyTo(u); cur.push({ d: u, t: c.timestamp, k: c.type === 'key' ? 1 : 0 }); poke(); }, error: fail });
    enc.configure(ecfg); const dec = new VideoDecoder({ output: f => { queue.push(f); poke(); }, error: fail }); dec.configure(cfg);
    const from = last >= 0 ? last / 1e6 : 0, k0 = keyBefore(v, start + from); let yuvOk = !noYuv, i = k0, next = last >= 0 ? last + 1 : 0, lastKey = -1e9, flushed = false, n = 0, over = false; const step = 1e6 / pl.fps, thin = m.fps > pl.fps * 1.2, deep = m.width * m.height > 2.5e6 ? 3 : 6, slot = x => Math.floor(x / step + .25), t0 = performance.now(); let lastSlot = last >= 0 ? slot(last) : -1;
    prog(done / pl.frames, last >= 0 ? 'Menyambung dari checkpoint' : 'Meningkatkan video', null);
    try {
      for (;;) {
        stop(id); if (err) throw err;
        while (!over && i < v.n && dec.decodeQueueSize < deep && queue.length < deep) { if (v.sec(i) > end + 1) { i = v.n; break; } dec.decode(new EncodedVideoChunk({ type: v.key[i] ? 'key' : 'delta', timestamp: Math.round(v.sec(i) * 1e6), data: await readSample(blob, v, i) })); i++; }
        if (i >= v.n && !flushed) { flushed = true; dec.flush().then(() => { flushed = 'ok'; poke(); }, fail); }
        const f = queue.shift();
        if (!f) { if (over || (flushed === 'ok' && !queue.length)) break; await wait(); continue; }
        const t = f.timestamp - Math.round(start * 1e6);
        if (f.timestamp >= end * 1e6) { f.close(); over = true; for (const q of queue) q.close(); queue = []; break; }
        // Buang frame hanya bila sumber memang lebih laju (cth. 60 ke 30), ikut grid tetap supaya pergerakan rata
        if (t < -500 || t < next || (thin && slot(Math.max(0, t)) <= lastSlot)) { f.close(); continue; }
        while (enc.encodeQueueSize > 3 && !err) await wait();
        const ts = Math.max(0, t); let raw = null; try { if (yuvOk) raw = g.renderYUV(f, v.rot, out, S, lay); if (!raw) g.render(f, v.rot, out, S, lay); } finally { f.close(); } if (g.gl.isContextLost()) throw new Error('GPU_HILANG');
        let o = null; if (raw) try { o = new VideoFrame(raw, { format: 'I420', codedWidth: lay.W, codedHeight: lay.H, timestamp: ts, duration: Math.round(step), colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: false } }); } catch { yuvOk = false; }
        if (!o) { if (raw) throw new MediaError('YUV_TIADA'); o = new VideoFrame(g.canvas, { timestamp: ts, duration: Math.round(step), alpha: 'discard' }); } const key = ts - lastKey >= 2e6; if (key) lastKey = ts; enc.encode(o, { keyFrame: key }); o.close(); encIn++;
        next = ts + 1; lastSlot = slot(ts); done++; n++; if (n % 3 === 0 || n < 3) { const el = (performance.now() - t0) / 1000; prog(Math.min(.98, done / pl.frames), 'Meningkatkan video', n > 5 ? el / n * Math.max(0, pl.frames - done) : null, { done, total: pl.frames }); } await tick();
      }
      await enc.flush(); if (err) throw err; save(); await writes; if (err) throw err;
    } catch (e) { if (e.code === 'YUV_TIADA') noYuv = true; throw e; } finally { for (const q of queue) try { q.close(); } catch { } for (const c of [dec, enc]) try { if (c.state !== 'closed') c.close(); } catch { } await writes.catch(() => { }); }
    prog(.99, 'Menggabungkan audio asal'); parts = await db.parts(id); if (!parts.length) throw new MediaError('VIDEO_ROSAK');
    const o = await solid(mux({ w: lay.W, h: lay.H, description: desc, parts: parts.map(p => p.blob), sizes: parts.flatMap(p => p.sizes), pts: parts.flatMap(p => p.pts), key: parts.flatMap(p => p.key) }, am.audio ? { track: am.audio, blob: am.blob, start, end } : null, end - start));
    prog(.995, 'Menyemak hasil'); try { const c = await demux(o); (await frameAt(c, Math.min(c.duration / 2, 1))).close(); } catch (e) { throw new MediaError('HASIL_ROSAK', e.detail || e.message); }
    return { blob: o, W: lay.W, H: lay.H, audio: am.audio ? am.audio.type : null, frames: done, resumedFrom: done0, fps: pl.fps, duration: end - start };
  },
  release() { for (const p of pvs.splice(0)) p.img.close(); net = null; const g = en; en = null; g?.gl.getExtension('WEBGL_lose_context')?.loseContext(); },
  cancel({ id }) { cancelled.add(id); }, uncancel({ id }) { cancelled.delete(id); },
};
export async function call(op, args, prog = () => { }) { return ops[op](args, prog); }
