# carpack.py <out dir>: GLBs from carbuild.py -> tiny packed files, plus paint/glass masks for the textured bodies
import sys,json,struct,gzip,base64,os
import numpy as np
from PIL import Image
OUT=sys.argv[1];V=os.environ.get('CHRONO','/home/user/projectchrono/chrono')+'/data/vehicle/'
def read(f):
    b=open(f,'rb').read();n=struct.unpack('<I',b[12:16])[0];j=json.loads(b[20:20+n]);d=b[28+n:]
    def acc(i):
        a=j['accessors'][i];v=j['bufferViews'][a['bufferView']];t={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}[a['componentType']];k={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        return np.frombuffer(d,t,a['count']*k,v.get('byteOffset',0)+a.get('byteOffset',0)).reshape(-1,k)
    for nd in j['nodes']:
        if 'mesh' not in nd:continue
        for p in j['meshes'][nd['mesh']]['primitives']:
            A=p['attributes'];yield nd['name'],acc(A['POSITION']),acc(A['NORMAL']),acc(A['TEXCOORD_0']) if 'TEXCOORD_0' in A else None,acc(p['indices']).reshape(-1)
def d16(a):   # column by column, frame-to-frame differences: compresses far better
    a=np.asarray(a,np.int32);x=np.vstack([a[:1],np.diff(a,axis=0)]);return x.astype(np.int16).T.tobytes()
def order(ix,n):   # number the corners in the order the triangles use them
    seen=np.full(n,-1);k=0;o=[]
    for i in ix:
        if seen[i]<0:seen[i]=k;k+=1;o.append(i)
    return np.array(o),seen[ix]
wheels={}
for name in('jeep','fast','hatch','audi','patrol','pickup'):
    meta=json.load(open(f'out/{name}.json'));parts=[];data=[]
    for nn,p,no,uv,ix in read(f'out/{name}.glb'):
        o,ix=order(ix,len(p));p,no=p[o],no[o];uv=None if uv is None or 'wheel' in nn else uv[o]
        rec=dict(n=nn,v=len(p),i=len(ix),uv=int(uv is not None));blob=d16(np.round(p*8000))+d16(np.round(no*120))
        if uv is not None:blob+=d16(np.round(np.clip(uv,-1.9,1.9)*16000))
        x=np.diff(np.r_[0,ix]);blob+=x.astype(np.int32).view(np.uint8).reshape(-1,4).T.tobytes()
        if 'wheel' in nn:wheels.setdefault(meta['wheel'],{})[nn]=(rec,blob);continue
        parts.append(rec);data.append(blob)
    def write(fn,meta,parts,data):
        h=json.dumps(dict(meta=meta,parts=parts),separators=(',',':')).encode();h+=b' '*(-len(h)%4);z=base64.b64encode(gzip.compress(struct.pack('<I',len(h))+h+b''.join(data),9));open(f'{OUT}/{fn}.txt','wb').write(z);print(fn,len(z)//1024,'KB')
    write(name,meta,parts,data)
for k,w in wheels.items():write('wheel-'+k,{},[r for r,_ in w.values()],[b for _,b in w.values()])
def L(f,s=1024):return np.asarray(Image.open(f).convert('RGB').resize((s,s),Image.LANCZOS),float)/255
def tx(n,base,glass=None):
    a=L(base);mn,mx=a.min(2),a.max(2);paint=np.clip((mn-.62)/.14,0,1)*(mx-mn<.09) if n!='pickup' else np.clip((mn-.3)/.25,0,1)*(mx-mn<.07)
    g=np.zeros(mn.shape) if glass is None else np.clip((.8-L(glass)[:,:,0])/.15,0,1)*(mx<.3)
    if n=='pickup':   # it has no glass map: the cab windows and windshield are the dark panes in the painted views
        h=1024;Y,X=np.mgrid[0:h,0:h];box=((Y>10)&(Y<118)&(X>280)&(X<625))|((Y<90)&(X<200))|((Y>520)&(Y<700)&(X>395)&(X<585))|((Y>518)&(Y<625)&(X>605)&(X<685));g=box*(mx<.33)*1.
    lamp=0*g
    if n=='audi':lamp=((mx>.42)&(mx<.62)&(mx-mn<.05)&(glass is not None))*1.
    if n=='hatch':   # its shading is painted in: flatten it to seams only, and mark glass and lamps by outline
        from PIL import ImageDraw,ImageFilter
        def poly(*P):
            q=Image.new('L',(1024,1024));[ImageDraw.Draw(q).polygon(x,fill=255) for x in P];return np.asarray(q.filter(ImageFilter.GaussianBlur(1)),float)/255
        g=poly([(275,122),(325,155),(357,400),(357,500),(338,620),(303,742),(262,680),(238,440),(243,180)],[(372,540),(523,553),(523,812),(400,788),(335,755)],[(758,700),(915,708),(940,822),(758,822)])
        lights=poly([(272,848),(400,962),(398,985),(340,982),(288,938),(266,880)],[(912,703),(958,708),(1018,800),(925,888),(938,822)])
        Y,X=np.mgrid[0:1024,0:1024];l=a.mean(2);side=(X<390)&(Y>60)&(Y<745)&~((X<108)&(Y<255));under=(X>519)&(X<762)
        paint=np.where(side,np.clip((l-.12)/.06,0,1),np.clip((l-.33)/.1,0,1))*(1-under)*(1-g)*(1-lights)
        bl=np.asarray(Image.fromarray((l*255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(9)),float)/255;flat=np.clip((l/np.maximum(bl,.05))**1.3*.88,0,.95);a=a*(1-paint[...,None])+flat[...,None]*paint[...,None]
    Image.fromarray((a*255).astype(np.uint8)).save(f'{OUT}/{n}.webp',quality=86,method=6)
    Image.fromarray((np.dstack([paint,g,lamp])*255).astype(np.uint8)).save(f'{OUT}/{n}-m.webp',quality=80,method=6);print(n,'paint',paint.mean().round(2),'glass',g.mean().round(3))
tx('audi',V+'audi/textures/Audi_Chassis_BaseColor_white.jpg',V+'audi/textures/Chassis1_Opacity.jpg')
tx('patrol',V+'Nissan_Patrol/textures/Nissan_Chassis_BaseColor_White.jpg',V+'Nissan_Patrol/textures/Nissan_Chassis_Opacity.jpg')
tx('pickup','fuel/Pickup/materials/textures/pickup_diffuse.jpg')
tx('hatch','fuel/hatchback_1/materials/textures/hatchback.png')
