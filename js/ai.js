// Real-ESRGAN (realesr-general-x4v3, BSD-3-Clause) berjalan terus pada GPU telefon melalui WebGL2. Tiada media dihantar keluar.
// Rangkaian: konv 3x3 (3->64), 32 x konv 3x3 (64->64), konv 3x3 (64->48), pixel shuffle 4x + imej asal.
// 64 saluran disimpan sebagai atlas 4x4 keping RGBA16F; pemberat dihantar melalui UBO, satu lukisan setiap keping.
const VS = `#version 300 es
void main(){vec2 p=vec2((gl_VertexID<<1)&2,gl_VertexID&2);gl_Position=vec4(p*2.-1.,0,1);}`;
const conv = (S, act) => `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;uniform sampler2D T;uniform ivec2 sz,off;layout(std140) uniform W{mat4 m[${9 * S}];vec4 b;vec4 a;};out vec4 o;
void main(){ivec2 q=ivec2(gl_FragCoord.xy)-off;vec4 v=b;int k=0;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ivec2 p=q+ivec2(x,y);if(p.x>=0&&p.y>=0&&p.x<sz.x&&p.y<sz.y){for(int i=0;i<${S};i++)v+=m[k+i]*${S === 1 ? 'vec4(texelFetch(T,p,0).rgb,0.)' : 'texelFetch(T,p+ivec2(i&3,i>>2)*sz,0)'};}k+=${S};}
o=${act ? 'max(v,0.)+a*min(v,0.)' : 'v'};}`;
const SHUF = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;uniform sampler2D T,I;uniform ivec2 sz,src,dst;out vec4 o;
void main(){ivec2 g=ivec2(gl_FragCoord.xy)-dst+src*4;ivec2 q=g>>2,r=g&3;vec3 v;int s=r.y*4+r.x;for(int c=0;c<3;c++){int i=c*16+s,k=i>>2;v[c]=texelFetch(T,q+ivec2(k&3,k>>2)*sz,0)[i&3];}o=vec4(clamp(v+texelFetch(I,q,0).rgb,0.,1.),1);}`;
const h2f = h => { const s = h >> 15 ? -1 : 1, e = h >> 10 & 31, m = h & 1023; return s * (e ? (1 + m / 1024) * 2 ** (e - 15) : m / 1024 * 2 ** -14); };
export class Net {
  constructor(gl, buf) {
    this.gl = gl; const u = new Uint16Array(buf), align = gl.getParameter(gl.UNIFORM_BUFFER_OFFSET_ALIGNMENT); let p = 0; const take = n => { const a = new Float32Array(n); for (let i = 0; i < n; i++) a[i] = h2f(u[p++]); return a; };
    if (gl.getParameter(gl.MAX_UNIFORM_BLOCK_SIZE) < 9248) throw new Error('AI_TIADA'); this.L = [];
    for (let l = 0; l < 34; l++) {
      const inC = l ? 64 : 3, outC = l < 33 ? 64 : 48, w = take(outC * inC * 9), b = take(outC), a = l < 33 ? take(64) : new Float32Array(48), S = l ? 16 : 1, n = 9 * S * 16 + 8, stride = Math.ceil(n * 4 / align) * align, d = new Float32Array(stride / 4 * outC / 4);
      for (let o = 0; o < outC; o++) { const B = (o >> 2) * stride / 4, r = o & 3; for (let i = 0; i < inC; i++) for (let k = 0; k < 9; k++) d[B + (k * S + (i >> 2)) * 16 + (i & 3) * 4 + r] = w[(o * inC + i) * 9 + k]; d[B + 9 * S * 16 + r] = b[o]; d[B + 9 * S * 16 + 4 + r] = a[o]; }
      const ub = gl.createBuffer(); gl.bindBuffer(gl.UNIFORM_BUFFER, ub); gl.bufferData(gl.UNIFORM_BUFFER, d, gl.STATIC_DRAW); this.L.push({ ub, stride, bytes: n * 4, slices: outC / 4 });
    }
    if (p !== u.length) throw new Error('AI_MODEL'); this.P = [conv(1, 1), conv(16, 1), conv(16, 0), SHUF].map(f => this._prog(f));
  }
  _prog(f) { const g = this.gl, p = g.createProgram(); for (const [t, s] of [[g.VERTEX_SHADER, VS], [g.FRAGMENT_SHADER, f]]) { const h = g.createShader(t); g.shaderSource(h, s); g.compileShader(h); if (!g.getShaderParameter(h, g.COMPILE_STATUS)) throw new Error('AI shader: ' + g.getShaderInfoLog(h)); g.attachShader(p, h); } g.linkProgram(p); const u = n => g.getUniformLocation(p, n), i = g.getUniformBlockIndex(p, 'W'); if (i !== g.INVALID_INDEX) g.uniformBlockBinding(p, i, 0); return { p, T: u('T'), I: u('I'), sz: u('sz'), off: u('off'), src: u('src'), dst: u('dst') }; }
  // en: Enhancer, t: tekstur RGBA8 {t,w,h} -> tekstur baharu 4x. step(p) dipanggil antara lapisan (boleh melontar untuk batal)
  async run(en, t, step, core = 224, pad = 16) {
    const g = this.gl, out = en.tex(t.w * 4, t.h * 4), nx = Math.ceil(t.w / core), ny = Math.ceil(t.h / core), N = nx * ny * 34; let done = 0; const A = [];
    const target = x => { g.bindFramebuffer(g.FRAMEBUFFER, en.fbo); g.framebufferTexture2D(g.FRAMEBUFFER, g.COLOR_ATTACHMENT0, g.TEXTURE_2D, x.t, 0); }, bind = (n, x) => { g.activeTexture(g.TEXTURE0 + n); g.bindTexture(g.TEXTURE_2D, x.t); };
    try {
      for (let ty = 0; ty < ny; ty++) for (let tx = 0; tx < nx; tx++) {
        const x0 = tx * core, y0 = ty * core, x1 = Math.min(t.w, x0 + core), y1 = Math.min(t.h, y0 + core), a0 = Math.max(0, x0 - pad), b0 = Math.max(0, y0 - pad), w = Math.min(t.w, x1 + pad) - a0, h = Math.min(t.h, y1 + pad) - b0;
        const I = en.run('rot', { T: t }, { R: 0, off: [a0, b0] }, w, h); A.push(I); let s = I; const X = en.tex(w * 4, h * 4, 1), Y = en.tex(w * 4, h * 4, 1); A.push(X, Y);
        for (let l = 0; l < 34; l++) {
          const L = this.L[l], P = this.P[l === 0 ? 0 : l < 33 ? 1 : 2], d = l & 1 ? Y : X; target(d); g.useProgram(P.p); bind(0, s); g.uniform1i(P.T, 0); g.uniform2i(P.sz, w, h);
          for (let k = 0; k < L.slices; k++) { const ox = (k & 3) * w, oy = (k >> 2) * h; g.viewport(ox, oy, w, h); g.uniform2i(P.off, ox, oy); g.bindBufferRange(g.UNIFORM_BUFFER, 0, L.ub, k * L.stride, L.bytes); g.drawArrays(g.TRIANGLES, 0, 3); }
          s = d; done++; if (l % 4 === 3) { await this.sync(); await step(done / N); }
        }
        target(out); const P = this.P[3]; g.useProgram(P.p); bind(0, s); bind(1, I); g.uniform1i(P.T, 0); g.uniform1i(P.I, 1); g.uniform2i(P.sz, w, h); g.uniform2i(P.src, x0 - a0, y0 - b0); g.uniform2i(P.dst, x0 * 4, y0 * 4); g.viewport(x0 * 4, y0 * 4, (x1 - x0) * 4, (y1 - y0) * 4); g.drawArrays(g.TRIANGLES, 0, 3); g.activeTexture(g.TEXTURE0); await this.sync(); await step(done / N);
        en.free(...A.splice(0));
      }
      if (g.isContextLost()) throw new Error('GPU_HILANG'); return out;
    } catch (e) { en.free(out, ...A); throw e; } finally { g.activeTexture(g.TEXTURE0); }
  }
  free() { for (const l of this.L) this.gl.deleteBuffer(l.ub); for (const p of this.P) this.gl.deleteProgram(p.p); }
  async sync() { const g = this.gl, f = g.fenceSync(g.SYNC_GPU_COMMANDS_COMPLETE, 0); g.flush(); if (!f) return; const t0 = performance.now(); for (;;) { const s = g.clientWaitSync(f, 0, 0); if (s === g.ALREADY_SIGNALED || s === g.CONDITION_SATISFIED || s === g.WAIT_FAILED || performance.now() - t0 > 30000) break; await new Promise(r => setTimeout(r, 2)); } g.deleteSync(f); }
}
