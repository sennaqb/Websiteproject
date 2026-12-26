# carbuild.py <name>: one open-licensed car body -> small GLB with named parts, wheels on the ground, nose at +z, plus meta
import bpy,bmesh,sys,os,json,math,gzip,base64,re
import numpy as np
from mathutils import Vector,Matrix
from mathutils.bvhtree import BVHTree
V=os.environ.get('CHRONO','/home/user/projectchrono/chrono')+'/data/vehicle/'
I='interior';T='trim'
CARS={
 'jeep':dict(f='jeep/JeepCherokee.obj',L=4.24,ax=(-.04,-2.77),wz=.02,r=.355,tr=.675,wheel='jeep',hi=1,mats={1:'paint',2:T,14:'under',8:I,0:'steel',6:'under',15:'glass',5:T,3:T,16:'glass',4:'badge',17:'head',10:'tail',7:'chrome',9:'amber',12:'amber',13:'head',11:'tail'},bump=(.42,.36),bmat=('steel','trim')),
 'fast':dict(f='sedan/sedan_chassis_vis.obj',L=4.55,ax=(1.35,-1.385),wz=.215,r=.325,tr=.78,wheel='sedan',hi=.5,mats={1:'paint',2:T,3:I,9:I,10:I,11:I,12:I,4:'glass',5:T,6:'chrome',7:'head',8:'tail'},bump=(1.98,.47),bmat=('paint',)),
 'audi':dict(f='audi/audi_chassis_grey.obj',L=4.8,ax=(1.4412,-1.4803),wz=.15,r=.35,tr=.83,wheel='sedan',hi=.95,uv=True,mats=dict(phong1SG='tpaint',phong2SG='chrome'),bump=(1.98,.42),bmat=('tpaint','chrome')),
 'patrol':dict(f='Nissan_Patrol/suv_chassis_white.obj',L=4.95,ax=(.045,-3.3),wz=.1,r=.4,tr=.8,wheel='jeep',hi=.9,uv=True,mats=dict(lambert5SG='tpaint',lambert6SG=T,lambert8SG=None,lambert7SG='rubber',lambert2SG='head',lambert3SG='amber',lambert4SG='tail'),bump=(.62,.5),bmat=('tpaint','trim','head','amber')),
 'pickup':dict(f='dae',L=5.3,wheel='jeep',hi=1,uv=True,r=.4,mats=dict(Pickup='tpaint',Pickup_Wheels=None),bump=None),
 'hatch':dict(f='hatch',L=3.98,wheel='sedan',hi=1,uv=True,r=.3,mats=dict(Hatchback='tpaint',Wheels3=None),bump=None),
}
name=sys.argv[-1];C=CARS[name]
bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene
def objs():return [o for o in bpy.data.objects if o.type=='MESH']
def dae(p):
    import xml.etree.ElementTree as ET
    r=ET.parse(p).getroot();q=lambda s:'{http://www.collada.org/2005/11/COLLADASchema}'+s
    src={s.get('id'):np.array(s.find(q('float_array')).text.split(),float) for s in r.iter(q('source')) if s.find(q('float_array')) is not None}
    P=next(v for k,v in src.items() if k.endswith('positions')).reshape(-1,3);uvk=next(k for k in src if k.endswith('map1'));st=int(next(a for s in r.iter(q('source')) if s.get('id')==uvk for a in s.iter(q('accessor'))).get('stride'));U=src[uvk].reshape(-1,st)
    m=np.eye(4);n=[x for x in r.iter(q('node')) if x.get('name')=='Truck'][0]
    for e in n:
        v=np.array((e.text or '').split(),float) if e.tag in(q('matrix'),q('translate'),q('rotate'),q('scale')) else None
        if v is None:continue
        if e.tag==q('matrix'):m=m@v.reshape(4,4)
        elif e.tag==q('translate'):t=np.eye(4);t[:3,3]=v;m=m@t
        elif e.tag==q('rotate'):m=m@np.array(Matrix.Rotation(math.radians(v[3]),4,Vector(v[:3])))
        else:m=m@np.diag([*v,1])
    P=(np.c_[P,np.ones(len(P))]@m.T)[:,:3]*.0254;out=[]
    for t in r.iter(q('triangles')):
        ix=np.array(t.find(q('p')).text.split(),int).reshape(-1,3,len(t.findall(q('input'))))
        me=bpy.data.meshes.new(t.get('material'));me.from_pydata(P.tolist(),[],ix[:,:,0].tolist());l=me.uv_layers.new(name='UVMap').data;u=U[ix[:,:,2].reshape(-1)][:,:2]
        for i in range(len(l)):l[i].uv=u[i]
        o=bpy.data.objects.new(me.name,me);sc.collection.objects.link(o);me.materials.append(bpy.data.materials.new(t.get('material')))
if C['f']=='dae':dae('fuel/Pickup/meshes/pickup.dae')
elif C['f']=='hatch':
    bpy.ops.wm.obj_import(filepath='fuel/hatchback_1/meshes/hatchback.obj',forward_axis='Y',up_axis='Z')
    for q in objs():q.data.transform(Matrix.Scale(.0254,4)@q.matrix_world);q.matrix_world=Matrix()
else:bpy.ops.wm.obj_import(filepath=V+C['f'],forward_axis='Y',up_axis='Z')
bpy.ops.object.select_all(action='SELECT');bpy.context.view_layer.objects.active=objs()[0]
if len(objs())>1:bpy.ops.object.join()
o=objs()[0];o.data.transform(o.matrix_world);o.matrix_world=Matrix();me=o.data
# names
def canon(n):
    if n in C['mats']:return C['mats'][n]
    d=re.search(r'(\d+)$',n);return C['mats'].get(int(d[1]) if d else None)
nm=[canon(m.name) for m in me.materials]
if name in('pickup','hatch'):   # measure the wheels, then drop them for real ones
    pts=np.array([v.co for v in me.vertices]);wi=[i for i,m in enumerate(me.materials) if 'Wheel' in m.name][0];w=np.array([me.vertices[i].co for p in me.polygons if p.material_index==wi for i in p.vertices])
    print('pickup bbox',pts.min(0).round(2),pts.max(0).round(2),'wheels',w.min(0).round(2),w.max(0).round(2));lx=int(np.argmax(np.ptp(pts,axis=0)))
    if lx==1:o.data.transform(Matrix.Rotation(math.radians(-90 if name=='pickup' else 90),4,'Z'));pts=np.array([v.co for v in me.vertices]);w=np.array([me.vertices[i].co for p in me.polygons if p.material_index==wi for i in p.vertices])
    fr=w[w[:,0]>w[:,0].mean()];re_=w[w[:,0]<=w[:,0].mean()];C['ax']=(float((fr[:,0].min()+fr[:,0].max())/2),float((re_[:,0].min()+re_[:,0].max())/2));C['r']=float(np.ptp(fr[:,2])/2);C['wz']=float((fr[:,2].min()+fr[:,2].max())/2);C['tr']=float(np.abs(w[:,1]).max()-(.13 if name=='pickup' else .15));print('wheels',C['ax'],C['r'],C['wz'],C['tr'])
bm=bmesh.new();bm.from_mesh(me)
for f in bm.faces:
    c=f.calc_center_median();n=nm[f.material_index]
    if name=='audi' and n=='chrome' and not(c.x>1.75 or c.x<-2.1):n=None   # cabin parts sit behind opaque painted glass
    if name=='jeep' and n=='badge' and not((c.x>.3 and c.z>.5 and abs(c.y)<.3) or (abs(c.y)>.8 and c.z>.4)):n=T
    f.tag=n is None
bmesh.ops.delete(bm,geom=[f for f in bm.faces if f.tag],context='FACES')
bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.0006)
bm.to_mesh(me);bm.free()
order=sorted({x for x in nm if x}|({T} if name=='jeep' else set()));idx={n:i for i,n in enumerate(order)};old=[nm[p.material_index] for p in me.polygons]
if name=='jeep':
    for i,p in enumerate(me.polygons):
        c=p.center
        if old[i]=='badge' and not((c.x>.3 and c.z>.5 and abs(c.y)<.3) or (abs(c.y)>.8 and c.z>.4)):old[i]=T
me.materials.clear()
for n in order:me.materials.append(bpy.data.materials.get('c_'+n) or bpy.data.materials.new('c_'+n))
for i,p in enumerate(me.polygons):p.material_index=idx[old[i]]
# into game space: centred, wheels on the ground, nose to -Y (glTF +z)
pts=np.array([v.co for v in me.vertices]);x0,x1=np.percentile(pts[:,0],[.02,99.98]);k=C['L']/(x1-x0);cx=(x0+x1)/2
M=Matrix.Rotation(math.radians(-90),4,'Z')@Matrix.Scale(k,4)@Matrix.Translation((-cx,0,-(C['wz']-C['r']/k)));me.transform(M)
wheels=[(sy*C['tr']*k,(ax-cx)*k) for ax in C['ax'] for sy in(1,-1)]   # game x, z
def part(src,keep,nn):
    m2=src.copy();b=bmesh.new();b.from_mesh(m2);bmesh.ops.delete(b,geom=[f for f in b.faces if not keep(f)],context='FACES');b.to_mesh(m2);b.free();q=bpy.data.objects.new(nn,m2);sc.collection.objects.link(q);return q
bump=C['bump'];isb=lambda f:False
if bump:
    fx,bz=(bump[0]-cx)*k,(bump[1]-(C['wz']-C['r']/k))*k;isb=lambda f:(lambda c:-c.y>fx and c.z<bz)(f.calc_center_median()) and order[f.material_index] in C['bmat']
body=part(me,lambda f:not isb(f),'body');bp=part(me,isb,'bumper') if bump else None;bpy.data.objects.remove(o)
# split by material, then thin out
def split(ob):
    bpy.ops.object.select_all(action='DESELECT');ob.select_set(True);bpy.context.view_layer.objects.active=ob;bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.separate(type='MATERIAL');bpy.ops.object.mode_set(mode='OBJECT');return list(bpy.context.selected_objects)
def thin(q,r,ang=38):
    bpy.context.view_layer.objects.active=q
    if r<.99:d=q.modifiers.new('d','DECIMATE');d.ratio=r;d.use_collapse_triangulate=True;bpy.ops.object.modifier_apply(modifier='d')
    q.data.shade_smooth();q.data.set_sharp_from_angle(angle=math.radians(ang))
base=C['hi'];parts=[]
for ob,pre in((body,''),(bp,'bumper_')):
    if not ob:continue
    for q in split(ob):
        n=q.data.materials[q.data.polygons[0].material_index].name[2:] if len(q.data.polygons) else None
        if not n:bpy.data.objects.remove(q);continue
        m=bpy.data.materials['c_'+n];q.data.materials.clear();q.data.materials.append(m)
        for p in q.data.polygons:p.material_index=0
        t=len(q.data.polygons);cap={'interior':2200,'under':600,'badge':900,'trim':4200,'chrome':1800,'steel':1500,'lens':900,'head':900,'tail':700,'amber':200,'rubber':700,'glass':1000}.get(n,14000)
        r=min(1,(base if n in('paint','tpaint') else 1),cap/t);lo=None
        if not(n in('badge','lens') or pre):
            lo=q.copy();lo.data=q.data.copy();sc.collection.objects.link(lo);thin(lo,min(1,r,{'paint':2600,'tpaint':2600,'interior':250,'glass':250}.get(n,350)/t),50);lo.name='lo_'+n
        thin(q,r);q.name=pre+n;parts.append(q)
        if not C.get('uv'):
            for x in(q,lo):
                if x:
                    while x.data.uv_layers:x.data.uv_layers.remove(x.data.uv_layers[0])
        print('  part',q.name,t,'->',len(q.data.polygons),'lo',len(lo.data.polygons) if lo else '-')
# anchors: price paper on the windshield, roof, plates
allb=bmesh.new()
for q in parts:allb.from_mesh(q.data)
tree=BVHTree.FromBMesh(allb);H=max(v.co.z for v in allb.verts);yf=min(v.co.y for v in allb.verts);yb=max(v.co.y for v in allb.verts)
def ray(p,d):h=tree.ray_cast(Vector(p),Vector(d).normalized());return h
best=None
for z in np.arange(H*.95,H*.45,-.02):   # lowest and highest sloped glass on the way down the nose
    h=ray((.32,yf-1,z),(0,1,0))
    if h[0] is not None and .25<abs(h[1].z)<.93 and h[0].z>H*.62:best=(best or [])+[(h[0],h[1])]
wp,wn=best[len(best)//2];wn=wn if wn.y<0 else -wn
gl=lambda v:[round(v.x,4),round(v.z,4),round(-v.y,4)]
roof=ray((0,(yf+yb)/2+.1,H+1),(0,0,-1))[0];zb=[(ray((0,yb+1,z),(0,-1,0))[0],z) for z in((.98,) if name=='patrol' else (.62,.7,.55,.8))];zb=[a for a,_ in zb if a is not None][0]
meta=dict(wheels=[[round(a,4),round(b,4)] for a,b in wheels],r=C['r'] if name not in('pickup','hatch') else round(C['r']*k,4),wheel=C['wheel'],L=C['L'],W=round(max(abs(v.co.x) for v in allb.verts)*2,3),H=round(H,3),paper=[gl(wp),gl(wn)],roof=gl(roof),back=gl(zb),front=round(-yf,3))
print(name,json.dumps(meta))
# wheel models (shared)
def wheelset(kind):
    fs={'sedan':('sedan/sedan_rim.obj','sedan/sedan_tire.obj'),'jeep':('jeep/Cherokee_Wheel.obj','jeep/Cherokee_Tire.obj')}[kind]
    for i,f in enumerate(fs):
        a=set(bpy.data.objects);bpy.ops.wm.obj_import(filepath=V+f,forward_axis='Y',up_axis='Z');n=[x for x in bpy.data.objects if x not in a];bpy.ops.object.select_all(action='DESELECT');[x.select_set(True) for x in n];bpy.context.view_layer.objects.active=n[0]
        if len(n)>1:bpy.ops.object.join()
        q=bpy.context.view_layer.objects.active;q.data.transform(q.matrix_world);q.matrix_world=Matrix();q.data.materials.clear();m='rubber' if i else 'rim';q.data.materials.append(bpy.data.materials.get('c_'+m) or bpy.data.materials.new('c_'+m))
        for p in q.data.polygons:p.material_index=0
        while q.data.uv_layers:q.data.uv_layers.remove(q.data.uv_layers[0])
        p=np.array([v.co for v in q.data.vertices]);print('  wheel',f,p.min(0).round(3),p.max(0).round(3),len(q.data.polygons))
        yield q,p,m
R=None;ws=list(wheelset(C['wheel']));R=max(np.abs(p[:,2]).max() for q,p,m in ws)
for q,p,m in ws:
    q.data.transform(Matrix.Rotation(math.radians(-90),4,'Z')@Matrix.Scale(1/R,4));t=len(q.data.polygons)
    lo=q.copy();lo.data=q.data.copy();sc.collection.objects.link(lo);thin(lo,min(1,130/t),60);lo.name='lowheel_'+m;thin(q,min(1,(900 if m=='rim' else 600)/t),35);q.name='wheel_'+m
for q in objs():q.data.name=q.name
f=f'out/{name}.glb';bpy.ops.export_scene.gltf(filepath=f,export_format='GLB',export_animations=False,export_materials='EXPORT',export_image_format='NONE',export_yup=True,export_extras=False)
raw=open(f,'rb').read();open(f'out/{name}.txt','wb').write(base64.b64encode(gzip.compress(raw,9)));json.dump(meta,open(f'out/{name}.json','w'));print('OK',name,'tris',sum(len(q.data.polygons) for q in objs()),len(raw)//1024,'KB ->',os.path.getsize(f'out/{name}.txt')//1024)
