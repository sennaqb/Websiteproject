# one customer, small: person.py <id> <avatar dir> [dir of another avatar whose body to use]
import bpy,sys,glob,gzip,base64,os,json
a=sys.argv[sys.argv.index('--')+1:];name,src=a[:2];other=a[2] if len(a)>2 else None
KEEP={'AA_VI_10_aa':'aa','AA_VI_11_E':'ee','AA_VI_13_O':'oh','AA_VI_14_U':'ou','AA_VI_01_PP':'pp','AU_45_Blink':'blink','AU_12_LipCornerPuller':'smile','AK_03_BrowInnerUp':'browUp','AU_04_BrowLowerer':'browDown','AU_15_LipCornerDepressor':'frown'}
bpy.ops.wm.read_factory_settings(use_empty=True)
def load(d):
    old=set(bpy.data.objects);bpy.ops.import_scene.fbx(filepath=glob.glob(d+'/Export/*_facial.fbx')[0],use_anim=False);new=[o for o in bpy.data.objects if o not in old]
    arm=[o for o in new if o.type=='ARMATURE'][0];ms=[o for o in new if o.type=='MESH'];me=max(ms,key=lambda o:len(o.data.polygons))
    for o in new:
        if o not in(arm,me):bpy.data.objects.remove(o)
    kb=me.data.shape_keys.key_blocks
    for k in list(kb):
        if k.name in KEEP:k.name=KEEP[k.name];k.value=0
        elif k!=kb[0]:me.shape_key_remove(k)
    bpy.ops.object.select_all(action='DESELECT');bpy.context.view_layer.objects.active=me;me.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.separate(type='MATERIAL');bpy.ops.object.mode_set(mode='OBJECT')
    P={}
    for o in list(bpy.context.selected_objects):
        part=o.data.materials[o.data.polygons[0].material_index].name.split('.')[0].split('_')[-1];P[part]=o
    return arm,P
arm,P=load(src)
if other:
    arm2,Q=load(other);b=Q['body'];mw=b.matrix_world.copy()
    for k,o in Q.items():
        if k!='body':bpy.data.objects.remove(o)
    bpy.data.objects.remove(P['body']);P['body']=b;b.parent=arm;b.matrix_world=mw
    for m in b.modifiers:
        if m.type=='ARMATURE':m.object=arm
    bpy.data.objects.remove(arm2)
for part,o in P.items():
    m=bpy.data.materials.new(part);o.data.materials.clear();o.data.materials.append(m);o.name=o.data.name=part
    for p in o.data.polygons:p.material_index=0
    if part=='body' or part=='opacity':o.shape_key_clear()
h=P['head'];uv=h.data.uv_layers.active.data;co=[None]*len(h.data.vertices)
for l in h.data.loops:co[l.vertex_index]=uv[l.index].uv
mk={}
for b in('LMouthCorner','RMouthCorner','MUpperLip','MBottomLip','LEye','REye'):
    p=arm.matrix_world@arm.data.bones['Bip01 '+b].head_local;v=min(h.data.vertices,key=lambda v:(h.matrix_world@v.co-p).length);mk[b]=[round(x,4) for x in co[v.index]]
json.dump(mk,open(f'out/p/{name}.json','w'))
f=f'out/p/{name}.glb';bpy.ops.object.select_all(action='DESELECT')
bpy.ops.export_scene.gltf(filepath=f,export_format='GLB',export_animations=False,export_morph_normal=False,export_try_sparse_sk=True,export_materials='EXPORT',export_image_format='NONE',export_yup=True,export_all_influences=False,export_influence_nb=4)
raw=open(f,'rb').read();open(f'out/p/{name}.txt','wb').write(base64.b64encode(gzip.compress(raw,9)));os.remove(f)
print('OK',name,{k:len(o.data.polygons) for k,o in P.items()},os.path.getsize(f'out/p/{name}.txt')//1024,'KB')
