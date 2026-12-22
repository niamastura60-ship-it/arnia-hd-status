"""Latih penapis super-resolusi 2x ARNIA (kaedah gaya RAISR: regresi linear ikut arah tepi).
Bukan AI generatif: ia memulihkan ketajaman tepi, tidak mereka butiran baharu.
Guna: python3 train_upscaler.py ../app/www/js/filters.js [folder_gambar_tambahan]
"""
import sys, glob, os, base64, json, numpy as np, cv2, skimage.data as d
from skimage.metrics import structural_similarity as ssim
NA,NS,NC=16,3,3; NB=NA*NS*NC; P=6
rng=np.random.default_rng(7)
def lum(im): return (im[...,0]*.299+im[...,1]*.587+im[...,2]*.114).astype(np.float32)
def degrade(hr,sig,q):
    x=cv2.GaussianBlur(hr,(0,0),sig) if sig>0 else hr
    x=cv2.resize(x,(hr.shape[1]//2,hr.shape[0]//2),interpolation=cv2.INTER_AREA)
    if q<100: x=cv2.imdecode(cv2.imencode('.jpg',x[...,::-1],[1,q])[1],1)[...,::-1]
    return x
def tensor(y):
    p=np.pad(y,1,mode='edge'); gx=(p[1:-1,2:]-p[1:-1,:-2])*.5; gy=(p[2:,1:-1]-p[:-2,1:-1])*.5
    k=np.array([1,4,6,4,1],np.float32)/16
    f=lambda a:cv2.sepFilter2D(a,-1,k,k,borderType=cv2.BORDER_REPLICATE)
    return f(gx*gx),f(gx*gy),f(gy*gy)
def feats(y):
    a,b,c=tensor(y); s=np.sqrt(np.maximum((a-c)**2+4*b*b,0)); l1=(a+c+s)/2; l2=np.maximum((a+c-s)/2,0)
    th=.5*np.arctan2(2*b,a-c); r1=np.sqrt(l1); r2=np.sqrt(l2)
    return np.floor((th/np.pi+.5)*NA).astype(int)%NA, r1, (r1-r2)/(r1+r2+1e-4)
S_T=[.012,.04]; C_T=[.3,.55]
def bucket(y):
    an,s,c=feats(y); return an*NS*NC+((s>S_T[0]).astype(int)+(s>S_T[1]))*NC+(c>C_T[0]).astype(int)+(c>C_T[1])
def patches(y):
    p=np.pad(y,3,mode='edge'); h,w=y.shape
    return np.lib.stride_tricks.sliding_window_view(p,(P,P))  # window at [i,j] starts at y-3
def setup(y,ph):
    # fasa ph: (oy,ox). HR pixel (2i+oy,2j+ox); tetingkap 6x6 bermula di i-3+oy, j-3+ox
    h,w=y.shape; oy,ox=ph
    X=patches(y)[oy:oy+h,ox:ox+w].reshape(h*w,P*P)
    m=X.reshape(-1,P,P)[:,2:4,2:4].mean((1,2)); return X-m[:,None],m
def aug(im):
    for k in range(4):
        r=np.rot90(im,k); yield r; yield r[:,::-1]
def train(imgs):
    A=np.zeros((NB,4,36,36));B=np.zeros((NB,4,36))
    for im in imgs:
        im=im[:im.shape[0]//2*2,:im.shape[1]//2*2]
        for t in aug(im):
            t=np.ascontiguousarray(t); Y=lum(t)/255
            y=lum(degrade(t,rng.choice([.5,.7,.9]),int(rng.choice([80,88,95,100]))))/255
            b=bucket(y).ravel(); o=np.argsort(b,kind='stable'); cut=np.searchsorted(b[o],np.arange(NB+1))
            for p in range(4):
                ph=(p>>1,p&1); X,m=setup(y,ph); T=Y[ph[0]::2,ph[1]::2].ravel()-m; X=X[o];T=T[o]
                for k in range(NB):
                    x=X[cut[k]:cut[k+1]]
                    if len(x): A[k,p]+=x.T@x; B[k,p]+=x.T@T[cut[k]:cut[k+1]]
    W=np.zeros((NB,4,36),np.float32)
    for p in range(4):
        g=np.linalg.solve(A[:,p].sum(0)+1e-2*np.eye(36),B[:,p].sum(0))
        for k in range(NB):
            lam=max(np.trace(A[k,p])/36*2e-3,1e-2); W[k,p]=np.linalg.solve(A[k,p]+lam*np.eye(36),B[k,p]+lam*g)
    return W
def up(y,W):
    b=bucket(y).ravel(); h,w=y.shape; out=np.zeros((h*2,w*2),np.float32)
    for p in range(4):
        ph=(p>>1,p&1); X,m=setup(y,ph); out[ph[0]::2,ph[1]::2]=((X*W[b,p]).sum(1)+m).reshape(h,w)
    return np.clip(out,0,1)
if __name__=='__main__':
    c=lambda a:a if a.ndim==3 else np.repeat(a[...,None],3,2)
    tr=[d.stereo_motorcycle()[0],d.chelsea(),d.camera(),d.rocket(),d.brick(),d.grass(),d.hubble_deep_field()[:500,:500]]
    if len(sys.argv)>2: tr+=[cv2.imread(f)[...,::-1] for f in glob.glob(sys.argv[2]+'/*')]
    W=train([c(np.asarray(t)) for t in tr])
    print('imej ujian | kaedah: PSNR dB / SSIM (imej ini TIDAK digunakan dalam latihan)')
    for n,im in [('astronaut',d.astronaut()),('coffee',d.coffee()),('gravel',c(d.gravel()))]:
        for sig,q in[(.7,90),(.5,80)]:
            Y=lum(im)/255; y=lum(degrade(im,sig,q))/255; r={}
            for k,v in {'bilinear':cv2.INTER_LINEAR,'bicubic':cv2.INTER_CUBIC,'lanczos':cv2.INTER_LANCZOS4}.items(): r[k]=np.clip(cv2.resize(y,None,fx=2,fy=2,interpolation=v),0,1)
            r['ARNIA']=up(y,W)
            print(f'{n:10s} blur{sig} q{q}', ' '.join(f"{k} {-10*np.log10(np.mean((v-Y)**2)):.2f}/{ssim(Y,v,data_range=1):.4f}" for k,v in r.items()))
    q=np.clip(np.round(W*8192),-32767,32767).astype('<i2'); print('max|w|',abs(W).max())
    open(sys.argv[1],'w').write('// Dijana oleh tools/train_upscaler.py. Jangan sunting tangan.\nexport const F='+json.dumps(dict(NA=NA,NS=NS,NC=NC,S_T=S_T,C_T=C_T,q=8192))+';\nexport const FDATA="'+base64.b64encode(q.tobytes()).decode()+'";\n')
