// Simpan & kongsi. iOS/Android guna plugin ArniaMedia; web guna apa yang benar-benar disokong pelayar.
export const isNative = () => !!window.Capacitor?.isNativePlatform?.();
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent) || (/Mac/.test(navigator.platform) && navigator.maxTouchPoints > 1);
const P = n => window.Capacitor?.Plugins?.[n]; let dl = null; if (window.claude?.use) window.claude.use('downloads').then(d => dl = d).catch(() => { });
const b64 = b => new Promise((r, x) => { const f = new FileReader(); f.onload = () => r(f.result.split(',')[1]); f.onerror = () => x(f.error); f.readAsDataURL(b); });
async function toCache(blob, name) { // tulis berperingkat supaya video besar tidak memenuhi RAM
  const FS = P('Filesystem'), N = 3 * 262144, path = 'kongsi/' + name; await FS.writeFile({ path, directory: 'CACHE', data: await b64(blob.slice(0, N)), recursive: true });
  for (let o = N; o < blob.size; o += N) await FS.appendFile({ path, directory: 'CACHE', data: await b64(blob.slice(o, o + N)) }); return (await FS.getUri({ path, directory: 'CACHE' })).uri;
}
const clean = name => P('Filesystem').deleteFile({ path: 'kongsi/' + name, directory: 'CACHE' }).catch(() => { });
export async function saveMedia(blob, name) {
  if (isNative()) { const uri = await toCache(blob, name); try { await P('ArniaMedia').saveToGallery({ uri, mime: blob.type, name }); } finally { await clean(name); } return 'galeri'; }
  if (window.claude?.use) { dl ||= await window.claude.use('downloads'); if (!dl) throw Object.assign(new Error(), { code: 'TIADA_SIMPAN' }); await dl.save({ filename: name, data: blob }); return 'muat turun'; }
  // iPhone: helaian kongsi ialah satu-satunya jalan web ke aplikasi Foto ("Simpan Imej" / "Simpan Video")
  if (isIOS()) { const f = blob instanceof File ? blob : new File([blob], name, { type: blob.type }); if (navigator.canShare?.({ files: [f] })) { try { await navigator.share({ files: [f] }); return 'ios'; } catch (e) { throw e.name === 'AbortError' ? Object.assign(new Error(), { code: 'DIBATAL' }) : e; } } throw Object.assign(new Error(), { code: 'TIADA_KONGSI' }); } // jangan guna <a download> di iPhone: ia boleh memuat semula aplikasi
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 6e4); return 'muat turun';
}
export async function shareMedia(blob, name, target) {
  if (isNative()) { const uri = await toCache(blob, name); return P('ArniaMedia').share({ uri, mime: blob.type, target }); }
  const f = blob instanceof File ? blob : new File([blob], name, { type: blob.type }); if (!navigator.canShare?.({ files: [f] })) throw Object.assign(new Error(), { code: 'TIADA_KONGSI' });
  try { await navigator.share({ files: [f] }); } catch (e) { throw e.name === 'AbortError' ? Object.assign(new Error(), { code: 'DIBATAL' }) : e; }
  return 'ios';
}
let lock; export const wake = async on => { try { if (on) lock ||= await navigator.wakeLock.request('screen'), lock.onrelease = () => lock = null; else { await lock?.release(); lock = null; } } catch { lock = null; } };
