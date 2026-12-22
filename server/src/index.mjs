// Server ARNIA HD STATUS. Node >= 22.13, tiada pustaka luar.
import http from 'node:http'; import { createHash, createHmac, randomBytes, timingSafeEqual, randomUUID } from 'node:crypto';
import { DatabaseSync } from 'node:sqlite'; import { createReadStream, createWriteStream, mkdirSync, openAsBlob } from 'node:fs'; import { rm, stat, open, rename } from 'node:fs/promises';
import { pipeline } from 'node:stream/promises'; import { Readable, Transform } from 'node:stream'; import { join } from 'node:path'; import { demux } from './mp4.mjs'; import { provider } from './providers.mjs';
const E = process.env, N = (k, d) => Number(E[k] || d), DIR = E.DATA_DIR || './data', KEEP = N('RETENTION_MINUTES', 60) * 6e4, LIMIT = N('DAILY_LIMIT', 20), SEC = E.SIGNING_SECRET || '';
if (SEC.length < 32) { console.error('SIGNING_SECRET mesti sekurang-kurangnya 32 aksara.'); process.exit(1); }
mkdirSync(join(DIR, 'files'), { recursive: true }); const db = new DatabaseSync(join(DIR, 'arnia.db'));
db.exec(`PRAGMA journal_mode=WAL;CREATE TABLE IF NOT EXISTS devices(id TEXT PRIMARY KEY,hash TEXT UNIQUE,created INTEGER,premium_until INTEGER DEFAULT 0);
CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY,device TEXT,kind TEXT,status TEXT,error TEXT,mime TEXT,seconds REAL,fps REAL,pixels REAL,ref TEXT,created INTEGER);
CREATE TABLE IF NOT EXISTS usage(day TEXT,device TEXT,n INTEGER,usd REAL,PRIMARY KEY(day,device));`);
const q = Object.fromEntries(Object.entries({ dev: 'SELECT * FROM devices WHERE hash=?', addDev: 'INSERT INTO devices(id,hash,created) VALUES(?,?,?)', prem: 'UPDATE devices SET premium_until=? WHERE id=?', job: 'SELECT * FROM jobs WHERE id=?', add: 'INSERT INTO jobs VALUES(?,?,?,?,?,?,?,?,?,?,?)', st: 'UPDATE jobs SET status=?,error=? WHERE id=?', ref: 'UPDATE jobs SET ref=? WHERE id=?', del: 'DELETE FROM jobs WHERE id=?', old: 'SELECT id FROM jobs WHERE created<?', live: "SELECT * FROM jobs WHERE status='processing'", use: 'SELECT n FROM usage WHERE day=? AND device=?', usd: 'SELECT COALESCE(SUM(usd),0) s FROM usage WHERE day=?', bump: 'INSERT INTO usage VALUES(?,?,1,?) ON CONFLICT(day,device) DO UPDATE SET n=n+1,usd=usd+excluded.usd' }).map(([k, s]) => [k, db.prepare(s)]));
const day = () => new Date().toISOString().slice(0, 10), sha = s => createHash('sha256').update(s).digest('hex'), P = (id, x) => join(DIR, 'files', id + '.' + x), eq = (a, b) => { a = Buffer.from(a || ''); b = Buffer.from(b || ''); return a.length === b.length && timingSafeEqual(a, b); };
const sign = (id, exp) => createHmac('sha256', SEC).update(id + '.' + exp).digest('hex'), aiOn = () => !!provider()?.ready();
class H extends Error { constructor(s, c) { super(c); this.s = s; } } const cancelled = new Set(), hits = new Map();
const limit = (k, max, ms) => { const now = Date.now(), a = (hits.get(k) || []).filter(t => now - t < ms); if (a.length >= max) throw new H(429, 'TERLALU_KERAP'); a.push(now); hits.set(k, a); };
const purge = async id => { q.del.run(id); await Promise.all(['in', 'in.png', 'out', 'tmp'].map(x => rm(P(id, x), { force: true }))); };

async function sniff(path) { const f = await open(path); const b = Buffer.alloc(16); await f.read(b, 0, 16, 0); await f.close(); if (b[0] === 255 && b[1] === 216) return ['photo', 'image/jpeg']; if (b.readUInt32BE(0) === 0x89504e47) return ['photo', 'image/png']; if (b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP') return ['photo', 'image/webp']; if (b.toString('latin1', 4, 8) === 'ftyp') return ['video', 'video/mp4']; return [null]; }
async function run(id) { // jalankan atau sambung kerja AI; status sentiasa daripada penyedia sebenar
  const pr = provider(); try {
    let j = q.job.get(id), ref = j.ref && JSON.parse(j.ref); if (!ref) { const exp = Date.now() + 36e5; ref = await pr.start(j, `${E.PUBLIC_URL}/v1/media/${id}?exp=${exp}&sig=${sign(id, exp)}`, P(id, 'in')); q.ref.run(JSON.stringify(ref), id); }
    const end = Date.now() + 20 * 6e4; let errs = 0; for (;;) { await new Promise(r => setTimeout(r, N('POLL_MS', 2500))); if (cancelled.delete(id)) return pr.cancel(ref); if (Date.now() > end) throw new Error('tamat masa'); let r; try { r = await pr.poll(ref); errs = 0; } catch (e) { if (++errs > 4) throw e; continue; } if (r.failed) throw new Error('penyedia gagal'); if (!r.done) continue;
      if (r.stream) await pipeline(Readable.fromWeb(r.stream), createWriteStream(P(id, 'tmp'))); else await rename(r.path, P(id, 'tmp')); if (!q.job.get(id)) return purge(id); await rename(P(id, 'tmp'), P(id, 'out')); await rm(P(id, 'in'), { force: true }); return q.st.run('done', null, id); }
  } catch (e) { console.error('kerja', id, e.message); if (q.job.get(id)) q.st.run('failed', 'CLOUD', id); await rm(P(id, 'in'), { force: true }); }
}
async function handle(req, res, u) {
  const [, v, r, id, sub] = u.pathname.split('/'), m = req.method, json = (s, o) => { res.writeHead(s, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); }; if (v !== 'v1') throw new H(404, 'TIADA');
  if (r === 'status' && m === 'GET') return json(200, { ai: aiOn(), provider: aiOn() ? provider().name : null, kinds: aiOn() ? provider().kinds : [], retentionMinutes: KEEP / 6e4, dailyLimit: LIMIT });
  if (r === 'devices' && m === 'POST') { limit('d' + (req.headers['x-forwarded-for']?.split(',').at(-1).trim() || req.socket.remoteAddress), 20, 36e5); const t = randomBytes(32).toString('base64url'), d = randomUUID(); q.addDev.run(d, sha(t), Date.now()); return json(201, { id: d, token: t }); }
  if (r === 'media' && m === 'GET') { const exp = u.searchParams.get('exp'); if (!eq(u.searchParams.get('sig'), sign(id, exp)) || +exp < Date.now()) throw new H(403, 'TIDAK_SAH'); const j = q.job.get(id); if (!j) throw new H(404, 'TIADA'); return file(res, P(id, 'in'), j.mime); }
  if (r === 'billing' && id === 'webhook' && m === 'POST') { if (!E.BILLING_WEBHOOK_SECRET || !eq(req.headers.authorization, 'Bearer ' + E.BILLING_WEBHOOK_SECRET)) throw new H(401, 'TIDAK_SAH'); let b = ''; for await (const c of req) if ((b += c).length > 1e5) throw new H(413, 'TERLALU_BESAR'); const e = JSON.parse(b).event || {}; if (['INITIAL_PURCHASE', 'RENEWAL', 'UNCANCELLATION', 'PRODUCT_CHANGE', 'EXPIRATION'].includes(e.type)) q.prem.run(e.expiration_at_ms || 0, String(e.app_user_id)); return json(200, {}); }
  const d = q.dev.get(sha((req.headers.authorization || '').replace(/^Bearer /, ''))); if (!d) throw new H(401, 'TIDAK_SAH');
  if (r === 'jobs' && !id && m === 'POST') {
    const kind = u.searchParams.get('kind'); if (!aiOn() || !provider().kinds.includes(kind)) throw new H(503, 'CLOUD'); if (req.headers['x-arnia-consent'] !== 'yes') throw new H(403, 'PERLU_PERSETUJUAN'); if (E.REQUIRE_PREMIUM === 'true' && d.premium_until < Date.now()) throw new H(402, 'PERLU_PREMIUM');
    limit('j' + d.id, 30, 36e5); if ((q.use.get(day(), d.id)?.n || 0) >= LIMIT) throw new H(429, 'HAD_HARIAN'); const max = N(kind === 'photo' ? 'MAX_IMAGE_MB' : 'MAX_VIDEO_MB', kind === 'photo' ? 25 : 200) * 1e6; if (+req.headers['content-length'] > max) throw new H(413, 'TERLALU_BESAR');
    const jid = randomUUID(); let n = 0; try {
      await pipeline(req, new Transform({ transform(c, _, cb) { (n += c.length) > max ? cb(new H(413, 'TERLALU_BESAR')) : cb(null, c); } }), createWriteStream(P(jid, 'in')));
      const [k, mime] = await sniff(P(jid, 'in')); if (k !== kind) throw new H(415, 'FORMAT'); const j = { kind, seconds: 0, fps: 0, pixels: n * 4 }; if (kind === 'video') { let i; try { i = await demux(await openAsBlob(P(jid, 'in'))); } catch { throw new H(415, 'FORMAT'); } j.seconds = i.duration; j.fps = i.fps; if (i.duration > N('MAX_VIDEO_SECONDS', 90) + 1) throw new H(413, 'CLOUD_TERLALU_PANJANG'); }
      const usd = provider().cost(j); if (q.usd.get(day()).s + usd > N('MAX_DAILY_USD', 5)) throw new H(503, 'CLOUD'); q.bump.run(day(), d.id, usd); q.add.run(jid, d.id, kind, 'processing', null, mime, j.seconds, j.fps, j.pixels, null, Date.now());
    } catch (e) { await rm(P(jid, 'in'), { force: true }); throw e; } run(jid); return json(202, { id: jid });
  }
  if (r === 'jobs' && id) { const j = q.job.get(id); if (!j || j.device !== d.id) throw new H(404, 'TIADA'); if (m === 'GET' && !sub) return json(200, { status: j.status, error: j.error }); if (m === 'GET' && sub === 'result') { if (j.status !== 'done') throw new H(409, 'BELUM_SIAP'); return file(res, P(id, 'out'), j.kind === 'photo' ? (await sniff(P(id, 'out')))[1] || 'application/octet-stream' : 'video/mp4'); } if (m === 'DELETE') { if (j.status === 'processing') cancelled.add(id); await purge(id); res.writeHead(204); return res.end(); } }
  throw new H(404, 'TIADA');
}
async function file(res, p, mime) { let s; try { s = await stat(p); } catch { throw new H(404, 'TIADA'); } res.writeHead(200, { 'content-type': mime, 'content-length': s.size, 'cache-control': 'no-store' }); await pipeline(createReadStream(p), res).catch(() => { }); }
const allow = (E.ALLOWED_ORIGINS || 'https://localhost,capacitor://localhost').split(',');
export const server = http.createServer(async (req, res) => {
  const o = req.headers.origin; res.setHeader('x-content-type-options', 'nosniff'); if (allow.includes(o)) { res.setHeader('access-control-allow-origin', o); res.setHeader('vary', 'origin'); res.setHeader('access-control-allow-headers', 'authorization,content-type,x-arnia-consent'); res.setHeader('access-control-allow-methods', 'GET,POST,DELETE'); } if (req.method === 'OPTIONS') { res.writeHead(204); return res.end(); }
  try { await handle(req, res, new URL(req.url, 'http://x')); } catch (e) { if (!(e instanceof H)) console.error(e.message); if (!res.headersSent) { res.writeHead(e.s || 500, { 'content-type': 'application/json', connection: 'close' }); res.end(JSON.stringify({ error: e instanceof H ? e.message : 'RALAT' })); } else res.destroy(); }
});
const sweep = () => { for (const { id } of q.old.all(Date.now() - KEEP)) purge(id); for (const [k, a] of hits) if (Date.now() - a.at(-1) > 36e5) hits.delete(k); }; setInterval(sweep, Math.min(6e4, KEEP)).unref(); sweep(); for (const j of q.live.all()) aiOn() ? run(j.id) : q.st.run('failed', 'CLOUD', j.id);
server.listen(N('PORT', 8080), E.HOST || undefined, () => console.log('ARNIA server di port', server.address().port, aiOn() ? 'AI: ' + provider().name : 'AI: mati'));
