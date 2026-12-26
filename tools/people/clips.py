# clips.py <part i/n>: sample every clip into numpy
import bpy,sys,numpy as np,pickle,re
from mathutils import Matrix
i,n=map(int,sys.argv[-1].split('/'));out={}
C=Matrix.Rotation(-np.pi/2,4,'X')
for path in [l.strip() for l in open('../clips.txt')][i::n]:
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.fbx(filepath='rb'+path[6:])
    sc=bpy.context.scene;arm=[o for o in bpy.data.objects if o.type=='ARMATURE'][0];act=arm.animation_data.action
    a,b=map(int,act.frame_range);N=b-a+1;fps=30;step=1 if N<100 else 2
    bones=[p for p in arm.pose.bones if 'Nub' not in p.name and re.search(r'Pelvis|Spine|Neck|Head|Clavicle|Arm|arm|Hand|Finger|Thigh|Calf|Foot|Toe',p.name)]
    Q=[];P=[]
    for f in range(a,b+1,step):
        sc.frame_set(f);row=[]
        for p in bones:
            if p.parent is None:
                M=C@arm.matrix_world@p.matrix;P.append(tuple(M.translation));q=M.to_quaternion()
            else:q=(p.parent.matrix.inverted()@p.matrix).to_quaternion()
            row.append((q.x,q.y,q.z,q.w))
        Q.append(row)
    Q=np.array(Q);P=np.array(P)
    for k in range(1,len(Q)):Q[k]*=np.where((Q[k]*Q[k-1]).sum(-1,keepdims=True)<0,-1,1)
    gap=np.degrees(2*np.arccos(np.clip(np.abs((Q[0]*Q[-1]).sum(-1)),0,1))).max()
    nm=re.sub(r'\.max\.fbx','',path.split('/')[-1]);out[nm]=dict(bones=[p.name for p in bones],Q=Q,P=P,rate=fps/step)
    print('CLIP',nm,'frames',N,'loop gap',round(gap,1),'hip y',P[:,1].min().round(2),P[:,1].max().round(2),'travel',(P[-1]-P[0]).round(2),'folder',path.split('/')[2][-8:],flush=True)
pickle.dump(out,open(f'clips{i}.pkl','wb'))
