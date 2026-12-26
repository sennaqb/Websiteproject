import bpy,bmesh,glob,gzip,base64,os,numpy as np,math
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
KEEP={'AA_VI_10_aa':'aa','AA_VI_11_E':'ee','AA_VI_13_O':'oh','AA_VI_14_U':'ou','AA_VI_01_PP':'pp','AA_VI_02_FF':'ff','AU_45_Blink':'blink','AU_12_LipCornerPuller':'smile','AK_03_BrowInnerUp':'browUp','AU_04_BrowLowerer':'browDown','AU_15_LipCornerDepressor':'frown','AK_25_JawOpen':'jaw','AU_05_UpperLidRaiser':'wide','AU_44_Squint':'squint'}
A='rb/Avatars/Professions/'
bpy.ops.wm.read_factory_settings(use_empty=True)
def imp(d,part):
    old=set(bpy.data.objects);bpy.ops.import_scene.fbx(filepath=glob.glob(os.path.abspath(A+d)+'/Export/*_facial.fbx')[0],use_anim=False)
    new=[o for o in bpy.data.objects if o not in old];arm=[o for o in new if o.type=='ARMATURE'][0];me=[o for o in new if o.type=='MESH'][0]
    bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.objects.active=me;me.select_set(True)
    kb=me.data.shape_keys.key_blocks
    for k in list(kb):
        if k.name in KEEP:k.name=KEEP[k.name];k.value=0
        elif k!=kb[0]:me.shape_key_remove(k)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.separate(type='MATERIAL');bpy.ops.object.mode_set(mode='OBJECT')
    keep=None
    for o in [o for o in bpy.data.objects if o not in old and o.type=='MESH']:
        nm=o.data.materials[o.data.polygons[0].material_index].name
        if ('_'+part) in nm:keep=o
        else:bpy.data.objects.remove(o)
    return arm,keep
arm,body=imp('Business_Male_06','body');arm2,head=imp('Police_Male_07','head')
W=lambda a,b:(a.matrix_world@a.data.bones[b].matrix_local).translation
# head onto the other neck
off=W(arm,'Bip01 Neck').lerp(W(arm,'Bip01 Head'),.5)-W(arm2,'Bip01 Neck').lerp(W(arm2,'Bip01 Head'),.5);print('head offset',[round(x,4) for x in off])
def world(o):
    M=o.matrix_world.copy();bpy.context.view_layer.update()
    if o.data.shape_keys:
        for k in o.data.shape_keys.key_blocks:
            for p in k.data:p.co=M@p.co
    for v in o.data.vertices:v.co=M@v.co
    o.parent=None;o.matrix_world=Matrix()
mw_b=body.matrix_world.copy()
eL,eR=W(arm2,'Bip01 LEye')+off,W(arm2,'Bip01 REye')+off;hb=W(arm,'Bip01 Head')
world(body);world(head)
if head.data.shape_keys:
    for k in head.data.shape_keys.key_blocks:
        for p in k.data:p.co=p.co+off
for v in head.data.vertices:v.co=v.co+off
body.shape_key_clear();bpy.data.objects.remove(arm2)
# broad build: widen the trunk, leave the arms where they attach
names={g.index:g.name for g in body.vertex_groups}
for v in body.data.vertices:
    w=sum(g.weight for g in v.groups if names[g.group].endswith(('Pelvis','Spine','Spine1','Spine2')));y=v.co.z
    if w>0 and y>.8:
        b=math.exp(-((y-1.12)/.2)**2);v.co.x*=1+w*(.045+.05*b);v.co.y=(v.co.y+.01)*(1+w*(.04+.13*b))-.01-w*b*.008*(v.co.y<0)
mats={}
def mat(o,n):
    m=mats.setdefault(n,bpy.data.materials.new(n));o.data.materials.clear();o.data.materials.append(m);o.name=o.data.name=n
    for p in o.data.polygons:p.material_index=0
mat(body,'body');mat(head,'head')
bm=bmesh.new();bm.from_mesh(body.data);tree=BVHTree.FromBMesh(bm);bm.free()
kd=KDTree(len(body.data.vertices));[kd.insert(v.co,i) for i,v in enumerate(body.data.vertices)];kd.balance()
def make(name,verts,faces,uvs,wt):
    me=bpy.data.meshes.new(name);me.from_pydata(verts,[],faces);o=bpy.data.objects.new(name,me);bpy.context.scene.collection.objects.link(o)
    if uvs:
        l=me.uv_layers.new(name='UVMap');[setattr(l.data[li],'uv',uvs[me.loops[li].vertex_index]) for li in range(len(me.loops))]
    for i,v in enumerate(verts):
        for b,w in wt(Vector(v)).items():
            g=o.vertex_groups.get(b) or o.vertex_groups.new(name=b);g.add([i],w,'REPLACE')
    for p in me.polygons:p.use_smooth=True
    mat(o,name);return o
def near(v):
    d={}
    for co,i,r in kd.find_n(v,6):
        for g in body.data.vertices[i].groups:
            n=names[g.group]
            if 'Arm' in n or 'Clavicle' in n:continue
            d[n]=d.get(n,0)+g.weight/(r+.004)
    t=sorted(d.items(),key=lambda x:-x[1])[:4];s=sum(x[1] for x in t);return {a:b/s for a,b in t}
def front(x,z):
    h=tree.ray_cast(Vector((x,-.6,z)),Vector((0,1,0)));return h[0].y if h[0] else None
# tie: hangs down the shirt front, bridging folds
top,bot=1.485,1.035;ROW,COL=46,9;rows=[]
prof=[]
for r in range(ROW):
    t=r/(ROW-1);z=top-(top-bot)*t;half=.017+.026*min(1,t/.75)
    ys=[front(x,z) for x in np.linspace(-half,half,7)];ys=[y for y in ys if y is not None];prof.append(min(ys) if ys else None)
for r in range(ROW):
    if prof[r] is None:prof[r]=next(p for p in prof if p is not None)
prof=np.array(prof);print('tie profile',prof[::9].round(3))
hull=prof.copy()   # cloth spans hollows: running convex hull of the profile
for r in range(ROW):
    for a in range(max(0,r-9),r+1):
        for b in range(r,min(ROW,r+10)):
            if b>a:hull[r]=min(hull[r],prof[a]+(prof[b]-prof[a])*(r-a)/(b-a))
hull=np.convolve(np.pad(hull,2,mode='edge'),np.ones(5)/5,'valid')
V=[];F=[];U=[]
for r in range(ROW):
    t=r/(ROW-1);half=.0165+.0265*min(1,t/.72);z=top-(top-bot)*t
    for c in range(COL):
        s=c/(COL-1)*2-1;zz=z
        if t>.93:pass
        x=s*half;tip=max(0,(t-.9)/.1);x=x*(1-tip*.0);zz=z-(1-abs(s))*.04*(1 if r==ROW-1 else 0)
        V.append((x,hull[r]-.0055-.0035*(1-s*s),zz));U.append((.5+x/.1,1-(top-zz)/.55))
for r in range(ROW-1):
    for c in range(COL-1):a=r*COL+c;F.append((a,a+COL,a+COL+1,a+1))
# knot
kz=1.492;ky=(front(0,1.47) or hull[0]);n0=len(V)
for i,(dz,w,d) in enumerate([(.012,.021,.004),(.008,.0225,.012),(-.006,.021,.0155),(-.022,.0175,.0145),(-.033,.0155,.0085)]):
    for c in range(COL):
        s=c/(COL-1)*2-1;x=s*w;V.append((x,ky-.004-d*math.sqrt(max(0,1-s*s*.92)),kz+dz));U.append((.5+x/.1+.13,.97+dz*2))
for r in range(4):
    for c in range(COL-1):a=n0+r*COL+c;F.append((a,a+COL,a+COL+1,a+1))
make('tie',V,F,U,near)
# gold bar across the tie
bz=1.30;by=hull[int((top-bz)/(top-bot)*(ROW-1))]-.0115;R=Matrix.Rotation(math.radians(-14),3,'Y');V=[];F=[(0,1,3,2),(4,6,7,5),(0,4,5,1),(2,3,7,6),(0,2,6,4),(1,5,7,3)]
for x in(-.029,.029):
    for y in(-.0022,.003):
        for z in(-.0032,.0032):V.append(tuple(R@Vector((x,y,z))+Vector((.001,by,bz))))
o=make('gold',V,F,None,near)
bpy.context.view_layer.objects.active=o
# bracelet on the right wrist
rh,rf=W(arm,'Bip01 R Hand'),W(arm,'Bip01 R Forearm');ax=(rh-rf).normalized();ctr=rh+ax*.012;q=Vector((0,0,1)).rotation_difference(ax);V=[];F=[];N=40
hits=[]
for i in range(N):
    a=i/N*2*math.pi;d=q@Vector((math.cos(a),math.sin(a),0));h=tree.ray_cast(ctr+d*.12,-d,.12);hits.append((h[0]-ctr).length if h[0] else .03)
hits=np.convolve(np.r_[hits[-2:],hits,hits[:2]],np.ones(5)/5,'valid');print('wrist',hits.min().round(3),hits.max().round(3))
for i in range(N):
    a=i/N*2*math.pi;d=q@Vector((math.cos(a),math.sin(a),0))
    for k in range(6):b=k/6*2*math.pi;V.append(tuple(ctr+d*(hits[i]+.003+.0022*math.cos(b))+ax*.0026*math.sin(b)))
for i in range(N):
    for k in range(6):F.append((i*6+k,i*6+(k+1)%6,((i+1)%N)*6+(k+1)%6,((i+1)%N)*6+k))
make('bracelet',V,F,None,lambda v:{'Bip01 R Hand':1.0})
# ---- glasses: clear acetate, rounded square ----
hbm=bmesh.new();hbm.from_mesh(head.data);ht=BVHTree.FromBMesh(hbm);hbm.free()
mid=(eL+eR)/2;ipd=abs(eL.x-eR.x);br=ht.ray_cast(Vector((mid.x,-.6,mid.z)),Vector((0,1,0)))[0];lid=ht.ray_cast(Vector((eL.x,-.6,eL.z)),Vector((0,1,0)))[0]
fy=min(br.y-.001,lid.y-.013);print('eyes',[round(x,3) for x in eL],'ipd',round(ipd,3),'bridge y',round(br.y,3),'lid',round(lid.y,3),'frame',round(fy,3))
def tube(path,rx,ry,closed,seg=8):
    V=[];F=[];n=len(path)
    for i,p in enumerate(path):
        p=Vector(p);a=Vector(path[(i-1)%n] if closed or i else path[0]);b=Vector(path[(i+1)%n] if closed or i<n-1 else path[-1]);t=(b-a).normalized();s=t.cross(Vector((0,1,0)) if abs(t.y)<.9 else Vector((0,0,1))).normalized();u=s.cross(t)
        for k in range(seg):c=k/seg*2*math.pi;V.append(tuple(p+s*rx*math.cos(c)+u*ry*math.sin(c)))
    for i in range(n if closed else n-1):
        for k in range(seg):F.append((i*seg+k,i*seg+(k+1)%seg,((i+1)%n)*seg+(k+1)%seg,((i+1)%n)*seg+k))
    return V,F
GV,GF=[],[]
def add(r):
    n=len(GV);GV.extend(r[0]);GF.extend([tuple(i+n for i in f) for f in r[1]])
LV,LF=[],[]
hw,hh=.0265,.0205;wrap=lambda x:fy+(abs(x-mid.x)/.07)**2*.012
for sx in(-1,1):
    cx=mid.x+sx*.0335;P=[]
    for i in range(48):
        a=i/48*2*math.pi;c,s=math.cos(a),math.sin(a);e=.5;x=math.copysign(abs(c)**e,c)*hw;z=math.copysign(abs(s)**e,s)*hh;x*=1+.05*(z/hh);xx=cx+x;P.append((xx,wrap(xx),mid.z-.003+z))
    add(tube(P,.0019,.0021,True));n=len(LV);LV+= [(cx,wrap(cx),mid.z-.003)]+P;LF+=[(n,n+1+i,n+1+(i+1)%48) for i in range(48)]
    x0=cx+sx*hw*1.04;ear=ht.ray_cast(Vector((mid.x+sx*.3,mid.y+.10,mid.z+.004)),Vector((-sx,0,0)))[0];ex=ear.x+sx*.003 if ear else mid.x+sx*.078
    add(tube([(x0,wrap(x0),mid.z+.010),(x0+sx*.004,wrap(x0)+.004,mid.z+.010),((x0+ex)/2+sx*.003,mid.y+.045,mid.z+.009),(ex,mid.y+.10,mid.z+.005),(ex-sx*.002,mid.y+.125,mid.z-.012)],.0022,.0014,False))
add(tube([(mid.x-.0085,wrap(0),mid.z+.0045),(mid.x-.004,wrap(0)-.001,mid.z+.0075),(mid.x+.004,wrap(0)-.001,mid.z+.0075),(mid.x+.0085,wrap(0),mid.z+.0045)],.0022,.002,False))
hd=lambda v:{'Bip01 Head':1.0}
make('frame',GV,GF,None,hd);make('lens',LV,LF,None,hd)
# ---- beard: skin patch with a length per point; the game grows it into layered hair ----
from PIL import Image,ImageDraw,ImageFilter
Z=900;m=Image.new('L',(Z,Z),0);d=ImageDraw.Draw(m)
d.polygon([(272,235),(258,330),(262,385),(285,432),(335,470),(400,495),(450,502),(500,495),(565,470),(615,432),(638,385),(642,330),(628,235),(612,250),(604,322),(575,352),(530,356),(500,334),(478,324),(452,331),(424,324),(400,334),(370,356),(325,352),(296,322),(288,250)],fill=255)
d.ellipse((402,349,494,383),fill=0);m=m.filter(ImageFilter.GaussianBlur(5));m.save('beardmask.png');MM=np.asarray(m,float)/255
bpy.ops.object.select_all(action='DESELECT');head.select_set(True);bpy.context.view_layer.objects.active=head;bpy.ops.object.duplicate();beard=bpy.context.active_object
bm=bmesh.new();bm.from_mesh(beard.data);uv=bm.loops.layers.uv.active
samp=lambda u,v:MM[min(Z-1,max(0,int((1-v)*Z))),min(Z-1,max(0,int(u*Z)))]
bad=[f for f in bm.faces if max(samp(*l[uv].uv) for l in f.loops)<.05 and samp(*(sum((l[uv].uv for l in f.loops),Vector((0,0)))/len(f.loops)))<.05]
bmesh.ops.delete(bm,geom=bad,context='FACES')
for _ in range(1):bmesh.ops.subdivide_edges(bm,edges=bm.edges[:],cuts=1,use_grid_fill=True,smooth=.3)
bmesh.ops.triangulate(bm,faces=bm.faces[:]);bm.to_mesh(beard.data);bm.free()
ca=beard.data.color_attributes.new(name='Color',type='FLOAT_COLOR',domain='POINT');uvl=beard.data.uv_layers.active.data;vu={}
for l in beard.data.loops:vu[l.vertex_index]=uvl[l.index].uv.copy()
st=lambda x:(lambda t:t*t*(3-2*t))(min(1,max(0,x)));mx=0
for i,uvv in vu.items():
    x,y=uvv.x*Z,(1-uvv.y)*Z;g=math.exp(-((x-450)/135)**2)
    L=.006+.034*st((y-368)/60)*g+.014*st((y-345)/60);L*=1-.55*st((y-450)/45);L*=.4+.6*samp(*uvv);mx=max(mx,L);ca.data[i].color=(L/.06,samp(*uvv),0,1)
print('beard verts',len(beard.data.vertices),'max len',round(mx,3))
beard.data.color_attributes.active_color=ca;mat(beard,'beard')
for o in [o for o in bpy.data.objects if o.type=='MESH']:
    for md in list(o.modifiers):o.modifiers.remove(md)
    md=o.modifiers.new('Armature','ARMATURE');md.object=arm;o.parent=arm;o.matrix_parent_inverse=arm.matrix_world.inverted()
f='out/miguel.glb'
bpy.ops.export_scene.gltf(filepath=f,export_format='GLB',export_animations=False,export_morph_normal=False,export_try_sparse_sk=True,export_materials='EXPORT',export_image_format='NONE',export_yup=True,export_vertex_color='ACTIVE',export_all_vertex_colors=True)
raw=open(f,'rb').read();open('out/miguel.txt','wb').write(base64.b64encode(gzip.compress(raw,9)));print('OK',len(raw)//1024,'KB ->',os.path.getsize('out/miguel.txt')//1024,[(o.name,len(o.data.vertices)) for o in bpy.data.objects if o.type=='MESH'])
