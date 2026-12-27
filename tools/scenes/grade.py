
import numpy as np, sys
from PIL import Image, ImageFilter, ImageDraw
def load(n): return np.asarray(Image.open(n).convert("RGB")).astype(np.float32)/255
def blur(a,r): 
    im=Image.fromarray(np.uint8(np.clip(a,0,1)*255)); return np.asarray(im.filter(ImageFilter.GaussianBlur(r))).astype(np.float32)/255
def grade(name, far, haze=((1.0,.60,.28),(.40,.20,.22)), density=150., horizon=.36, sun=None, rays=.35, bloom=.55, embers=70, seed=1, sat=1.08, start=18, keep=0.0, sky=None):
    c=load(name+".png"); H,W=c.shape[:2]; d=np.asarray(Image.open(name+"-dist.png")).astype(np.float32); al=d[...,3] if d.ndim==3 and d.shape[2]==4 else None
    d=d[...,0] if d.ndim==3 else d; mx=255. if d.max()<=255 else 65535.; d=d/mx*far
    if al is not None: skym=1-al/mx
    else: skym=(d<=0).astype(np.float32)
    yy=np.linspace(0,1,H)[:,None,None]; k=np.clip(1-np.abs(yy-horizon)/.42,0,1)**1.3; hz=np.array(haze[0])*k+np.array(haze[1])*(1-k)
    f=1-np.exp(-np.clip(d-start,0,None)/density); f=f*(1-skym); f=f[...,None]*(1-keep)
    if sky is not None:
        S=np.asarray(sky.resize((W,H)).convert("RGB")).astype(np.float32)/255; c=c*(1-skym[...,None])+S*skym[...,None]
    c=c*(1-f)+hz*f
    s=W/1366
    if sun:
        m=np.clip(blur(c,3*s)-.62,0,1)*2.2*skym[...,None]; m=blur(m,2*s); acc=np.zeros_like(c); im=Image.fromarray(np.uint8(np.clip(m,0,1)*255)); sx,sy=sun[0]*W,sun[1]*H; N=36
        for i in range(N):
            z=1+i*.045; acc+=np.asarray(im.transform((W,H),Image.AFFINE,(1/z,0,sx-sx/z,0,1/z,sy-sy/z),Image.BILINEAR)).astype(np.float32)/255*(1-i/N)
        c=1-(1-np.clip(c,0,1))*(1-np.clip(blur(acc/N*2,4*s)*rays*np.array([1,.72,.42]),0,1))
    b=np.clip(c-.66,0,1)*2.4; g=blur(b,5*s)*.5+blur(b,18*s)*.55+blur(b,52*s)*.6; c=1-(1-np.clip(c,0,1))*(1-np.clip(g*bloom,0,1))
    r=np.random.RandomState(seed); e=Image.new("RGB",(W*2,H*2)); dr=ImageDraw.Draw(e)
    for i in range(embers):
        x,y=r.rand()*W*2,r.rand()**.8*H*2; q=(r.rand()**3*3.4+.9)*s*2; col=[(255,190,90),(255,140,50),(255,220,150)][r.randint(3)]; k=.35+.65*r.rand(); dr.ellipse((x-q,y-q,x+q,y+q),fill=tuple(int(v*k) for v in col))
    e=np.asarray(e.resize((W,H),Image.LANCZOS)).astype(np.float32)/255; c=1-(1-c)*(1-np.clip(e+blur(e,5*s)*1.6,0,1))
    c=c*np.array([1.03,1.0,.90])+np.array([0,.0,.012]); l=c.mean(2,keepdims=True); c=l+(c-l)*sat; sh=np.clip(1-l/.42,0,1)**1.4; c=c*(1-sh*.30)+c*np.array([.80,.92,1.42])*(sh*.30)+sh*np.array([.004,.006,.022])
    X=np.linspace(-1,1,W)[None,:,None]; Y=np.linspace(-1,1,H)[:,None,None]; c*=1-.30*np.clip(X**2*.7+Y**2*.6-.25,0,1)
    return Image.fromarray(np.uint8(np.clip(c,0,1)*255))
