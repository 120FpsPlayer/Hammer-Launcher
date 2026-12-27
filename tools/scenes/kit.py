"""Things the scenes are built of: islands, trees, houses, the hammer, swords, clouds, halls, podiums."""
from vox import *
RN=random.Random(7)
def n2(x,y,s):
    def h(a,b): n=(a*374761393+b*668265263+s*1442695041)&0xffffffff; n=((n^(n>>13))*1274126177)&0xffffffff; return ((n^(n>>16))&0xffff)/65535
    x0,y0=math.floor(x),math.floor(y); fx,fy=x-x0,y-y0; fx=fx*fx*(3-2*fx); fy=fy*fy*(3-2*fy); a,b,c,d=h(x0,y0),h(x0+1,y0),h(x0,y0+1),h(x0+1,y0+1)
    return a+(b-a)*fx+(c-a)*fy+(a-b-c+d)*fx*fy
def island(w,cx,cy,R_,top='grass',depth=9,seed=1,body=('dirt','stone','deep'),glow=None,sx=1,flat=True):
    r=random.Random(seed)
    for x in range(int(cx-R_*sx)-4,int(cx+R_*sx)+5):
        for y in range(int(cy-R_)-4,int(cy+R_)+5):
            dx,dy=(x-cx)/sx,y-cy; a=math.atan2(dy,dx); rad=R_*(.86+.26*n2(3+math.cos(a)*1.7,3+math.sin(a)*1.7,seed)); d=math.hypot(dx,dy)
            if d>rad: continue
            k=1-(d/rad)**1.7; low=int(1+depth*k*(.55+.9*n2(x*.33,y*.33,seed+5)))
            for z in range(1,low+1):
                b=top if z==1 else body[0] if z<=3 else body[1] if z<low-1 or r.random()<.5 else body[2]
                if glow and z>3 and r.random()<.045: b=glow
                w[(x,y,-z)]=b
def tree(w,x,y,z=0,h=5,r=3.2,leaf='lo',seed=1,mix=None):
    q=random.Random(seed)
    for i in range(h+1): w[(x,y,z+i)]='log'
    c=(x,y,z+h+.6)
    for X in range(int(x-r)-1,int(x+r)+2):
        for Y in range(int(y-r)-1,int(y+r)+2):
            for Z in range(int(c[2]-r*.75)-1,int(c[2]+r*.85)+2):
                d=math.sqrt((X-x)**2+(Y-y)**2+((Z-c[2])*1.22)**2)
                if d<=r*(.82+.3*q.random()) and (X,Y,Z) not in w: w[(X,Y,Z)]=mix if mix and q.random()<.3 else leaf
def box(w,x0,y0,z0,x1,y1,z1,b,hollow=False):
    for x in range(x0,x1+1):
        for y in range(y0,y1+1):
            for z in range(z0,z1+1):
                if hollow and x0<x<x1 and y0<y<y1: continue
                w[(x,y,z)]=b
def post(w,x,y,z=0,h=2,b='dark'):
    for i in range(h): w[(x,y,z+i)]=b
    w[(x,y,z+h)]='lamp'
GOLD=[(255,186,40),(246,152,18),(255,206,78),(228,128,12)]
def hammer_vox():
    v={}; q=random.Random(5)
    for z in range(-15,-2):
        for x in(0,1):
            for y in(0,1): v[(x,y,z)]=(134,80,44) if (z//2)%2 else (200,138,85)
    for x in(0,1):
        for y in(0,1): v[(x,y,-16)]=(217,86,26)
    for x in range(-6,8):
        for y in range(-2,4):
            for z in range(-2,4):
                e=x in(-6,-5,6,7); rim=x in(-4,5)
                if not e and (y in(-2,3) and z in(-2,3)): continue
                v[(x,y,z)]=(217,86,26) if rim else q.choice(GOLD)
    return v
def sword_vox(blade=((150,226,240),(98,196,224),(214,248,255)),hilt=(120,74,40),guard=(246,170,46)):
    v={}
    for i in range(4,16):
        for o,c in((0,blade[0]),(1,blade[2]),(-1,blade[1])):
            if i==15 and o: continue
            x,z=(i+(1 if o==-1 else 0),i+(1 if o==1 else 0)); 
            for y in(0,1): v[(x,y,z)]=c
    for a,b in((2,6),(3,5),(4,4),(5,3),(6,2),(3,4),(4,3),(5,4),(4,5)):
        for y in(-0,1): v[(a,y,b)]=guard
    for i in(0,1,2,3):
        for y in(0,1): v[(i,y,i)]=hilt; v[(i+1,y,i)]=(92,56,30)
    for y in(0,1): v[(0,y,0)]=guard; v[(-1,y,-1)]=guard; v[(-1,y,0)]=guard; v[(0,y,-1)]=guard
    return v
def clouds(mats,places,seed=3,scale=4,mat='white'):
    q=random.Random(seed); w={}
    for cx,cy,cz,s in places:
        for x in range(-s*2,s*2+1):
            for y in range(-s,s+1):
                if n2(x*.42+cx,y*.42+cy,seed)*1.25-(x/(s*2.1))**2-(y/(s*1.1))**2>.18: w[(cx+x,cy+y,cz)]=mat
                if n2(x*.42+cx,y*.42+cy,seed)*1.05-(x/(s*1.7))**2-(y/(s*.8))**2>.38: w[(cx+x,cy+y,cz+1)]=mat
    M=bpy.data.materials.new('cl'); M.use_nodes=True; b=M.node_tree.nodes['Principled BSDF']; b.inputs['Base Color'].default_value=(.9,.62,.5,1); b.inputs['Roughness'].default_value=1; b.inputs['Alpha'].default_value=.82
    ob=mesh('clouds',w,mats,scale); ob.data.materials.clear(); ob.data.materials.append(M); ob.data.polygons.foreach_set('material_index',[0]*len(ob.data.polygons)); return ob
def ridge(mats,y,amp,base,seed,scale=4,x0=-60,x1=60,block='deep',depth=6):
    w={}
    for x in range(x0,x1):
        for d in range(depth):
            H=int(base+amp*n2(x*.09,d*.2,seed)+amp*.35*n2(x*.3,d*.3,seed+1))
            for z in range(max(-14,H-7),H): w[(x,d,z)]=block
    return mesh('ridge',w,mats,scale,(0,y,0))
def sunblock(at,size,color='ffe9c4',power=14):
    bpy.ops.mesh.primitive_plane_add(size=size,location=at,rotation=(math.pi/2,0,0)); o=bpy.context.object; M=bpy.data.materials.new('sun'); M.use_nodes=True; nt=M.node_tree; nt.nodes.clear(); e=nt.nodes.new('ShaderNodeEmission'); e.inputs[0].default_value=tuple(hx(color)**2.2)+(1,); e.inputs[1].default_value=power; p=nt.nodes.new('ShaderNodeOutputMaterial'); nt.links.new(e.outputs[0],p.inputs[0]); o.data.materials.append(M); o.visible_diffuse=False; o.visible_glossy=False; return o
import os
ROOT=os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)),'..','..'))
BOT=ROOT+'/hammer-launcher/src/renderer/assets/emotes/hammer-bot.png'
DUSK=[(0,'3a1a26'),(.24,'8a4030'),(.275,'e8863c'),(.30,'ffb45a'),(.35,'f08c4a'),(.42,'c2625a'),(.52,'7a4468'),(.66,'402c58'),(.85,'201a3c'),(1,'140f2a')]
def small_house(w,x,y,z,W=5,D=5,H=3,wall='oak',roof='roof',corner='log',door=None):
    box(w,x,y,z,x+W,y+D,z+H,wall,True)
    for a in(x,x+W):
        for b in(y,y+D): box(w,a,b,z,a,b,z+H,corner)
    for a in(x+1,x+W-1):
        if (a-x)%2==1 or W<5: w[(a,y,z+1)]='win'; w[(a,y,z+2)]='win'
    dx=x+W//2; box(w,dx,y,z,dx,y,z+1,door or 'dark'); 
    for i in range(0,D//2+2):
        for X in range(x-1,x+W+2):
            for Y in(y-1+i,y+D+1-i): w[(X,Y,z+H+1+i)]=roof
        for Y in range(y+i,y+D+1-i):
            for X in(x,x+W): w[(X,Y,z+H+1+i)]=wall

def extrude(png,scale,at,rot,frame=0,metallic=.5,rough=.25,glow=0,depth=1,size=16):
    from PIL import Image
    im=Image.open(png).convert('RGBA'); H=im.height; a=np.asarray(im.crop((frame*H,0,frame*H+H,H)).resize((size,size),0)); v={}
    for y in range(size):
        for x in range(size):
            if a[y,x,3]>90:
                for d in range(depth): v[(x-size//2,d,size//2-y)]=tuple(int(q) for q in a[y,x,:3])
    return colored('ex',v,scale,at,rot,metallic,rough,glow)
def picture(png,at,w,yaw=0,glow=.6,tilt=0,crop=None,mirror=False):
    from PIL import Image
    im=Image.open(png).convert('RGBA'); im=im.crop(crop) if crop else im; a=np.asarray(im).astype(float)/255; H,W=a.shape[:2]; img=image('pic',a)
    bpy.ops.mesh.primitive_plane_add(size=1,location=at,rotation=(math.pi/2+tilt,0,yaw)); o=bpy.context.object; o.scale=(-w if mirror else w,w*H/W,1)
    M=bpy.data.materials.new('pic'); M.use_nodes=True; nt=M.node_tree; b=nt.nodes['Principled BSDF']; t=nt.nodes.new('ShaderNodeTexImage'); t.image=img; t.interpolation='Closest'; nt.links.new(t.outputs[0],b.inputs['Base Color']); nt.links.new(t.outputs[1],b.inputs['Alpha']); nt.links.new(t.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=glow; b.inputs['Roughness'].default_value=.6; o.data.materials.append(M); return o
A=ROOT+'/hammer-launcher/src/renderer/assets/'
def tint(src,out,f):
    from PIL import Image; import colorsys
    im=Image.open(src).convert('RGBA'); p=im.load()
    for y in range(64):
        for x in range(64):
            r,g,b,a=p[x,y]
            if a: h,s,v=colorsys.rgb_to_hsv(r/255,g/255,b/255); r,g,b=colorsys.hsv_to_rgb(*f(h,s,v)); p[x,y]=(int(r*255),int(g*255),int(b*255),a)
    im.save(out); return out

def fox_vox():
    v={}; O=(232,120,40); W=(248,240,230); D=(52,34,28); q=random.Random(3)
    def b(x0,y0,z0,x1,y1,z1,c):
        for x in range(x0,x1+1):
            for y in range(y0,y1+1):
                for z in range(z0,z1+1): f=1+q.uniform(-.06,.06); v[(x,y,z)]=tuple(min(255,int(t*f)) for t in c)
    b(-3,2,3,2,11,8,O); b(-3,2,3,2,4,4,W)
    for x in(-3,1):
        for y in(3,9): b(x,y,0,x+1,y+1,2,D)
    b(-4,-4,6,3,1,11,O); b(-4,-4,6,3,-4,7,W); b(-2,-7,6,1,-5,7,W); b(-1,-7,7,0,-7,7,D); b(-4,-1,12,-3,0,13,D); b(2,-1,12,3,0,13,D)
    v[(-3,-4,9)]=D; v[(2,-4,9)]=D
    b(-2,12,6,1,16,9,O); b(-2,17,6,1,19,9,W); return v
def ring_vox(r=6,c=(255,214,110)):
    v={}
    for x in range(-r-1,r+2):
        for y in range(-r-1,r+2):
            if r-1.1<math.hypot(x,y)<r+.5: v[(x,y,0)]=c
    return v
def recolor(src,out,f):
    from PIL import Image; import colorsys
    im=Image.open(src).convert('RGBA'); p=im.load()
    for y in range(im.height):
        for x in range(im.width):
            r,g,b,a=p[x,y]
            if a: r,g,b=colorsys.hsv_to_rgb(*f(*colorsys.rgb_to_hsv(r/255,g/255,b/255),x/im.width,y/im.height)); p[x,y]=(int(r*255),int(g*255),int(b*255),a)
    im.save(out); return out
R_=math.radians
def wearing(skin,at,yaw,pose,S,wing=None,ww=4.4,g=.7,n='f',back=.40):
    f=figure(skin,at,yaw,pose,n); f.scale=(1.875/32*S,)*3; x,y,z=at
    if wing: picture(wing,(x-math.sin(yaw)*back,y+math.cos(yaw)*back,z+1.56*S),ww*S*.72,yaw,g)
    return f
def hall(w,X,Y0,Y1,H,win=(0,8.2,4.9),wall='dbrick',band='sbrick'):
    for x in range(-X,X+1):
        for y in range(Y0,Y1+1): w[(x,y,-1)]=('dark' if (x+30)%6 else 'spruce')
        for z in range(0,H+9):
            r=math.hypot(x-win[0],z-win[1])
            if r<win[2]: continue
            w[(x,Y1,z)]='gold' if r<win[2]+1.05 else band if z%6==0 else wall
    for y in range(Y0,Y1+1):
        for s in(-1,1):
            for z in range(H+9): w[(s*X,y,z)]=wall
            if y%5==2:
                for z in range(H+9): w[(s*(X-1),y,z)]='log'
def podium(w,cx,cy,r=3.2,h=1):
    for a in range(-6,7):
        for b in range(-6,7):
            d=math.hypot(a,b)
            if d<r+1 : w[(cx+a,cy+b,0)]='gold' if d>=r+.1 else 'sbrick'
            if h>1 and d<r-.6: w[(cx+a,cy+b,1)]='dbrick' if d<r-1.5 else 'gold'
