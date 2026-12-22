import { call } from './engine.js';
let q = Promise.resolve();
onmessage = e => { const { n, op, args } = e.data; const run = async () => { try { const r = await call(op, args, (p, label, eta, x) => postMessage({ n, prog: [p, label, eta, x] })); postMessage({ n, r }, r?.bitmap ? [r.bitmap] : []); } catch (x) { postMessage({ n, err: x?.code && typeof x.code === 'string' ? x.code : x?.name === 'QuotaExceededError' ? 'STORAN' : String(x?.message || x), detail: x?.detail }); } };
  if (op === 'cancel' || op === 'uncancel') run(); else q = q.then(run); };
// iOS 16 tiada WebGL dalam worker: minta thread utama mengambil alih
let ada = false; try { ada = !!new OffscreenCanvas(1, 1).getContext('webgl2'); } catch { }
postMessage(ada ? { ready: 1 } : { tiada: 1 });
