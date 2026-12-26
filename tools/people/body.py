# one person: body.py <Name> <avatar dir>
import bpy,sys,os,glob,gzip,base64
name,src=sys.argv[-2:]
bpy.ops.wm.read_factory_settings(use_empty=True)
bpy.ops.import_scene.fbx(filepath=glob.glob(src+'/Export/*_facial.fbx')[0],use_anim=False)
arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0];me=[o for o in bpy.data.objects if o.type=='MESH'][0]
for o in list(bpy.data.objects):
    if o not in(arm,me):bpy.data.objects.remove(o)
KEEP={'AA_VI_10_aa':'aa','AA_VI_11_E':'ee','AA_VI_13_O':'oh','AA_VI_14_U':'ou','AA_VI_01_PP':'pp','AA_VI_02_FF':'ff','AU_45_Blink':'blink','AU_12_LipCornerPuller':'smile','AK_03_BrowInnerUp':'browUp','AU_04_BrowLowerer':'browDown','AU_15_LipCornerDepressor':'frown','AK_25_JawOpen':'jaw','AU_05_UpperLidRaiser':'wide','AU_44_Squint':'squint'}
bpy.context.view_layer.objects.active=me;me.select_set(True)
kb=me.data.shape_keys.key_blocks
miss=[k for k in KEEP if k not in kb]
for k in list(kb):
    if k.name in KEEP:k.name=KEEP[k.name];k.value=0
    elif k!=kb[0]:me.shape_key_remove(k)
bpy.ops.object.mode_set(mode='EDIT');bpy.ops.mesh.select_all(action='SELECT');bpy.ops.mesh.separate(type='MATERIAL');bpy.ops.object.mode_set(mode='OBJECT')
info=[]
for o in [o for o in bpy.data.objects if o.type=='MESH']:
    part=o.data.materials[0].name.split('_')[-1] if len(o.data.materials)==1 else o.data.materials[o.data.polygons[0].material_index].name.split('_')[-1]
    m=bpy.data.materials.new(part);o.data.materials.clear();o.data.materials.append(m);o.name=part;o.data.name=part
    if part=='body':o.shape_key_clear()
    for p in o.data.polygons:p.material_index=0
    v=[o.matrix_world@x.co for x in o.data.vertices];info.append((part,len(o.data.polygons),[round(min(c),2) for c in zip(*v)],[round(max(c),2) for c in zip(*v)]))
bpy.ops.object.select_all(action='DESELECT')
f=f'out/{name}.glb'
bpy.ops.export_scene.gltf(filepath=f,export_format='GLB',export_animations=False,export_morph_normal=False,export_try_sparse_sk=True,export_materials='EXPORT',export_image_format='NONE',export_yup=True,export_all_influences=False,export_influence_nb=4)
raw=open(f,'rb').read();open(f'out/{name}.txt','wb').write(base64.b64encode(gzip.compress(raw,9)))
print('OK',name,'missing',miss,info,len(raw)//1024,'KB ->',os.path.getsize(f'out/{name}.txt')//1024)
