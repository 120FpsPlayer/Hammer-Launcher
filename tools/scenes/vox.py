"""
The launcher's backgrounds: voxel worlds rendered with Blender's Cycles (the `bpy` package from PyPI – see README.md). Every block
texture is our own 16x16 picture made here from numbers; nothing of Minecraft's is used. This file holds the textures, the materials,
the mesh builder, lights, camera and the two renders of a scene (the picture and its distances, for the haze in post.py).
"""
import bpy, math, random, sys
import numpy as np
from mathutils import Vector, Matrix
R = np.random.RandomState
def hx(s): return np.array([int(s[i:i+2], 16) for i in (0, 2, 4)], float) / 255
TILES, CLS = {}, {}
def noise(pal, seed, w=None, smooth=0.0):
    r = R(seed); n = r.rand(16, 16)
    if smooth: n = n*(1-smooth) + smooth*(np.roll(n,1,0)+np.roll(n,1,1)+np.roll(n,-1,1))/3; n=(n-n.min())/(n.max()-n.min()+1e-9)
    p = np.array([hx(c) for c in pal]); q = np.cumsum(w or [1]*len(pal)); q = q/q[-1]
    return p[np.clip(np.searchsorted(q, n), 0, len(pal)-1)]
def rgba(t, a=None): return np.dstack([t, np.ones((16,16)) if a is None else a])
def add(name, t, cls='solid', a=None): TILES[name] = rgba(t, a); CLS[name] = cls
def planks(pal, seed):
    t = noise(pal, seed, smooth=.0); r = R(seed)
    base = np.array([hx(c) for c in pal])
    for row in range(4):
        c = base[r.randint(0, len(pal))]
        for x in range(16):
            k = 1 + (r.rand()-.5)*.10
            t[row*4:row*4+4, x] = c*k
        for _ in range(3): y=row*4+r.randint(0,3); x=r.randint(0,12); t[y, x:x+r.randint(2,5)] *= .84
        t[row*4+3] *= .62; s = (row*7+3) % 16; t[row*4:row*4+3, s] *= .68
    return t
def cells(pal, seed, n=9, gap=.55):
    r = R(seed); pts = r.rand(n,2)*16; cid = r.randint(0,len(pal),n); t=np.zeros((16,16,3)); base=np.array([hx(c) for c in pal])
    for y in range(16):
        for x in range(16):
            d=[min(abs(x+.5-p[0]),16-abs(x+.5-p[0]))**2+min(abs(y+.5-p[1]),16-abs(y+.5-p[1]))**2 for p in pts]; o=np.argsort(d)
            t[y,x]=base[cid[o[0]]]*(1+(r.rand()-.5)*.12)*(gap if math.sqrt(d[o[1]])-math.sqrt(d[o[0]])<1.1 else 1)
    return t
def bricks(pal, seed, bw=8, bh=4):
    r=R(seed); base=np.array([hx(c) for c in pal]); t=np.zeros((16,16,3))
    for row in range(16//bh):
        off=(row%2)*bw//2
        for b in range(-1,16//bw+1):
            c=base[r.randint(0,len(pal))]
            for y in range(bh):
                for x in range(bw):
                    X=b*bw+off+x
                    if 0<=X<16:
                        k=1+(r.rand()-.5)*.12
                        if y==bh-1 or x==bw-1: k*=.55
                        elif y==0 or x==0: k*=1.13
                        t[row*bh+y,X]=c*k
    return t
def streak(pal, seed):
    r=R(seed); base=np.array([hx(c) for c in pal]); t=np.zeros((16,16,3))
    for x in range(16):
        c=base[r.randint(0,len(pal))]
        for y in range(16): t[y,x]=c*(1+(r.rand()-.5)*.13)*(.72 if r.rand()<.06 else 1)
    return t
def rings(pal, seed):
    base=np.array([hx(c) for c in pal]); t=np.zeros((16,16,3)); r=R(seed)
    for y in range(16):
        for x in range(16): d=int(max(abs(x-7.5),abs(y-7.5))); t[y,x]=base[d%2]*(.7 if d==7 else 1)*(1+(r.rand()-.5)*.08)
    return t
def side(top, dirt, seed):
    t=dirt.copy(); r=R(seed)
    for x in range(16): h=r.randint(3,6); t[:h,x]=top[:h,x]*.95
    return t
def bevel_metal(c, seed):
    t=noise([c], seed); r=R(seed); t*= (1+(r.rand(16,16,1)-.5)*.06); t[0]*=1.18; t[:,0]*=1.12; t[-1]*=.72; t[:,-1]*=.78; return t
dirt=noise(['5b3a24','6a452b','4c301d','77502f'],1); G1=['6f8a2c','839a34','5d7824','9aa63c']; G2=['4f8f2e','5ea236','427a27','6fb53f']
add('dirt',dirt)
for n,p,s in(('au',G1,2),('gr',G2,3)): add(n+'_top',noise(p,s)); add(n+'_side',side(noise(p,s),dirt,s))
add('stone',noise(['6d6a6c','777476','625f62','828083'],4,smooth=.5)); add('cobble',cells(['7a7577','8b8587','69656a','948f8f'],5))
add('deep',noise(['2f2c34','38343d','27242b','433e48'],6,smooth=.5)); add('sbrick',bricks(['75706f','817b79','6a6565'],7,8,8)); add('dbrick',bricks(['3a3540','443e4a','312d37'],8))
add('roof',bricks(['3b2f45','46384f','32283b'],9,8,4)); add('oak',planks(['a8743d','b88347','996836'],10)); add('dark',planks(['4a2f1c','553722','402817'],11)); add('spruce',planks(['7a5230','875c37','6d4829'],12))
add('log',streak(['4a321e','553a24','3f2a19','5f422a'],13)); add('logt',rings(['b88850','9a6d3c'],14)); add('path',noise(['8a7a5e','978668','7b6c52','a49377'],15))
add('gold',bevel_metal('f5b533',16),'metal'); add('iron',bevel_metal('c9c6c4',17),'metal'); add('anvil',bevel_metal('4b4a50',18),'metal'); add('dgold',bevel_metal('c9821f',19),'metal')
add('red',noise(['a8231f','b52a24','991d1a'],20)); add('blue',noise(['2c4fb0','3259c0','27479f'],36)); add('white',noise(['e9e4da','f3efe6','ddd7cb'],21)); add('sand',noise(['d9c48c','e4d09a','cdb77e'],22))
add('lava',noise(['ff5a08','ff7212','ff9018','e84a04','ffb52e'],23,[3,3,2,2,1],.6),'emit'); add('lamp',noise(['ffbf55','ffc868','ffb545'],24),'lamp'); add('lampc',noise(['ffcf70','ffe2a0','ffba48'],24),'win'); add('win',noise(['ffb454','ffc56f','ffa53e'],25),'win')
r=R(26); al=lambda s,k: (R(s).rand(16,16)>k).astype(float)
add('lo',noise(['e0781a','f09a22','c95c12','ffbe3c','a8480d'],27,[3,3,2,2,1]),'leaf',al(31,.24)); add('ly',noise(['f0a81f','ffc83a','d98a14','ffdf6a'],28),'leaf',al(32,.24)); add('lg',noise(['3f7d25','4f932f','346a1e','62aa3b'],29),'leaf',al(33,.24)); add('lp',noise(['e98fb6','f5a9c9','d878a2','ffc6dc'],37),'leaf',al(34,.24))
add('water',noise(['2a6fb8','3580c8','2261a6'],30,smooth=.6),'water'); add('crystal',noise(['ffd98a','ffc14d','ffe9b8'],35),'win'); add('obs',noise(['1a1026','241634','120a1b','382055'],38)); add('purple',noise(['8a4df0','a66bff','7338d8','c79bff'],39),'win'); add('ice',noise(['9fd8ff','b9e4ff','86c8f5'],40)); add('snow',noise(['eef5fb','f8fcff','e2edf6'],41)); add('hay',streak(['d2a02a','e0b23a','c08f20'],42)); add('coal',noise(['1f1d20','2a272b','171518'],43)); add('book',planks(['8f3b2b','3f6b46','314f86','a57a32'],44))
def plant(pal,seed,kind='tuft'):
    r=R(seed); t=noise(pal,seed); a=np.zeros((16,16))
    for i in range(9 if kind=='tuft' else 5):
        x=r.randint(2,14); h=r.randint(6,13) if kind=='tuft' else r.randint(6,10); lean=r.choice([-1,0,0,1])
        for k in range(h): X=int(np.clip(x+lean*(k//4),0,15)); a[15-k,X]=1; t[15-k,X]*=.65+.5*k/h
    if kind!='tuft':
        for i in range(3):
            x=[4,8,12][i]; y=r.randint(3,7)
            for dy in range(3):
                for dx in range(3):
                    if (dx,dy)!=(1,1) and (dx+dy)%2==0 : continue
                    a[y+dy,x-1+dx]=1; t[y+dy,x-1+dx]=hx(kind) if (dx,dy)!=(1,1) else hx('ffe27a')
            for k in range(y+3,16): a[k,x]=1; t[k,x]=hx('4f7a2a')
    return t,a
for n,p,s_,k in(('tuft',['8fa036','7a9230','b3b04a'],50,'tuft'),('tuftg',['4f8f2e','5ea236','6fb53f'],51,'tuft'),('flr',['4f8f2e','5ea236'],52,'e0453a'),('flw',['4f8f2e','5ea236'],53,'f4f0ff'),('flo',['6f8a2c','5d7824'],54,'ffb52e')):
    t_,a_=plant(p,s_,k); add(n,t_,'leaf',a_)
CROSS={'tuft','tuftg','flr','flw','flo'}
FACE={'grass':('au_top','dirt','au_side'),'green':('gr_top','dirt','gr_side'),'log':('logt','logt','log')}
NAMES=list(TILES)
def atlas():
    im=np.zeros((256,256,4)); 
    for i,n in enumerate(NAMES): y,x=divmod(i,16); im[y*16:y*16+16,x*16:x*16+16]=TILES[n]
    return im
def image(name, arr):  # arr: top row first
    h,w=arr.shape[:2]; b=bpy.data.images.new(name,w,h,alpha=True); b.pixels.foreach_set(arr[::-1].astype(np.float32).ravel()); b.pack(); return b
MATS=['solid','metal','emit','lamp','win','leaf','water']
def materials(lava=9, lamp=26, win=5):
    img=image('atlas',atlas()); out={}
    for m in MATS:
        M=bpy.data.materials.new(m); M.use_nodes=True; nt=M.node_tree; N=nt.nodes; L=nt.links; N.clear(); o=N.new('ShaderNodeOutputMaterial'); t=N.new('ShaderNodeTexImage'); t.image=img; t.interpolation='Closest'
        if m in('emit','lamp','win'):
            e=N.new('ShaderNodeEmission'); e.inputs['Strength'].default_value={'emit':lava,'lamp':lamp,'win':win}[m]; L.new(t.outputs['Color'],e.inputs['Color']); L.new(e.outputs[0],o.inputs[0])
        else:
            b=N.new('ShaderNodeBsdfPrincipled'); L.new(t.outputs['Color'],b.inputs['Base Color']); b.inputs['Roughness'].default_value={'solid':.82,'metal':.27,'leaf':.7,'water':.06}[m]
            if m=='metal': b.inputs['Metallic'].default_value=1
            if m in('solid','metal'):
                v=N.new('ShaderNodeBevel'); v.samples=4; v.inputs['Radius'].default_value=.035; bp=N.new('ShaderNodeBump'); bp.inputs['Strength'].default_value=.35; bp.inputs['Distance'].default_value=.03
                L.new(t.outputs['Color'],bp.inputs['Height']); L.new(v.outputs[0],bp.inputs['Normal']); L.new(bp.outputs[0],b.inputs['Normal'])
            if m=='leaf':
                b.inputs['Subsurface Weight'].default_value=0; tr=N.new('ShaderNodeBsdfTranslucent'); L.new(t.outputs['Color'],tr.inputs['Color']); mx=N.new('ShaderNodeMixShader'); mx.inputs[0].default_value=.45; L.new(b.outputs[0],mx.inputs[1]); L.new(tr.outputs[0],mx.inputs[2])
                tp=N.new('ShaderNodeBsdfTransparent'); m2=N.new('ShaderNodeMixShader'); L.new(t.outputs['Alpha'],m2.inputs[0]); L.new(tp.outputs[0],m2.inputs[1]); L.new(mx.outputs[0],m2.inputs[2]); L.new(m2.outputs[0],o.inputs[0])
            else: L.new(b.outputs[0],o.inputs[0])
        out[m]=M
    return out
D=[((1,0,0),[(1,0,0),(1,1,0),(1,1,1),(1,0,1)]),((-1,0,0),[(0,1,0),(0,0,0),(0,0,1),(0,1,1)]),((0,1,0),[(1,1,0),(0,1,0),(0,1,1),(1,1,1)]),((0,-1,0),[(0,0,0),(1,0,0),(1,0,1),(0,0,1)]),((0,0,1),[(0,0,1),(1,0,1),(1,1,1),(0,1,1)]),((0,0,-1),[(0,1,0),(1,1,0),(1,0,0),(0,0,0)])]
def mesh(name, world, mats, scale=1, at=(0,0,0), rot=None):
    V,F,U,MI=[],[],[],[]; full={p for p,b in world.items() if b not in('water',) and b not in CROSS and CLS.get(FACE.get(b,(b,))[0])!='leaf'}
    for (x,y,z),b in world.items():
        if b in CROSS:
            k=NAMES.index(b); ty,tx=divmod(k,16); e=.002; u0,u1=(tx+e)/16,(tx+1-e)/16; v1,v0=1-(ty+e)/16,1-(ty+1-e)/16
            for c in ([(.1,.1),(.9,.9)],[(.1,.9),(.9,.1)]):
                n=len(V); (a0,b0),(a1,b1)=c; V+=[(x+a0,y+b0,z),(x+a1,y+b1,z),(x+a1,y+b1,z+.95),(x+a0,y+b0,z+.95)]; F.append((n,n+1,n+2,n+3)); U+=[(u0,v0),(u1,v0),(u1,v1),(u0,v1)]; MI.append(MATS.index('leaf'))
            continue
        f=FACE.get(b,(b,b,b)); leaf=CLS[f[0]]=='leaf'
        for i,(d,c) in enumerate(D):
            q=(x+d[0],y+d[1],z+d[2])
            if q in full and not(leaf and False): continue
            if b=='water' and world.get(q)=='water': continue
            t=f[0] if i==4 else f[1] if i==5 else f[2]; k=NAMES.index(t); ty,tx=divmod(k,16); n=len(V)
            for cx,cy,cz in c: V.append((x+cx,y+cy,z+cz-(.12 if b=='water' and cz else 0)))
            F.append((n,n+1,n+2,n+3)); e=.002; u0,u1=(tx+e)/16,(tx+1-e)/16; v1,v0=1-(ty+e)/16,1-(ty+1-e)/16; U+= [(u0,v0),(u1,v0),(u1,v1),(u0,v1)]; MI.append(MATS.index(CLS[t]))
    me=bpy.data.meshes.new(name); me.from_pydata(V,[],F); uv=me.uv_layers.new(); uv.data.foreach_set('uv',np.array(U,np.float32).ravel())
    for m in MATS: me.materials.append(mats[m])
    me.polygons.foreach_set('material_index',MI); me.update(); ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob); ob.scale=(scale,)*3; ob.location=at
    if rot: ob.rotation_euler=rot
    return ob
DIM=.5
def colored(name, vox, scale, at, rot, metallic=.0, rough=.35, glow=0):
    """voxels with plain colours: {(x,y,z):(r,g,b)} 0-255"""
    V,F,C=[],[],[]
    for (x,y,z),c in vox.items():
        for d,cs in D:
            if (x+d[0],y+d[1],z+d[2]) in vox: continue
            n=len(V); V+= [(x+a,y+b,z+e) for a,b,e in cs]; F.append((n,n+1,n+2,n+3)); C+= [tuple((v/255)**2.2*DIM for v in c[:3])+(1,)]*4
    me=bpy.data.meshes.new(name); me.from_pydata(V,[],F); a=me.color_attributes.new('Col','FLOAT_COLOR','CORNER'); a.data.foreach_set('color',np.array(C,np.float32).ravel()); me.update()
    M=bpy.data.materials.new(name); M.use_nodes=True; nt=M.node_tree; b=nt.nodes['Principled BSDF']; at_=nt.nodes.new('ShaderNodeVertexColor'); at_.layer_name='Col'; nt.links.new(at_.outputs[0],b.inputs['Base Color']); b.inputs['Metallic'].default_value=metallic; b.inputs['Roughness'].default_value=rough
    if glow: nt.links.new(at_.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=glow
    v=nt.nodes.new('ShaderNodeBevel'); v.samples=4; v.inputs['Radius'].default_value=.10*scale; nt.links.new(v.outputs[0],b.inputs['Normal'])
    me.materials.append(M); ob=bpy.data.objects.new(name,me); bpy.context.collection.objects.link(ob); ob.scale=(scale,)*3; ob.location=at; ob.rotation_euler=rot; return ob
PARTS={'head':((8,8,8),(0,0),(32,0),(0,0,24),(0,0,0)),'body':((8,4,12),(16,16),(16,32),(0,0,12),(0,0,12)),'ra':((4,4,12),(40,16),(40,32),(-6,0,12),(0,0,10)),'la':((4,4,12),(32,48),(48,48),(6,0,12),(0,0,10)),'rl':((4,4,12),(0,16),(0,32),(-2,0,0),(0,0,12)),'ll':((4,4,12),(16,48),(0,48),(2,0,0),(0,0,12))}
def figure(skin, at, yaw=0, pose={}, name='fig'):
    """a player: skin png path, feet at `at`, front looks to -y"""
    from PIL import Image
    a=np.asarray(Image.open(skin).convert('RGBA')).astype(float)/255; img=image('skin'+name,a)
    M=bpy.data.materials.new('skin'+name); M.use_nodes=True; nt=M.node_tree; N=nt.nodes; L=nt.links; b=N['Principled BSDF']; o=N['Material Output']; t=N.new('ShaderNodeTexImage'); t.image=img; t.interpolation='Closest'; L.new(t.outputs[0],b.inputs['Base Color']); b.inputs['Roughness'].default_value=.6; L.new(t.outputs['Alpha'],b.inputs['Alpha'])
    root=bpy.data.objects.new(name,None); bpy.context.collection.objects.link(root); root.location=at; root.rotation_euler=(0,0,yaw); root.scale=(1.875/32,)*3
    for k,((w,d,h),uv0,uv1,(px,py,pz),_) in PARTS.items():
        for layer,(ux,uy) in enumerate((uv0,uv1)):
            g=.25 if layer==0 and False else (.0 if layer==0 else (.5 if k=='head' else .28)); x0,x1,y0,y1,z0,z1=-w/2-g,w/2+g,-d/2-g,d/2+g,0-g,h+g
            piv=0 if k in('head',) else h
            V=[];F=[];U=[]
            # viewer sees the front (y0): the figure's right (x negative) is at the picture's left
            faces=[([(x0,y0,z0),(x1,y0,z0),(x1,y0,z1),(x0,y0,z1)],(ux+d,uy+d,w,h)),([(x1,y1,z0),(x0,y1,z0),(x0,y1,z1),(x1,y1,z1)],(ux+2*d+w,uy+d,w,h)),([(x0,y1,z0),(x0,y0,z0),(x0,y0,z1),(x0,y1,z1)],(ux,uy+d,d,h)),([(x1,y0,z0),(x1,y1,z0),(x1,y1,z1),(x1,y0,z1)],(ux+d+w,uy+d,d,h)),([(x0,y0,z1),(x1,y0,z1),(x1,y1,z1),(x0,y1,z1)],(ux+d,uy,w,d)),([(x0,y1,z0),(x1,y1,z0),(x1,y0,z0),(x0,y0,z0)],(ux+d+w,uy,w,d))]
            for c,(a0,b0,aw,ah) in faces:
                n=len(V); V+= [(x,y,z-piv) for x,y,z in c]; F.append((n,n+1,n+2,n+3)); e=.02; U+=[((a0+e)/64,1-(b0+ah-e)/64),((a0+aw-e)/64,1-(b0+ah-e)/64),((a0+aw-e)/64,1-(b0+e)/64),((a0+e)/64,1-(b0+e)/64)]
            me=bpy.data.meshes.new(k); me.from_pydata(V,[],F); u=me.uv_layers.new(); u.data.foreach_set('uv',np.array(U,np.float32).ravel()); me.materials.append(M); me.update()
            ob=bpy.data.objects.new(k,me); bpy.context.collection.objects.link(ob); ob.parent=root; ob.location=(px,py,pz+piv); ob.rotation_euler=pose.get(k,(0,0,0))
    return root
def world_sky(stops, strength=1.0, sun=None):
    W=bpy.data.worlds.new('w'); bpy.context.scene.world=W; W.use_nodes=True; nt=W.node_tree; N=nt.nodes; L=nt.links; bg=N['Background']; tc=N.new('ShaderNodeTexCoord'); sp=N.new('ShaderNodeSeparateXYZ'); mp=N.new('ShaderNodeMapRange'); cr=N.new('ShaderNodeValToRGB')
    mp.inputs['From Min'].default_value=-.35; mp.inputs['From Max'].default_value=.9; L.new(tc.outputs['Generated'],sp.inputs[0]); L.new(sp.outputs[2],mp.inputs[0]); L.new(mp.outputs[0],cr.inputs[0]); L.new(cr.outputs[0],bg.inputs[0]); bg.inputs[1].default_value=strength
    e=cr.color_ramp.elements
    while len(e)>1: e.remove(e[0])
    e[0].position=stops[0][0]; e[0].color=tuple(hx(stops[0][1])**2.2)+(1,)
    for p,c in stops[1:]: x=e.new(p); x.color=tuple(hx(c)**2.2)+(1,)
def lantern(mats,x,y,z=0,h=2.2,arm=0):
    w={}; H=int(h*8)
    for k in range(H):
        for a in(0,1):
            for b in(0,1): w[(a,b,k)]='dark'
    if arm:
        for k in range(1,7): w[(arm*k+(1 if arm>0 else 0),0,H-1)]='dark'; w[(arm*k+(1 if arm>0 else 0),1,H-1)]='dark'
    ox=arm*5+(0 if arm else -1); oz=H-7 if arm else H
    for a in range(-0,4):
        for b in range(-1,3):
            for k in range(0,5): w[(ox+a-(1 if arm else 0),b,oz+k)]='lampc' if 0<k<4 else 'anvil'
    mesh('lan',w,mats,1/8,(x+.4,y+.4,z)); light('POINT',(x+.4+arm*.7,y+.1,z+oz/8+.3),'ffb765',38,.16)
def light(kind, at, color, energy, size=1, look=None, angle=None):
    l=bpy.data.lights.new(kind,kind); l.color=tuple(hx(color)**2.2); l.energy=energy
    if kind=='AREA': l.size=size
    elif kind=='SUN': l.angle=angle or .02
    else: l.shadow_soft_size=size
    o=bpy.data.objects.new(kind,l); bpy.context.collection.objects.link(o); o.location=at
    if look is not None: o.rotation_euler=(Vector(look)-Vector(at)).to_track_quat('-Z','Y').to_euler()
    return o
def camera(at, look, lens=35, dof=None, fstop=2.8, shift=0):
    c=bpy.data.cameras.new('c'); c.lens=lens; c.shift_x=shift; o=bpy.data.objects.new('c',c); bpy.context.collection.objects.link(o); o.location=at; o.rotation_euler=(Vector(look)-Vector(at)).to_track_quat('-Z','Y').to_euler(); bpy.context.scene.camera=o; c.clip_end=2000
    if dof: c.dof.use_dof=True; c.dof.focus_distance=dof; c.dof.aperture_fstop=fstop
def start():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def render(out, w=1600, h=900, samples=64, exposure=0.0, far=300, alpha=False):
    s=bpy.context.scene; s.render.engine='CYCLES'; s.cycles.samples=samples; s.cycles.use_denoising=True
    try: s.cycles.denoiser='OPENIMAGEDENOISE'
    except Exception as x: print('dn',x)
    s.cycles.max_bounces=6; s.cycles.transparent_max_bounces=12; s.cycles.use_adaptive_sampling=True; s.cycles.adaptive_threshold=.03; s.cycles.sample_clamp_indirect=6; s.render.threads_mode='FIXED'; s.render.threads=4
    s.render.resolution_x=w; s.render.resolution_y=h; s.render.resolution_percentage=100; s.view_settings.view_transform='AgX'; s.view_settings.exposure=exposure
    try: s.view_settings.look='AgX - Medium High Contrast'
    except Exception as x: print('look',x)
    s.render.film_transparent=alpha; s.render.image_settings.color_mode='RGBA' if alpha else 'RGB'; s.render.image_settings.file_format='PNG'; s.render.filepath=out+'.png'; bpy.ops.render.render(write_still=True)
    # distance picture for the haze
    for o_ in bpy.data.objects:
        if o_.name.startswith('Plane') and o_.data.materials and o_.data.materials[0].name.startswith('sun'): o_.hide_render=True
    M=bpy.data.materials.new('dist'); M.use_nodes=True; nt=M.node_tree; N=nt.nodes; N.clear(); o=N.new('ShaderNodeOutputMaterial'); e=N.new('ShaderNodeEmission'); c=N.new('ShaderNodeCameraData'); d=N.new('ShaderNodeMath'); d.operation='DIVIDE'; d.inputs[1].default_value=far; nt.links.new(c.outputs['View Distance'],d.inputs[0]); nt.links.new(d.outputs[0],e.inputs[0]); nt.links.new(e.outputs[0],o.inputs[0])
    s.view_layers[0].material_override=M; s.world=None; s.cycles.samples=4; s.cycles.use_denoising=False; s.view_settings.view_transform='Raw'; s.view_settings.look='None'; s.view_settings.exposure=0; s.render.image_settings.color_depth='16'; s.render.film_transparent=True; s.render.image_settings.color_mode='RGBA'; s.render.filepath=out+'-dist.png'; bpy.ops.render.render(write_still=True)

def point(p):
    """where a place of the world lies in the picture: shares of its width and height from the top left"""
    from bpy_extras.object_utils import world_to_camera_view as f
    bpy.context.view_layer.update(); q=f(bpy.context.scene,bpy.context.scene.camera,Vector(p)); return round(q.x,4),round(1-q.y,4)
def anchor(at, scale=1.0, yaw=0):
    """a player standing at `at` (feet), `scale` × as tall as in the game → { x, y, h, yaw } for the launcher's own figure"""
    x,y=point(at); _,t=point((at[0],at[1],at[2]+1.875*scale)); return dict(x=x,y=y,h=round(y-t,4),yaw=round(yaw,3))
