// Pipeline enhancement WebGL2. Semua tekstur: baris 0 = atas imej.
import { F, FDATA } from './filters.js';
const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const HEAD = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;
uniform sampler2D T;out vec4 o;
const vec3 LW=vec3(.299,.587,.114);
float L(vec3 c){return dot(c,LW);}
ivec2 cl(ivec2 p,ivec2 s){return clamp(p,ivec2(0),s-1);}
`;
const FS = {
  // putar mengikut metadata video + potong
  rot: `uniform int R;uniform ivec2 off;void main(){ivec2 s=textureSize(T,0);ivec2 p=ivec2(gl_FragCoord.xy)+off;ivec2 q=p;
 if(R==90)q=ivec2(p.y,s.y-1-p.x);else if(R==180)q=s-1-p;else if(R==270)q=ivec2(s.x-1-p.y,p.x);o=vec4(texelFetch(T,cl(q,s),0).rgb,1);}`,
  // Lanczos-2 satu paksi, melebar bila mengecil (anti-alias)
  rs: `uniform int ax;uniform float scale;void main(){ivec2 s=textureSize(T,0);ivec2 p=ivec2(gl_FragCoord.xy);float d=ax==0?gl_FragCoord.x:gl_FragCoord.y;
 float c=d*scale-.5,k=max(scale,1.),r=2.*k;int a=int(ceil(c-r)),n=int(floor(c+r))-a;vec3 v=vec3(0);float w=0.;
 for(int i=0;i<=n&&i<96;i++){float x=(float(a+i)-c)/k*3.14159265;float t=abs(x)<1e-4?1.:sin(x)/x*sin(x*.5)/(x*.5);ivec2 q=ax==0?ivec2(a+i,p.y):ivec2(p.x,a+i);v+=texelFetch(T,cl(q,s),0).rgb*t;w+=t;}
 o=vec4(clamp(v/w,0.,1.),1);}`,
  // panduan denoise: alpha = luma licin 3x3
  guide: `void main(){ivec2 s=textureSize(T,0),p=ivec2(gl_FragCoord.xy);float g=0.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++)g+=L(texelFetch(T,cl(p+ivec2(x,y),s),0).rgb)*float((2-abs(x))*(2-abs(y)));
 o=vec4(texelFetch(T,p,0).rgb,g/16.);}`,
  // bilateral berpandu; kroma dilicinkan lebih kuat daripada luma
  dn: `uniform float amt;void main(){ivec2 s=textureSize(T,0),p=ivec2(gl_FragCoord.xy);vec4 c=texelFetch(T,p,0);float sr=.012+.075*amt;float kl=.5/(sr*sr),kc=kl*.3;float yl=0.,wl=0.,wc=0.;vec3 cc=vec3(0);
 for(int y=-3;y<=3;y++)for(int x=-3;x<=3;x++){vec4 t=texelFetch(T,cl(p+ivec2(x,y),s),0);float r=t.a-c.a;r*=r;float g=float(x*x+y*y);float a=exp(-g*.16-r*kl),b=exp(-g*.07-r*kc);yl+=L(t.rgb)*a;wl+=a;cc+=t.rgb*b;wc+=b;}
 cc/=wc;float Y=L(c.rgb),y2=yl/wl;vec3 ch=mix(c.rgb-Y,cc-L(cc),min(1.,amt*2.));o=vec4(clamp(ch+mix(Y,y2,min(1.,amt*1.6+.15)),0.,1.),1);}`,
  grad: `void main(){ivec2 s=textureSize(T,0),p=ivec2(gl_FragCoord.xy);
#define Y(a,b) L(texelFetch(T,cl(p+ivec2(a,b),s),0).rgb)
 float gx=(Y(1,0)-Y(-1,0))*.5,gy=(Y(0,1)-Y(0,-1))*.5;o=vec4(gx*gx,gx*gy,gy*gy,Y(0,0));}`,
  gb: `uniform ivec2 dir;void main(){ivec2 s=textureSize(T,0),p=ivec2(gl_FragCoord.xy);vec4 c=texelFetch(T,p,0);vec3 v=c.xyz*6.;
 for(int i=1;i<=2;i++){float w=i==1?4.:1.;v+=w*(texelFetch(T,cl(p+dir*i,s),0).xyz+texelFetch(T,cl(p-dir*i,s),0).xyz);}o=vec4(v/16.,c.w);}`,
  // super-resolusi 2x dengan penapis terlatih, dipilih ikut arah/kekuatan/koheren tepi
  up: `uniform sampler2D G,K;uniform vec2 ST,CT;void main(){ivec2 s=textureSize(T,0),p=ivec2(gl_FragCoord.xy),q=p>>1,ph=p&1;vec3 t=texelFetch(G,q,0).xyz;
 float d=t.x-t.z,r=sqrt(max(d*d+4.*t.y*t.y,0.)),a=sqrt(max((t.x+t.z+r)*.5,0.)),b=sqrt(max((t.x+t.z-r)*.5,0.)),co=(a-b)/(a+b+1e-4);
 float th=(abs(t.y)<1e-12&&abs(d)<1e-12)?0.:.5*atan(2.*t.y,d);int an=int(floor((th/3.14159265+.5)*${F.NA}.))%${F.NA};
 int bk=an*${F.NS * F.NC}+(int(a>ST.x)+int(a>ST.y))*${F.NC}+int(co>CT.x)+int(co>CT.y);int row=bk*4+ph.y*2+ph.x;ivec2 st=q-3+ph;
 float v[36];float lo=1.,hi=0.,m=0.;for(int i=0;i<36;i++){int y=i/6,x=i-y*6;float z=texelFetch(G,cl(st+ivec2(x,y),s),0).w;v[i]=z;if(x>0&&x<5&&y>0&&y<5){lo=min(lo,z);hi=max(hi,z);}if((x==2||x==3)&&(y==2||y==3))m+=z*.25;}
 float w=0.;for(int i=0;i<9;i++){vec4 k=texelFetch(K,ivec2(i,row),0);int j=i*4;w+=dot(k,vec4(v[j],v[j+1],v[j+2],v[j+3])-m);}
 float e=(hi-lo)*.12;float Yn=clamp(w+m,lo-e,hi+e);vec3 c=textureLod(T,gl_FragCoord.xy/(2.*vec2(s)),0.).rgb;o=vec4(clamp(c+Yn-L(c),0.,1.),1);}`,
  // Ketajaman dua skala pada luma sahaja. Tiada perubahan kecerahan, kontras atau warna: hanya butiran halus ditambah.
  fin: `uniform sampler2D B;uniform float sharp,face;void main(){ivec2 s=textureSize(T,0),p=ivec2(gl_FragCoord.xy);vec3 c=texelFetch(T,p,0).rgb;float Y=L(c),g3=0.,g5=0.,w5=0.,lo=1.,hi=0.;
 for(int y=-2;y<=2;y++)for(int x=-2;x<=2;x++){float t=L(texelFetch(T,cl(p+ivec2(x,y),s),0).rgb);float k=exp(-float(x*x+y*y)*.28);g5+=t*k;w5+=k;if(abs(x)<2&&abs(y)<2){g3+=t*float((2-abs(x))*(2-abs(y)))/16.;lo=min(lo,t);hi=max(hi,t);}}
 g5/=w5;vec3 b=textureLod(B,gl_FragCoord.xy/vec2(s),0.).rgb;float by=L(b);float cr=(b.r-by)/max(by,.08),cb=(b.b-by)/max(by,.08);
 float sk=smoothstep(.06,.16,cr)*(1.-smoothstep(.5,.75,cr))*(1.-smoothstep(-.12,-.02,cb))*smoothstep(.1,.2,by);
 float d=(Y-g3)*1.25+(g3-g5)*.9;float t=.004+.010*sk*face;float dd=sign(d)*max(abs(d)-t,0.);float a=sharp*2.2*(1.+sk*face*.9);float e=.03+.05*sharp;
 float Yn=clamp(Y+dd*a,lo-e,hi+e);o=vec4(clamp(c+(Yn-Y),0.,1.),1);}`,
  // Kembalikan warna dan cahaya asal selepas AI: hanya frekuensi rendah dibetulkan
  col: `uniform sampler2D A,B;void main(){vec2 u=gl_FragCoord.xy/vec2(textureSize(T,0));o=vec4(clamp(texelFetch(T,ivec2(gl_FragCoord.xy),0).rgb+textureLod(B,u,0.).rgb-textureLod(A,u,0.).rgb,0.,1.),1);}`,
  mix: `uniform sampler2D B;uniform float a;void main(){ivec2 p=ivec2(gl_FragCoord.xy);o=vec4(mix(texelFetch(B,p,0).rgb,texelFetch(T,p,0).rgb,a),1);}`,
  // RGB -> I420 BT.709 julat terhad, dibungkus 4 bait setiap piksel. Kita tukar sendiri supaya cahaya sama pada semua telefon
  yuv: `uniform ivec2 sz;vec3 g(int x,int y){return texelFetch(T,ivec2(x,y),0).rgb;}float Yf(vec3 c){return dot(c,vec3(.2126,.7152,.0722));}
 void main(){ivec2 p=ivec2(gl_FragCoord.xy);vec4 v;for(int i=0;i<4;i++){int x=p.x*4+i;if(p.y<sz.y)v[i]=(16.+219.*Yf(g(x,p.y)))/255.;else{int l=p.y-sz.y,q=sz.y/4,h=sz.x/2;bool V=l>=q;l=l%q;int r=l*2+(x>=h?1:0),k=(x%h)*2;vec3 c=(g(k,r*2)+g(k+1,r*2)+g(k,r*2+1)+g(k+1,r*2+1))*.25;float y=Yf(c);v[i]=(128.+224.*(V?(c.r-y)/1.5748:(c.b-y)/1.8556))/255.;}}o=v;}`,
  cmp: `uniform sampler2D B,W;uniform vec4 rc,wr;uniform vec2 sz,cover;uniform int bg,wm,up;void main(){vec2 p=vec2(gl_FragCoord.x,up==1?gl_FragCoord.y:sz.y-gl_FragCoord.y);vec2 q=p-rc.xy;vec3 c;
 if(q.x>=0.&&q.y>=0.&&q.x<rc.z&&q.y<rc.w)c=texelFetch(T,ivec2(q),0).rgb;else if(bg==1)c=textureLod(B,(p/sz-.5)*cover+.5,0.).rgb*.42;else c=vec3(0);
 if(wm==1){vec2 u=(p-wr.xy)/wr.zw;if(all(greaterThanEqual(u,vec2(0)))&&all(lessThan(u,vec2(1)))){vec4 k=textureLod(W,u,0.);c=mix(c,k.rgb/max(k.a,.001),k.a);}}
 o=vec4(c,1);}`,
};

export function layout(sw, sh, out) {
  // Pulangkan saiz kanvas, kotak kandungan dan kawasan potongan sumber
  const ev = v => Math.max(4, Math.round(v / 4) * 4);
  if (out.mode === 'status') {
    const W = out.size === 720 ? 720 : 1080, H = W * 16 / 9;
    if (out.fit === 'crop') {
      const k = Math.max(W / sw, H / sh), cw = Math.min(sw, Math.round(W / k)), ch = Math.min(sh, Math.round(H / k));
      return { W, H, rect: [0, 0, W, H], crop: [Math.round((sw - cw) / 2), Math.round((sh - ch) / 2), cw, ch] };
    }
    const k = Math.min(W / sw, H / sh), w = ev(sw * k), h = ev(sh * k);
    return { W, H, rect: [(W - w) >> 1, (H - h) >> 1, w, h], crop: [0, 0, sw, sh] };
  }
  const k = Math.min(out.maxEdge / Math.max(sw, sh), 4), W = ev(sw * k), H = ev(sh * k);
  return { W, H, rect: [0, 0, W, H], crop: [0, 0, sw, sh] };
}

export class Enhancer {
  constructor() {
    const opt = { alpha: false, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' }; let gl = null;
    if (typeof OffscreenCanvas !== 'undefined') { this.canvas = new OffscreenCanvas(4, 4); gl = this.canvas.getContext('webgl2', opt); }
    if (!gl && typeof document !== 'undefined') { this.canvas = document.createElement('canvas'); gl = this.canvas.getContext('webgl2', opt); } // iOS 16
    this.gl = gl;
    if (!gl) throw new Error('GPU_TIADA');
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) throw new Error('GPU_TIADA');
    this.maxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE); this.pool = []; this.P = {};
    this.fbo = gl.createFramebuffer(); gl.bindVertexArray(gl.createVertexArray());
    const bin = atob(FDATA), i16 = new Int16Array(bin.length / 2);
    for (let i = 0; i < i16.length; i++) { const v = bin.charCodeAt(2 * i) | bin.charCodeAt(2 * i + 1) << 8; i16[i] = v > 32767 ? v - 65536 : v; }
    this.K = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.K);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 9, F.NA * F.NS * F.NC * 4, 0, gl.RGBA, gl.FLOAT, Float32Array.from(i16, v => v / F.q)); this._par(gl.NEAREST);
    this.src = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.src); this._par(gl.LINEAR);
  }
  _par(f) { const g = this.gl; for (const [a, b] of [[g.TEXTURE_MIN_FILTER, f], [g.TEXTURE_MAG_FILTER, f], [g.TEXTURE_WRAP_S, g.CLAMP_TO_EDGE], [g.TEXTURE_WRAP_T, g.CLAMP_TO_EDGE]]) g.texParameteri(g.TEXTURE_2D, a, b); }
  prog(n) {
    if (this.P[n]) return this.P[n]; const g = this.gl, p = g.createProgram();
    for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, HEAD + FS[n]]]) { const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h); if (!g.getShaderParameter(h, g.COMPILE_STATUS) && !g.isContextLost()) throw new Error('shader ' + n + ': ' + g.getShaderInfoLog(h)); g.attachShader(p, h); }
    g.linkProgram(p); const u = {}; for (let i = 0; i < g.getProgramParameter(p, g.ACTIVE_UNIFORMS); i++) { const a = g.getActiveUniform(p, i); u[a.name] = [g.getUniformLocation(p, a.name), a.type]; }
    return this.P[n] = { p, u };
  }
  tex(w, h, f16) {
    const i = this.pool.findIndex(t => t.w === w && t.h === h && t.f16 === !!f16); if (i >= 0) return this.pool.splice(i, 1)[0];
    const g = this.gl, t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t);
    g.texStorage2D(g.TEXTURE_2D, 1, f16 ? g.RGBA16F : g.RGBA8, w, h); this._par(f16 ? g.NEAREST : g.LINEAR); return { t, w, h, f16: !!f16 };
  }
  free(...a) { for (const t of a) if (t) this.pool.push(t); while (this.pool.length > 14) this.gl.deleteTexture(this.pool.shift().t); }
  trim() { const g = this.gl; for (const t of this.pool.splice(0)) g.deleteTexture(t.t); g.bindTexture(g.TEXTURE_2D, this.src); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, 1, 1, 0, g.RGBA, g.UNSIGNED_BYTE, null); if (this._c2) this._c2.width = this._c2.height = 1; }
  run(n, tx, un, w, h, f16, toCanvas) {
    const g = this.gl, { p, u } = this.prog(n), out = toCanvas ? null : this.tex(w, h, f16);
    if (out) { g.bindFramebuffer(g.FRAMEBUFFER, this.fbo); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, out.t, 0); } else g.bindFramebuffer(g.FRAMEBUFFER, null);
    g.viewport(0, 0, w, h); g.useProgram(p); let i = 0;
    for (const k in tx) { if (!u[k] || !tx[k]) continue; g.activeTexture(g.TEXTURE0 + i); g.bindTexture(g.TEXTURE_2D, tx[k].t || tx[k]); g.uniform1i(u[k][0], i++); }
    for (const k in un) { if (!u[k]) continue; const [l, t] = u[k], v = un[k];
      if (t === g.FLOAT) g.uniform1f(l, v); else if (t === g.INT) g.uniform1i(l, v); else if (t === g.INT_VEC2) g.uniform2iv(l, v); else if (t === g.FLOAT_VEC2) g.uniform2fv(l, v); else g.uniform4fv(l, v); }
    g.drawArrays(g.TRIANGLES, 0, 3); g.activeTexture(g.TEXTURE0); return out;
  }
  resize(t, w, h, own = true) {
    if (t.w === w && t.h === h) return t;
    const a = this.run('rs', { T: t }, { ax: 0, scale: t.w / w }, w, t.h), b = this.run('rs', { T: a }, { ax: 1, scale: t.h / h }, w, h);
    this.free(a); if (own) this.free(t); return b;
  }
  upload(img, rot, crop) {
    const g = this.gl; if (g.isContextLost()) throw new Error('GPU_HILANG');
    let w = img.displayWidth || img.width, h = img.displayHeight || img.height;
    g.bindTexture(g.TEXTURE_2D, this.src); g.pixelStorei(g.UNPACK_FLIP_Y_WEBGL, false);
    g.getError(); let ok = true;
    try { g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, img); ok = !g.getError(); } catch { ok = false; }
    if (!ok) { // sesetengah WebView tidak menerima VideoFrame terus
      const c = this._c2 ||= new OffscreenCanvas(w, h); if (c.width !== w || c.height !== h) { c.width = w; c.height = h; }
      c.getContext('2d').drawImage(img, 0, 0, w, h); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, c);
    }
    if (rot % 180) [w, h] = [h, w]; const c = crop || [0, 0, w, h];
    return this.run('rot', { T: this.src }, { R: rot, off: [c[0], c[1]] }, c[2], c[3]);
  }
  read(t) { const g = this.gl; g.bindFramebuffer(g.FRAMEBUFFER, this.fbo); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, t.t, 0); const a = new Uint8Array(t.w * t.h * 4); g.readPixels(0, 0, t.w, t.h, g.RGBA, g.UNSIGNED_BYTE, a); return a; }
  // Ukur hingar dan pendedahan sebenar untuk tetapan automatik
  analyze(img, rot = 0) {
    let w = img.displayWidth || img.width, h = img.displayHeight || img.height; if (rot % 180) [w, h] = [h, w];
    const n = Math.min(256, w, h) & ~31 || Math.min(w, h), c = this.upload(img, rot, [(w - n) >> 1, (h - n) >> 1, n, n]), d = this.read(c); this.free(c);
    const Y = new Float32Array(n * n); for (let i = 0; i < n * n; i++) Y[i] = (d[4 * i] * .299 + d[4 * i + 1] * .587 + d[4 * i + 2] * .114) / 255;
    const bs = [], B = 32; for (let by = 0; by + B <= n; by += B) for (let bx = 0; bx + B <= n; bx += B) { let s = 0; for (let y = by + 1; y < by + B - 1; y++) for (let x = bx + 1; x < bx + B - 1; x++) { const i = y * n + x; s += Math.abs(Y[i - n - 1] + Y[i - n + 1] + Y[i + n - 1] + Y[i + n + 1] - 2 * (Y[i - n] + Y[i + n] + Y[i - 1] + Y[i + 1]) + 4 * Y[i]); } bs.push(s * 1.2533 / (6 * (B - 2) ** 2)); }
    bs.sort((a, b) => a - b); const noise = bs.length ? bs[Math.floor(bs.length * .25)] : 0;
    // Petak mampatan 8x8 (JPEG/H.264): beza di sempadan petak berbanding di dalam petak
    let block = 0; for (const [st, ln] of [[1, n], [n, 1]]) { const ph = new Float64Array(8); for (let a = 0; a < n; a++) for (let b = 2; b < n - 1; b++) { const i = a * ln + b * st, e = Math.abs(Y[i] - Y[i - st]) - .5 * (Math.abs(Y[i - st] - Y[i - 2 * st]) + Math.abs(Y[i + st] - Y[i])); if (Math.abs(e) < .08) ph[b & 7] += e; } const s = [...ph].sort((x, y) => y - x); block += Math.max(0, s[0] - s[1]) / (n * n / 8) / 2; }
    const full = this.upload(img, rot), sm = this.resize(full, 64, 64), e = this.read(sm); this.free(sm);
    const l = []; for (let i = 0; i < 4096; i++) l.push((e[4 * i] * .299 + e[4 * i + 1] * .587 + e[4 * i + 2] * .114) / 255); l.sort((a, b) => a - b);
    const bp = Math.min(.05, l[40] * .6), wp = Math.max(.82, Math.min(1, l[4055] * 1.03)), med = Math.max(.02, (l[2048] - bp) / (wp - bp));
    const gam = med < .4 ? Math.max(.68, Math.log(.4) / Math.log(med)) : 1;
    return { noise, block, median: l[2048], bp, wp, gam, denoise: Math.round(Math.min(.75, Math.max(0, (noise - .003) / .035) + Math.max(0, (block - .0006) * 100)) * 100) };
  }
  setWatermark(bmp) { const g = this.gl; if (!bmp) return this.wm = null; const t = g.createTexture(); g.bindTexture(g.TEXTURE_2D, t); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); g.texImage2D(g.TEXTURE_2D, 0, g.RGBA, g.RGBA, g.UNSIGNED_BYTE, bmp); g.pixelStorei(g.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); this._par(g.LINEAR); this.wm = { t, w: bmp.width, h: bmp.height }; }
  // s=null: hanya bingkai semula tanpa enhancement (untuk "Sebelum")
  // AI: kecilkan ke saiz yang sesuai, jalankan rangkaian 4x, padankan ke saiz akhir. Pulangkan tekstur sedia untuk render()
  async aiPass(net, img, rot, out, step) {
    let w = img.width, h = img.height; if (rot % 180) [w, h] = [h, w]; const lay = layout(w, h, out), [, , rw, rh] = lay.rect, src = this.upload(img, rot, lay.crop);
    const k = Math.min(1, rw / 2 / src.w, Math.sqrt(6e5 / (src.w * src.h))), small = this.resize(src, Math.max(8, Math.round(src.w * k)), Math.max(8, Math.round(src.h * k)), false);
    let big = await net.run(this, small, step); const px = small.w * small.h; this.free(small); big = this.resize(big, rw, rh); const base = this.resize(src, rw, rh); const m = this.run('mix', { T: big, B: base }, { a: base === src || src.w >= rw ? .75 : .92 }, rw, rh); const lw = Math.max(8, rw >> 4), lh = Math.max(8, rh >> 4), lo = this.resize(m, lw, lh, false), lb = this.resize(base, lw, lh, false), fx = this.run('col', { T: m, A: lo, B: lb }, {}, rw, rh); this.free(big, base, m, lo, lb); return { tex: fx, px };
  }
  // Bingkai siap dikod: bait I420. Pulangkan null jika saiz tidak sesuai
  renderYUV(img, rot, out, s, lay) { const { W, H } = lay; if (W % 4 || H % 4) return null; const t = this.render(img, rot, out, s, lay, null, true), y = this.run('yuv', { T: t }, { sz: [W, H] }, W / 4, H * 1.5), d = this.read(y); this.free(t, y); return d; }
  render(img, rot, out, s, lay, pre, toTex) {
    let w = img.displayWidth || img.width, h = img.displayHeight || img.height; if (rot % 180) [w, h] = [h, w];
    lay ||= layout(w, h, out); const [, , rw, rh] = lay.rect; let t = pre || this.upload(img, rot, lay.crop);
    if (t.w >= rw) t = this.resize(t, rw, rh);
    if (s && !pre) {
      const dn = s.denoise / 100;
      if (dn > .01) { const g = this.run('guide', { T: t }, {}, t.w, t.h), d = this.run('dn', { T: g }, { amt: dn }, t.w, t.h); this.free(t, g); t = d; }
      for (let i = 0; i < 3 && rw / t.w > 1.2; i++) {
        const a = this.run('grad', { T: t }, {}, t.w, t.h, 1), b = this.run('gb', { T: a }, { dir: [1, 0] }, t.w, t.h, 1), c = this.run('gb', { T: b }, { dir: [0, 1] }, t.w, t.h, 1);
        const u = this.run('up', { T: t, G: c, K: this.K }, { ST: F.S_T, CT: F.C_T }, t.w * 2, t.h * 2); this.free(t, a, b, c); t = u;
      }
    }
    t = this.resize(t, rw, rh);
    let b = this.resize(t, Math.max(8, rw >> 5), Math.max(8, rh >> 5), false);
    if (s) { const f = this.run('fin', { T: t, B: b }, { sharp: s.sharp / 100, face: s.face / 100 }, rw, rh); this.free(t); t = f; }
    const { W, H } = lay; if (!toTex && (this.canvas.width !== W || this.canvas.height !== H)) { this.canvas.width = W; this.canvas.height = H; }
    const ar = (W / H) / (rw / rh), wm = s && out.watermark && this.wm, ww = W * .3, wh = wm ? ww * wm.h / wm.w : 1, m = W * .035;
    const res = this.run('cmp', { T: t, B: b, W: wm || b }, { rc: lay.rect, sz: [W, H], cover: ar > 1 ? [1, 1 / ar] : [ar, 1], bg: out.fit === 'black' ? 0 : 1, wm: wm ? 1 : 0, wr: [lay.rect[0] + rw - ww - m, lay.rect[1] + rh - wh - m, ww, wh], up: toTex ? 1 : 0 }, W, H, 0, !toTex);
    this.free(t, b); return toTex ? res : lay;
  }
  toBlob(type, quality) { return this.canvas.convertToBlob ? this.canvas.convertToBlob({ type, quality }) : new Promise(r => this.canvas.toBlob(r, type, quality)); }
  finish() { this.gl.finish(); if (this.gl.isContextLost()) throw new Error('GPU_HILANG'); }
}
