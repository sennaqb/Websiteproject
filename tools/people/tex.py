import sys,glob
from PIL import Image,ImageOps
import numpy as np
name,src=sys.argv[-2:];g=lambda k:Image.open(glob.glob(f'{src}/Textures/*_{k}.tga')[0])
def sv(im,k,s,q):im=im.resize((s,s),Image.LANCZOS) if im.width!=s else im;p=f'out/{name}-{k}.webp';im.save(p,quality=q,method=6);return p
for part in('body','head'):
    sv(g(part+'_color').convert('RGB'),part,2048,84);sv(g(part+'_normal').convert('RGB'),part+'-n',1024,88)
    s=np.asarray(g(part+'_specular').convert('L').resize((512,512)),float)/255   # gloss map -> roughness in G, no metal
    r=np.clip(.92-s*(.75 if part=='head' else .6),.28,.95);z=np.zeros_like(r);o=np.stack([z+1,r,z],-1)
    sv(Image.fromarray((o*255).astype('uint8')),part+'-r',512,85);print(name,part,'spec mean',round(s.mean(),3),'max',s.max())
o=g('opacity_color');print(name,'opacity',o.mode,o.size,o.getextrema());sv(o.convert('RGBA'),'hair',1024,90)
