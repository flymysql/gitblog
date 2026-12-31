"""Build the studio in Blender 4.5, bake linear diffuse irradiance and export GLB.
Run blender -b -t 8 --python-exit-code 1 -P studio.py -- /path/to/build-dir [--draft]
The saved .blend keeps physical dimensions, editable materials, light sources and cameras.
"""
from pathlib import Path
import sys, math, random, time, os, collections
from math import cos,sin,pi,radians
import bpy,bmesh
import numpy as np
from mathutils import Vector, Euler, Matrix
args=sys.argv[sys.argv.index('--')+1:]
OUT=Path(args[0]).resolve()
OUT.mkdir(parents=True,exist_ok=True)
SRC=Path(__file__).resolve().parent
TEX=SRC.parent/'assets'
draft='--draft' in args
random.seed(33)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene=bpy.context.scene
scene.render.engine='CYCLES'
scene.cycles.samples=12 if draft else 28
scene.cycles.max_bounces=5
scene.cycles.diffuse_bounces=3
scene.cycles.use_denoising=True
scene.render.resolution_x=1120 if draft else 1920
scene.render.resolution_y=630 if draft else 1080
scene.render.resolution_percentage=100
scene.render.image_settings.file_format='PNG'
scene.render.film_transparent=False
scene.view_settings.view_transform='AgX'
scene.view_settings.look='AgX - Medium High Contrast'
prefs=bpy.context.preferences.addons['cycles'].preferences
try:
    prefs.compute_device_type='METAL'
    prefs.refresh_devices()
    if '--cpu' not in args and any(d.type=='METAL' for d in prefs.devices):
        for dev in prefs.devices:dev.use=dev.type=='METAL'
        scene.cycles.device='GPU'
except (TypeError,RuntimeError):pass
print('Cycles device',scene.cycles.device,flush=True)

def xyz(v):return (v[0],-v[2],v[1])
def lin(color):
    def one(v):
        x=int(v,16)/255
        return x/12.92 if x<=.04045 else ((x+.055)/1.055)**2.4
    return tuple(one(color[k:k+2]) for k in [1,3,5])+(1.,)
mats={}
def material(name,color,rough=.5,metal=0.0):
    if name in mats:return name
    m=bpy.data.materials.new(name)
    m.use_nodes=True
    m.diffuse_color=lin(color)
    bs=m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value=lin(color)
    bs.inputs['Roughness'].default_value=rough
    bs.inputs['Metallic'].default_value=metal
    if name in ('light','led','amber','glow'):
        bs.inputs['Emission Color'].default_value=lin(color)
        bs.inputs['Emission Strength'].default_value=2.4 if name!='light' else 4.
    mats[name]=m
    return name
for name,color,rough,metal in [
  ('wood','#d5a479',.48,0),('oak','#e8c399',.45,0),('walnut','#74543e',.42,0),('floor','#cfac8b',.52,0),
  ('steel','#505659',.32,.63),('black','#202226',.5,.12),('graphite','#363c40',.38,.32),('aluminum','#b5b7b6',.29,.74),
  ('cream','#ede5d5',.68,0),('white','#f0f0ec',.65,0),('brass','#ab7744',.33,.74),
  ('leather','#6d4633',.47,0),('paper','#f7efdf',.84,0),('light','#ffecd1',.4,0),('led','#7bd899',.5,0),
  ('ceramic','#ece7d9',.23,0),('amber','#e99a4c',.34,0),('glow','#ffbb6a',.25,0),
  ('plaster','#d6d4ce',.87,0),('paint','#bbbdb6',.68,0),('trim','#444542',.38,.36),
  ('board','#454e4c',.88,0),('fabric','#747470',.88,0),('linen','#a3a199',.81,0),('rubber','#1b1a19',.77,0)]:
    material(name,color,rough,metal)
def spot(n):
    global zone
    zone=n
spot('shell')
geo={}
def group(m,baked=False):
    if m not in mats:material(m,m if m.startswith('#') else '#efe7d1')
    key=(zone,baked)
    if key not in geo:geo[key]=[[],[],[],[],[],[]]
    return geo[key]
def push(m,vs,fs,smooth=False,baked=False,tex=None):
    v,f,mi,sm,uv,names=group(m,baked)
    if m not in names:names.append(m)
    i=len(v);v.extend([xyz(a) for a in vs])
    for n,F in enumerate(fs):
        f.append([i+j for j in F]);mi.append(names.index(m));sm.append(smooth if isinstance(smooth,bool) else smooth[n])
        uv.extend(tex[n] if tex else [(0,0)]*len(F))
def box(x,y,z,w,h,d,m,b=0,rot=(0,0,0)):
    bm=bmesh.new()
    bmesh.ops.create_cube(bm,size=1)
    bmesh.ops.scale(bm,vec=(w,h,d),verts=bm.verts[:])
    if b>0:
        bmesh.ops.bevel(bm,geom=bm.edges[:],offset=min(b,min(w,h,d)*.445),segments=3 if b>.009 else 2,profile=.5,affect='EDGES')
    bm.verts.index_update();bm.normal_update()
    rotm=Euler(rot,'XYZ').to_matrix()
    pos=Vector((x,y,z));v=[pos+rotm@a.co for a in bm.verts]
    f=[];uv=[]
    for face in bm.faces:
        f.append([a.index for a in face.verts])
        axis=max(range(3),key=lambda k:abs(face.normal[k]))
        a,c=[(2,1),(0,2),(0,1)][axis]
        if m!='floor' and (w,h,d)[c]>(w,h,d)[a]:a,c=c,a
        scale=2.5 if m=='floor' else 1.38
        uv.append([((p.co[a]+x*.7+z*.49)/scale,(p.co[c]+z*.27+y)/scale) for p in face.verts])
    bm.free()
    use=sorted([w,h,d])[-2]>.11 and max(w,h,d)>.22 and m not in ('light','glow','led','amber') and zone not in ('rack','frame')
    push(m,v,f,False,use,uv)
def cyl(x,y,z,r,h,m,n=28,rt=None):
    rod((x,y-h/2,z),(x,y+h/2,z),r,m,n,rt)
def rod(a,b,r,m,n=12,rt=None):
    a,b=Vector(a),Vector(b)
    if (b-a).length<1e-7:return
    u=(b-a).normalized()
    v=u.orthogonal().normalized()
    o=u.cross(v)
    vs=[pt+rad*(cos(t*2*pi/n)*v+sin(t*2*pi/n)*o) for pt,rad in [(a,r),(b,r if rt==None else rt)] for t in range(n)]
    fs=[(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    push(m,vs,fs+[list(reversed(range(n))),list(range(n,2*n))],[True]*n+[False,False])
def ell(x,y,z,rx,ry,rz,m,rot=(0,0,0)):
    bm=bmesh.new()
    count=20 if max(rx,ry,rz)>.045 else 12
    bmesh.ops.create_uvsphere(bm,u_segments=count,v_segments=count//2,radius=1)
    bm.verts.index_update()
    transform=Euler(rot,'XYZ').to_matrix()@Matrix.Diagonal(Vector((rx,ry,rz)))
    push(m,[Vector((x,y,z))+transform@v.co for v in bm.verts],[[p.index for p in F.verts] for F in bm.faces],True)
    bm.free()
def wire(path,r,m):
    from mathutils.geometry import interpolate_bezier
    pts=list(map(Vector,path))
    for i in range(len(pts)-1):
        a,b=pts[i:i+2]
        t=(b-pts[max(0,i-1)])/6
        u=(pts[min(len(pts)-1,i+2)]-a)/6
        verts=interpolate_bezier(a,a+t,b-u,b,6)
        for start,end in zip(verts,verts[1:]):rod(start,end,r,m,8)
def flat(name,x,y,z,w,h):
    material(name,'#182c40' if name in ['monitor','terminal'] else '#ede3d4')
    push(name,[(x-w/2,y-h/2,z),(x+w/2,y-h/2,z),(x+w/2,y+h/2,z),(x-w/2,y+h/2,z)],[(0,1,2,3)],tex=[[(0,0),(1,0),(1,1),(0,1)]])
def place_lamp(name,p,look,energy,size,color,sun=False):
    l=bpy.data.lights.new(name,'SUN' if sun else 'AREA')
    l.energy=energy
    if sun:l.angle=size
    else:l.shape='DISK';l.size=size
    l.color=lin(color)[:3]
    ob=bpy.data.objects.new(name,l);scene.collection.objects.link(ob);ob.location=xyz(p)
    ob.rotation_euler=(Vector(xyz(look))-ob.location).to_track_quat('-Z','Y').to_euler()
    return ob
def load(name):
    src=SRC/name
    exec(compile(src.read_text(),str(src),'exec'),globals())
if '--person' in args:
    load('hand.py')
    load('person.py')
else:
    load('architecture.py')
    load('desk.py')
    load('objects.py')
    load('library.py')
    load('collectibles.py')
load('finish.py')
