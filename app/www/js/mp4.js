// Demuxer + muxer MP4/MOV kecil tanpa pustaka luar. Audio disalin bait demi bait (tidak dikod semula).
const td = new TextDecoder('latin1');
const R = u8 => new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
function* boxes(u8, a = 0, b = u8.length) { const d = R(u8); while (a + 8 <= b) { let s = d.getUint32(a), h = 8; const t = td.decode(u8.subarray(a + 4, a + 8)); if (s === 1) { s = Number(d.getBigUint64(a + 8)); h = 16; } else if (s === 0) s = b - a; if (s < h || a + s > b) return; yield { t, a, h, d: u8.subarray(a + h, a + s), raw: u8.subarray(a, a + s) }; a += s; } }
const find = (u8, path) => { for (const n of path.split('/')) { let f = null; for (const x of boxes(u8)) if (x.t === n) { f = x.d; break; } if (!f) return null; u8 = f; } return u8; };
const hex = (n, l = 2) => n.toString(16).padStart(l, '0');
export class MediaError extends Error { constructor(c, detail) { super(c); this.code = c; this.detail = detail; } }

function codecOf(type, e) {
  if (type === 'dvh1') type = 'hvc1'; if (type === 'dvhe') type = 'hev1'; if (type === 'dva1') type = 'avc1'; // Dolby Vision iPhone: lapisan asas ialah HEVC biasa
  const kids = e.subarray(78); const g = n => { for (const x of boxes(kids)) if (x.t === n) return x.d; };
  if (type === 'avc1' || type === 'avc3') { const c = g('avcC'); if (c) return { codec: `avc1.${hex(c[1])}${hex(c[2])}${hex(c[3])}`, description: c.slice() }; }
  if (type === 'hvc1' || type === 'hev1') { const c = g('hvcC'); if (c) { const d = R(c); let f = d.getUint32(2), r = 0; for (let i = 0; i < 32; i++) { r = (r << 1 | f & 1) >>> 0; f >>>= 1; } let k = []; for (let i = 6; i < 12; i++) k.push(c[i]); while (k.length && !k[k.length - 1]) k.pop(); return { codec: `${type}.${['', 'A', 'B', 'C'][c[1] >> 6]}${c[1] & 31}.${r.toString(16)}.${c[1] & 32 ? 'H' : 'L'}${c[12]}${k.map(x => '.' + x.toString(16)).join('')}`, description: c.slice() }; } }
  if (type === 'vp09') { const c = g('vpcC'); if (c) return { codec: `vp09.${String(c[4]).padStart(2, 0)}.${c[5]}.${String(c[6] >> 4).padStart(2, 0)}` }; }
  if (type === 'av01') { const c = g('av1C'); if (c) return { codec: `av01.${c[1] >> 5}.${String(c[1] & 31).padStart(2, 0)}${c[2] >> 7 ? 'H' : 'M'}.${c[2] >> 6 & 1 ? 10 : '08'}`, description: c.slice() }; }
  return null;
}
function parseTrack(trak, movTs) {
  const tk = find(trak, 'tkhd'), md = find(trak, 'mdia/mdhd'), hd = find(trak, 'mdia/hdlr'), st = find(trak, 'mdia/minf/stbl'); if (!tk || !md || !hd || !st) return null;
  const kind = td.decode(hd.subarray(8, 12)); if (kind !== 'vide' && kind !== 'soun') return null;
  const m = R(tk), o = tk[0] ? 52 : 40, a = m.getInt32(o), b = m.getInt32(o + 4), rot = Math.abs(a) >= Math.abs(b) ? (a < 0 ? 180 : 0) : (b > 0 ? 90 : 270);
  const mm = R(md), ts = mm.getUint32(md[0] ? 20 : 12), g = n => find(st, n), sd = g('stsd'); if (!sd) return null;
  const en = [...boxes(sd, 8)][0], stts = g('stts'), stsz = g('stsz'), stsc = g('stsc'), co = g('stco'), c64 = g('co64'), ct = g('ctts'), ss = g('stss');
  if (!en || !stts || !stsz || !stsc || !(co || c64)) return null;
  const Z = R(stsz), n = Z.getUint32(8), fix = Z.getUint32(4), size = new Uint32Array(n), off = new Float64Array(n), dts = new Float64Array(n), dur = new Uint32Array(n), pts = new Float64Array(n), key = new Uint8Array(n);
  for (let i = 0; i < n; i++) size[i] = fix || Z.getUint32(12 + 4 * i);
  { const d = R(stts); let i = 0, t = 0; for (let k = 0, c = d.getUint32(4); k < c; k++) { const q = d.getUint32(8 + 8 * k), l = d.getUint32(12 + 8 * k); for (let j = 0; j < q && i < n; j++, i++) { dts[i] = t; dur[i] = l; t += l; } } }
  pts.set(dts); if (ct) { const d = R(ct); let i = 0; for (let k = 0, c = d.getUint32(4); k < c; k++) { const q = d.getUint32(8 + 8 * k), l = d.getInt32(12 + 8 * k); for (let j = 0; j < q && i < n; j++, i++) pts[i] += l; } }
  if (ss) { const d = R(ss); for (let k = 0, c = d.getUint32(4); k < c; k++) key[d.getUint32(8 + 4 * k) - 1] = 1; } else key.fill(1);
  { const d = R(stsc), C = R(co || c64), nc = C.getUint32(4), ne = d.getUint32(4); let i = 0, e = 0; for (let c = 1; c <= nc && i < n; c++) { while (e + 1 < ne && d.getUint32(8 + 12 * (e + 1)) <= c) e++; let p = co ? C.getUint32(8 + 4 * (c - 1)) : Number(C.getBigUint64(8 + 8 * (c - 1))); for (let j = 0, q = d.getUint32(12 + 12 * e); j < q && i < n; j++, i++) { off[i] = p; p += size[i]; } } }
  let shift = 0; const el = find(trak, 'edts/elst'); if (el) { const d = R(el), v = el[0], c = d.getUint32(4); let p = 8, empty = 0; for (let k = 0; k < c; k++) { const l = v ? Number(d.getBigUint64(p)) : d.getUint32(p), mt = v ? Number(d.getBigInt64(p + 8)) : d.getInt32(p + 4); p += v ? 20 : 12; if (mt < 0) empty += l; else { shift = empty / movTs - mt / ts; break; } } }
  const tr = { pts, id: m.getUint32(tk[0] ? 20 : 12), sec: i => tr.pts[i] / ts + shift, kind, rot, ts, n, size, off, dur, key, type: en.t };
  if (kind === 'vide') { const e = R(en.d); tr.w = e.getUint16(24); tr.h = e.getUint16(26); Object.assign(tr, codecOf(en.t, en.d) || {}); }
  else {
    // Bina semula entri audio piawai dari esds (MOV Apple guna versi 1 + 'wave')
    const e = R(en.d), ver = e.getUint16(8); tr.ch = e.getUint16(16); tr.rate = e.getUint32(24) >>> 16;
    let kids = en.d.subarray(28 + (ver === 1 ? 16 : ver === 2 ? 36 : 0)), es = null;
    const look = u => { for (const x of boxes(u)) { if (x.t === 'esds') es = x.raw; else if (x.t === 'wave') look(x.d); } }; look(kids);
    if (en.t === 'mp4a' && es) tr.entry = box('mp4a', new Uint8Array(6), u16(1), new Uint8Array(8), u16(tr.ch > 2 && ver ? 2 : tr.ch, 16), u32(0), u32(tr.rate * 65536), es);
    else if (['Opus', 'ac-3', 'ec-3', 'alac', 'fLaC'].includes(en.t) && ver === 0) tr.entry = en.raw.slice();
  }
  return tr;
}
// Kadar frame sebenar daripada median jarak frame; purata tersasar untuk video fps berubah
function rate(v, end) { const n = Math.min(v.n, 600), p = Array.from({ length: n }, (_, i) => v.sec(i)).sort((a, b) => a - b), d = []; for (let i = 1; i < n; i++) if (p[i] - p[i - 1] > 1e-4) d.push(p[i] - p[i - 1]); d.sort((a, b) => a - b); return d.length ? Math.min(240, 1 / d[d.length >> 1]) : v.n / Math.max(end, .001); }
// Fragmented MP4 (biasa daripada muat turun media sosial dan rakaman skrin)
function fragments(moov, moofs, tr) {
  const def = {}, mx = find(moov, 'mvex'); if (mx) for (const x of boxes(mx)) if (x.t === 'trex') { const d = R(x.d); def[d.getUint32(4)] = [d.getUint32(12), d.getUint32(16), d.getUint32(20)]; }
  const acc = new Map(tr.map(t => [t.id, { t, off: [], size: [], dur: [], pts: [], key: [], next: t.n ? t.dur.reduce((a, b) => a + b, 0) : 0 }]));
  for (const [base, mf] of moofs) for (const tf of boxes(mf)) if (tf.t === 'traf') {
    const h = find(tf.d, 'tfhd'); if (!h) continue; const d = R(h), fl = d.getUint32(0) & 0xffffff, a = acc.get(d.getUint32(4)); if (!a) continue; let p = 8, b0 = base, [dd, ds, df] = def[a.t.id] || [0, 0, 0];
    if (fl & 1) { b0 = Number(d.getBigUint64(p)); p += 8; } if (fl & 2) p += 4; if (fl & 8) { dd = d.getUint32(p); p += 4; } if (fl & 16) { ds = d.getUint32(p); p += 4; } if (fl & 32) { df = d.getUint32(p); p += 4; }
    const tt = find(tf.d, 'tfdt'); let t = tt ? (tt[0] ? Number(R(tt).getBigUint64(4)) : R(tt).getUint32(4)) : a.next, at = b0;
    for (const x of boxes(tf.d)) if (x.t === 'trun') { const r = R(x.d), f = r.getUint32(0) & 0xffffff, n = r.getUint32(4); let q = 8, first = null; if (f & 1) { at = b0 + r.getInt32(q); q += 4; } if (f & 4) { first = r.getUint32(q); q += 4; }
      for (let i = 0; i < n; i++) { let u = dd, z = ds, g = i === 0 && first !== null ? first : df, c = 0; if (f & 256) { u = r.getUint32(q); q += 4; } if (f & 512) { z = r.getUint32(q); q += 4; } if (f & 1024) { g = r.getUint32(q); q += 4; } if (f & 2048) { c = r.getInt32(q); q += 4; } a.off.push(at); a.size.push(z); a.dur.push(u); a.pts.push(t + c); a.key.push(g & 0x10000 ? 0 : 1); at += z; t += u; } }
    a.next = t;
  }
  for (const a of acc.values()) if (a.off.length) { const t = a.t; for (const k of ['off', 'size', 'dur', 'pts', 'key']) t[k] = [...t[k], ...a[k]]; t.n = t.off.length; }
}
export async function demux(blob) {
  let p = 0, moov = null, ok = false; const moofs = [];
  while (p + 8 <= blob.size) {
    const h = new Uint8Array(await blob.slice(p, p + 16).arrayBuffer()), d = R(h); let s = d.getUint32(0), k = 8; const t = td.decode(h.subarray(4, 8));
    if (!/^[\w ©-]{4}$/.test(t)) break; if (s === 1 && h.length >= 16) { s = Number(d.getBigUint64(8)); k = 16; } else if (s === 0) s = blob.size - p; if (s < 8) break;
    if (t === 'ftyp' || t === 'moov' || t === 'mdat' || t === 'wide') ok = true;
    if (t === 'moof') moofs.push([p, new Uint8Array(await blob.slice(p + k, p + s).arrayBuffer())]);
    if (t === 'moov' && !moov) moov = new Uint8Array(await blob.slice(p + k, p + s).arrayBuffer()); p += s;
  }
  if (!ok) throw new MediaError('VIDEO_FORMAT'); if (!moov) throw new MediaError('VIDEO_ROSAK');
  const mv = find(moov, 'mvhd'), ts = R(mv).getUint32(mv[0] ? 20 : 12), tr = []; for (const x of boxes(moov)) if (x.t === 'trak') { const t = parseTrack(x.d, ts); if (t) tr.push(t); }
  if (moofs.length) fragments(moov, moofs, tr); for (let i = tr.length; i--;) if (!tr[i].n) tr.splice(i, 1);
  const video = tr.find(t => t.kind === 'vide'), audio = tr.find(t => t.kind === 'soun' && t.entry) || tr.find(t => t.kind === 'soun') || null; if (!video) throw new MediaError('VIDEO_FORMAT'); if (!video.codec) throw new MediaError('VIDEO_CODEC', video.type);
  for (const t of [video, audio]) if (t) for (let i = 0; i < t.n; i++) if (t.off[i] + t.size[i] > blob.size) throw new MediaError('VIDEO_ROSAK'); // muat turun terpotong
  let end = 0; for (let i = 0; i < video.n; i++) end = Math.max(end, video.sec(i) + video.dur[i] / video.ts);
  const [w, h] = video.rot % 180 ? [video.h, video.w] : [video.w, video.h];
  return { blob, video, audio, duration: end, width: w, height: h, fps: rate(video, end) };
}
export const readSample = async (blob, t, i) => new Uint8Array(await blob.slice(t.off[i], t.off[i] + t.size[i]).arrayBuffer());

// ---------- muxer ----------
const cat = a => { a = a.flat(9); let n = 0; for (const x of a) n += x.length; const o = new Uint8Array(n); n = 0; for (const x of a) { o.set(x, n); n += x.length; } return o; };
const u16 = (...v) => { const o = new Uint8Array(v.length * 2); v.forEach((x, i) => { o[2 * i] = x >> 8; o[2 * i + 1] = x; }); return o; };
const u32 = (...v) => { const o = new Uint8Array(v.length * 4), d = R(o); v.forEach((x, i) => d.setUint32(4 * i, x >>> 0)); return o; };
const str = s => Uint8Array.from(s, c => c.charCodeAt(0));
const box = (t, ...a) => { const c = cat(a); return cat([u32(c.length + 8), str(t), c]); }, full = (t, v, f, ...a) => box(t, u32(v << 24 | f), ...a);
const MAT = u32(65536, 0, 0, 0, 65536, 0, 0, 0, 0x40000000), rle = a => { const o = []; for (const v of a) { const l = o[o.length - 1]; if (l && l[1] === v) l[0]++; else o.push([1, v]); } return o; };
function trak(id, t, movieDur, chunkOff) {
  const total = t.dur.reduce((a, b) => a + b, 0), isV = t.kind === 'vide', st = rle(t.dur);
  return box('trak', full('tkhd', 0, 3, u32(0, 0, id, 0, movieDur, 0, 0), u16(0, isV ? 0 : 1, isV ? 0 : 256, 0), MAT, u32((t.w || 0) * 65536, (t.h || 0) * 65536)),
    box('edts', full('elst', 0, 0, u32(1, movieDur, t.mediaTime || 0), u16(1, 0))),
    box('mdia', full('mdhd', 0, 0, u32(0, 0, t.ts, total), u16(0x55c4, 0)), full('hdlr', 0, 0, u32(0), str(isV ? 'vide' : 'soun'), u32(0, 0, 0), str('ARNIA\0')),
      box('minf', isV ? full('vmhd', 0, 1, u16(0, 0, 0, 0)) : full('smhd', 0, 0, u16(0, 0)), box('dinf', full('dref', 0, 0, u32(1), full('url ', 0, 1))),
        box('stbl', full('stsd', 0, 0, u32(1), t.entry), full('stts', 0, 0, u32(st.length, ...st.flat())),
          t.ctts?.some(x => x) ? (c => full('ctts', 0, 0, u32(c.length, ...c.flat())))(rle(t.ctts)) : [], isV ? (k => full('stss', 0, 0, u32(k.length, ...k)))(t.key.flatMap((k, i) => k ? [i + 1] : [])) : [],
          (c => full('stsc', 0, 0, u32(c.length, ...c.flat())))(t.chunks.flatMap((c, i, a) => i && a[i - 1].n === c.n ? [] : [[i + 1, c.n, 1]])), full('stsz', 0, 0, u32(0, t.sizes.length, ...t.sizes)), full('co64', 0, 0, u32(t.chunks.length, ...t.chunks.flatMap(c => [Math.floor((chunkOff + c.off) / 2 ** 32), (chunkOff + c.off) % 2 ** 32])))))));
}
/** v:{w,h,description,parts:[Blob],sizes,pts(us),key}, a: {track,blob,start,end}|null, duration saat -> Blob (faststart) */
export function mux(v, a, duration) {
  const TS = 90000, P = v.pts.map(x => Math.round(x * TS / 1e6)), D = [...P].sort((x, y) => x - y), base = D[0], shift = Math.max(0, ...P.map((p, i) => D[i] - p)), dur = D.map((d, i) => Math.max(1, i + 1 < D.length ? D[i + 1] - d : Math.max(1, Math.min(TS / 10, Math.round(duration * TS) - d))));
  const w = v.w, h = v.h, vt = { kind: 'vide', ts: TS, w, h, dur, sizes: v.sizes, key: v.key, ctts: P.map((p, i) => p - D[i] + shift), mediaTime: shift };
  vt.entry = box('avc1', new Uint8Array(6), u16(1), new Uint8Array(16), u16(w, h), u32(0x480000, 0x480000, 0), u16(1), new Uint8Array(32), u16(24, 0xffff), box('avcC', v.description), box('colr', str('nclx'), u16(1, 1, 1), new Uint8Array([0])));
  let at = null, ab = [];
  if (a) { const t = a.track; let i0 = 0; while (i0 < t.n && t.sec(i0) + t.dur[i0] / t.ts <= a.start) i0++; if (i0 > 0) i0--; let i1 = i0; while (i1 < t.n && t.sec(i1) < a.end) i1++;
    if (i1 > i0) { const sizes = [], du = []; for (let i = i0; i < i1; i++) { sizes.push(t.size[i]); du.push(t.dur[i]); } for (let i = i0; i < i1;) { let j = i, l = 0; while (j < i1 && t.off[j] === t.off[i] + l) l += t.size[j++]; ab.push(a.blob.slice(t.off[i], t.off[i] + l)); i = j; }
      at = { kind: 'soun', ts: t.ts, dur: du, sizes, entry: t.entry, mediaTime: Math.max(0, Math.round((a.start - t.sec(i0)) * t.ts)) }; } }
  const md = Math.round(duration * 1000), vs = v.sizes.reduce((x, y) => x + y, 0), as = at ? at.sizes.reduce((x, y) => x + y, 0) : 0, big = vs + as + 16 > 0xffffffff;
  if (big) throw new MediaError('FAIL_BESAR');
  // Selang-seli video dan audio setiap 0.5 saat supaya pemain boleh membaca fail secara berterusan
  const split = (t, blob) => { const c = []; let s = 0, i = 0, p = 0; while (i < t.sizes.length) { const k = Math.floor(s / t.ts * 2); let n = 0, b = 0; while (i < t.sizes.length && Math.floor(s / t.ts * 2) === k) { s += t.dur[i]; b += t.sizes[i++]; n++; } c.push({ k, n, b, data: blob.slice(p, p + b) }); p += b; } return t.chunks = c; };
  const all = [...split(vt, new Blob(v.parts)).map(c => [c, 0]), ...(at ? split(at, new Blob(ab)).map(c => [c, 1]) : [])].sort((x, y) => x[0].k - y[0].k || x[1] - y[1]).map(x => x[0]); { let p = 0; for (const c of all) { c.off = p; p += c.b; } }
  const ft = box('ftyp', str('isom'), u32(512), str('isomiso2avc1mp41')), mk = o => box('moov', full('mvhd', 0, 0, u32(0, 0, 1000, md, 65536), u16(256, 0), u32(0, 0), MAT, u32(0, 0, 0, 0, 0, 0, 3)), trak(1, vt, md, o), at ? trak(2, at, md, o) : []);
  const mo = mk(ft.length + mk(0).length + 8);
  return new Blob([ft, mo, u32(vs + as + 8), str('mdat'), ...all.map(c => c.data)], { type: 'video/mp4' });
}
