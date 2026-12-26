# customer textures: ptex.py <id> <avatar dir> [dir whose body to use]
import sys,glob,json,os
from PIL import Image,ImageDraw,ImageFilter
import numpy as np
a=sys.argv[1:];name,src=a[:2];other=a[2] if len(a)>2 else src
def g(d,k):
    f=[x for x in glob.glob(f'{d}/Textures/*') if x.lower().endswith(f'_{k}.tga')];return Image.open(f[0]) if f else None
def sv(im,k,s,q):
    if im.width!=s:im=im.resize((s,s),Image.LANCZOS)
    im.save(f'out/p/{k}.webp',quality=q,method=6)
F=np.asarray;I=lambda x:Image.fromarray((np.clip(x,0,1)*255).astype(np.uint8))
head=g(src,'head_color').convert('RGB').resize((1024,1024),Image.LANCZOS);body=g(other,'body_color').convert('RGB')
if name=='mime':   # greasepaint: white face, black lips, a line down each eye
    mk=json.load(open('out/p/mime.json'));x=F(head,float)/255;l=x.mean(2);soft=F(I(l).filter(ImageFilter.GaussianBlur(14)),float)/255
    r,b=x[...,0],x[...,2];skin=np.clip((r-b-.06)/.08,0,1)*np.clip((l-.2)/.12,0,1);skin=F(I(skin).filter(ImageFilter.GaussianBlur(3)),float)/255
    w=np.clip(.9*(l/np.maximum(soft,.1))**.8,0,.97);x=x*(1-skin[...,None])+np.dstack([w,w*.99,w*.97])*skin[...,None]
    p=lambda k:(mk[k][0]*1024,(1-mk[k][1])*1024)
    m=Image.new('L',(1024,1024));d=ImageDraw.Draw(m);(lx,ly),(rx,ry),(ux,uy),(bx,by)=map(p,('LMouthCorner','RMouthCorner','MUpperLip','MBottomLip'));cx,cy=(lx+rx)/2,(ly+ry)/2;hw=abs(lx-rx)/2*.92;hh=max(abs(uy-by)/2,hw*.3)
    d.ellipse([cx-hw,cy-hh,cx+hw,cy+hh],fill=255)
    for e in('LEye','REye'):
        ex,ey=p(e);d.polygon([(ex-5,ey-60),(ex+5,ey-60),(ex+2,ey+75),(ex-2,ey+75)],fill=255)
    m=F(m.filter(ImageFilter.GaussianBlur(1.6)),float)[...,None]/255;x=x*(1-m)+.03*m;head=I(x);print('lips',cx,cy,hw,hh)
def roots(im):   # grey the painted scalp too; brows, lashes and lips stay
    mk=json.load(open('out/p/f09.json'));x=F(im,float)/255;l=x.mean(2);Y,X=np.mgrid[0:1024,0:1024];keep=np.zeros((1024,1024))
    for k,rx,ry in(('LEye',115,95),('REye',115,95),('MUpperLip',150,110),('MBottomLip',150,110)):
        u,v=mk[k];keep=np.maximum(keep,(((X-u*1024)/rx)**2+((Y-(1-v)*1024)/ry)**2<1)*1.)
    m=np.clip((.44-l)/.12,0,1)*(1-keep);m=F(I(m).filter(ImageFilter.GaussianBlur(4)),float)/255;v=np.clip(l*1.5+.32,0,.88);return I(x*(1-m[...,None])+np.dstack([v,v*.99,v*.97])*m[...,None])
def grey(im,k):
    x=F(im,float)/255;l=x[...,:3].mean(2);v=np.clip(l*k+.3,0,.9);x=x.copy();x[...,0]=v;x[...,1]=v*.99;x[...,2]=v*.97;return Image.fromarray((x*255).astype(np.uint8),im.mode)
if name=='f09':head=roots(head)
sv(head,name+'-head',1024,84);sv(body,name+'-body',1024,82)
for part,d,s in(('body',other,512),('head',src,1024)):
    sv(g(d,part+'_normal').convert('RGB'),f'{name}-{part}-n',s,80);sp=g(d,part+'_specular');s_=F(sp.convert('L').resize((256,256)),float)/255 if sp else np.full((256,256),.4)
    r=np.clip(.92-s_*(.75 if part=='head' else .6),.28,.95);sv(I(np.dstack([r*0+1,r,r*0])),f'{name}-{part}-r',256,80)
o=g(src,'opacity_color')
if o:
    o=o.convert('RGBA').resize((1024,1024),Image.LANCZOS)
    if name=='f09':o=grey(o,1.5)
    o.save(f'out/p/{name}-hair.webp',quality=82,method=6)
if name=='bm03':   # the same suit in show-business white, with a gold tie
    x=F(body.resize((1024,1024)),float)/255;mx,mn=x.max(2),x.min(2);l=x.mean(2);cloth=np.clip((.42-l)/.12,0,1)*(mx-mn<.09);tie=(x[...,1]>x[...,0]+.03)&(mx-mn>.05)
    w=np.clip(.72+l*1.5,0,.96);y=x*(1-cloth[...,None])+np.dstack([w,w*.98,w*.93])*cloth[...,None];y[tie]=np.dstack([l*2.1,l*1.55,l*.5])[tie].clip(0,1);sv(I(y),'elvis-body',1024,82)
print('OK',name,sum(os.path.getsize(f) for f in glob.glob(f'out/p/{name}*'))//1024,'KB')
