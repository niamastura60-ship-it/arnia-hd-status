// IndexedDB: kerja, fail (asal/hasil/thumb) dan checkpoint video. Boleh dipakai dari worker.
let dbp;
const open = () => dbp ||= new Promise((ok, no) => { const r = indexedDB.open('arnia-hd', 1); r.onupgradeneeded = () => { const d = r.result; d.createObjectStore('jobs', { keyPath: 'id' }); d.createObjectStore('files'); d.createObjectStore('parts', { keyPath: ['job', 'seq'] }); }; r.onsuccess = () => { r.result.onclose = () => dbp = null; ok(r.result); }; r.onerror = () => no(r.error); r.onblocked = () => no(new Error('STORAN')); setTimeout(() => no(new Error('STORAN')), 4000); });
const tx = (s, m, f) => tx1(s, m, f).catch(e => { if (!['InvalidStateError', 'UnknownError', 'TransactionInactiveError'].includes(e?.name)) throw e; dbp = null; return tx1(s, m, f); }); // iOS kadang-kadang memutuskan IndexedDB
const tx1 = async (s, m, f) => { const d = await open(); return new Promise((ok, no) => { const t = d.transaction(s, m); const q = f(...[].concat(s).map(n => t.objectStore(n))); t.oncomplete = () => ok(q?.result); t.onerror = t.onabort = () => no(t.error || new Error('STORAN')); }); };
// Safari mod peribadi menolak Blob dalam IndexedDB, tetapi menerima ArrayBuffer
const pack = async b => ({ ab: await b.arrayBuffer(), type: b.type }), unpack = v => v?.ab ? new Blob([v.ab], { type: v.type }) : v;
const range = id => IDBKeyRange.bound([id, 0], [id, Infinity]);
const disk = {
  putJob: j => tx('jobs', 'readwrite', s => s.put(j)), getJob: id => tx('jobs', 'readonly', s => s.get(id)), jobs: async () => (await tx('jobs', 'readonly', s => s.getAll())).sort((a, b) => b.created - a.created),
  putFile: (k, b) => tx('files', 'readwrite', s => s.put(b, k)).catch(async e => { if (e?.name === 'QuotaExceededError') throw e; const v = await pack(b); return tx('files', 'readwrite', s => s.put(v, k)); }), getFile: async k => unpack(await tx('files', 'readonly', s => s.get(k))), delFile: k => tx('files', 'readwrite', s => s.delete(k)),
  putPart: p => tx('parts', 'readwrite', s => s.put(p)).catch(async e => { if (e?.name === 'QuotaExceededError') throw e; const v = { ...p, blob: await pack(p.blob) }; return tx('parts', 'readwrite', s => s.put(v)); }), parts: async id => (await tx('parts', 'readonly', s => s.getAll(range(id)))).map(p => ({ ...p, blob: unpack(p.blob) })), delParts: id => tx('parts', 'readwrite', s => s.delete(range(id))),
  delJob: id => tx(['jobs', 'files', 'parts'], 'readwrite', (j, f, p) => { j.delete(id); for (const k of ['orig', 'out', 'thumb', 'cloud']) f.delete(id + ':' + k); p.delete(range(id)); }),
  clear: () => tx(['jobs', 'files', 'parts'], 'readwrite', (j, f, p) => { j.clear(); f.clear(); p.clear(); }),
};

// Sesetengah paparan (mod peribadi, pelayar dalam aplikasi) menyekat IndexedDB: guna memori supaya aplikasi tetap boleh dibuka
const M = { jobs: new Map(), files: new Map(), parts: new Map() };
const mem = {
  putJob: async j => { M.jobs.set(j.id, j); }, getJob: async id => M.jobs.get(id), jobs: async () => [...M.jobs.values()].sort((a, b) => b.created - a.created),
  putFile: async (k, b) => { M.files.set(k, b); }, getFile: async k => M.files.get(k), delFile: async k => { M.files.delete(k); },
  putPart: async p => { M.parts.set(p.job, [...(M.parts.get(p.job) || []), p]); }, parts: async id => M.parts.get(id) || [], delParts: async id => { M.parts.delete(id); },
  delJob: async id => { M.jobs.delete(id); M.parts.delete(id); for (const k of ['orig', 'out', 'thumb', 'cloud']) M.files.delete(id + ':' + k); }, clear: async () => { for (const k in M) M[k].clear(); },
};
let pick; const which = () => pick ||= Promise.resolve().then(open).then(() => disk, () => mem);
export const persistent = async () => (await which()) === disk;
export const db = Object.fromEntries(Object.keys(disk).map(k => [k, async (...a) => (await which())[k](...a)]));
