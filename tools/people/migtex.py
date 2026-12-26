import glob,numpy as np
from PIL import Image,ImageFilter
src='rb/Avatars/Professions/Police_Male_07';g=lambda k:Image.open(glob.glob(f'{src}/Textures/*_{k}.tga')[0])
im=g('head_color').convert('RGB').resize((2048,2048),Image.LANCZOS);a=np.asarray(im,float)/255
m=np.asarray(Image.open('beardmask.png').convert('L').resize((2048,2048),Image.LANCZOS),float)/255
rng=np.random.default_rng(3);n=rng.random((2048,2048));n=np.asarray(Image.fromarray((n*255).astype('uint8')).filter(ImageFilter.GaussianBlur(1.2)),float)/255;n=np.clip((n-.5)*5+.5,0,1)
lum=a.mean(-1,keepdims=True);root=np.array([.17,.085,.055])*(.6+.8*lum)
k=(np.clip(m*1.15,0,1)*(.72+.28*n))[...,None];a=a*(1-k)+root*k
Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).save('out/miguel-head.webp',quality=84,method=6)
g('head_normal').convert('RGB').resize((1024,1024),Image.LANCZOS).save('out/miguel-head-n.webp',quality=88,method=6)
s=np.asarray(g('head_specular').convert('L').resize((512,512)),float)/255;s*=1-np.asarray(Image.open('beardmask.png').convert('L').resize((512,512)),float)/255*.8
r=np.clip(.92-s*.75,.28,.95);z=np.zeros_like(r);Image.fromarray((np.stack([z+1,r,z],-1)*255).astype('uint8')).save('out/miguel-head-r.webp',quality=85,method=6)
