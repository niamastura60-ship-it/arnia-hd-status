"""Tukar Real-ESRGAN realesr-general-x4v3 (BSD-3-Clause) kepada float16 untuk enjin WebGL ARNIA, dan hasilkan rujukan ujian."""
import torch, numpy as np, json, sys, torch.nn as nn, torch.nn.functional as F
from PIL import Image
def muat(f): d=torch.load(f,map_location='cpu',weights_only=True); return d.get('params_ema') or d.get('params') if 'params' in d or 'params_ema' in d else d
sd=muat('general.pth'); wdn=muat('wdn.pth')
print({k:tuple(v.shape) for k,v in list(sd.items())[:5]}, len(sd), sum(v.numel() for v in sd.values()))
class N(nn.Module):
    def __init__(s,sd): super().__init__(); s.sd=sd; s.n=max(int(k.split('.')[1]) for k in sd)
    def forward(s,x):
        y=x
        for i in range(s.n+1):
            if f'body.{i}.bias' in s.sd: y=F.conv2d(y,s.sd[f'body.{i}.weight'],s.sd[f'body.{i}.bias'],padding=1)
            else: y=F.prelu(y,s.sd[f'body.{i}.weight'])
        return F.pixel_shuffle(y,4)+F.interpolate(x,scale_factor=4,mode='nearest')
def jalan(sd,a):
    with torch.no_grad(): o=N(sd)(torch.from_numpy(a.astype(np.float32)/255).permute(2,0,1)[None]).clamp(0,1)
    return (o[0].permute(1,2,0).numpy()*255).round().astype(np.uint8)
a=np.array(Image.open('app/www/assets/contoh.jpg').convert('RGB'))
import os; os.makedirs('keluar',exist_ok=True)
for nama,w in (('asal',1.0),('sederhana',.5),('wdn',0.0)):
    m={k:(sd[k]*w+wdn[k]*(1-w)).float() for k in sd}; Image.fromarray(jalan(m,a)).save(f'keluar/rujukan_{nama}.png')
    m16={k:v.half().float() for k,v in m.items()}; print(nama,'beza maks fp16',np.abs(jalan(m16,a).astype(int)-jalan(m,a)).max())
    np.concatenate([m[k].half().numpy().ravel() for k in m]).astype('<f2').tofile(f'keluar/{nama}.bin')
json.dump([[k,list(v.shape)] for k,v in sd.items()],open('keluar/susunan.json','w'))
