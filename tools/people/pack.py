import pickle,numpy as np,json,gzip,base64,struct,re
A={}
for i in range(3):A.update(pickle.load(open(f'clips{i}.pkl','rb')))
drop={'m_idle_neutral_03','m_sit_table_idle_neutral_02','m_walk_funny_01','m_walk_slow_01'}
ref=[b for b in next(iter(A.values()))['bones'] if not re.search(r'Finger\d2$',b) or 'Finger0' in b]
head=[];blob=b''
for n in sorted(A):
    if n in drop:continue
    c=A[n];ix=[c['bones'].index(b) for b in ref];Q=c['Q'][:,ix];P=c['P'].copy();r=c['rate'];sp=0
    if 'walk' in n:
        T=len(P)-1;d=(P[-1]-P[0]);sp=float(np.hypot(d[0],d[2])/(T/r));t=np.linspace(0,1,len(P))[:,None];P[:,[0,2]]-=(t*d)[:,[0,2]]
    P[:,[0,2]]-=P[:,[0,2]].mean(0)
    M=int(15*r) if 'walk' not in n else 10**9
    if len(Q)>M:   # long takes: keep 15 s and blend the tail into the start so it still loops
        k=int(1.2*r);w=np.linspace(0,1,k);w=(w*w*(3-2*w))
        q2=Q[M-k:M].copy();q0=Q[:k];s=np.sign((q2*q0).sum(-1,keepdims=True));s[s==0]=1
        # loop = [k..M], its last k frames ease into frames 0..k
        q=q2*(1-w)[:,None,None]+q0*s*w[:,None,None];q/=np.linalg.norm(q,axis=-1,keepdims=True)
        p=P[M-k:M]*(1-w)[:,None]+P[:k]*w[:,None]
        Q=np.concatenate([Q[k:M-k],q]);P=np.concatenate([P[k:M-k],p])
        for j in range(1,len(Q)):Q[j]*=np.where((Q[j]*Q[j-1]).sum(-1,keepdims=True)<0,-1,1)
    head.append(dict(n=n,f=len(Q),r=r,s=round(sp,3)))
    # frame-to-frame deltas compress far better than raw values
    q=np.round(Q*16383).astype(np.int32).reshape(len(Q),-1);p=np.round(P*10000).astype(np.int32);a=np.concatenate([p,q],1)
    d=np.diff(a,axis=0,prepend=0).astype('<i2');blob+=d.T.tobytes()
h=json.dumps(dict(bones=[b.replace(' ','_') for b in ref],clips=head)).encode();h+=b' '*((4-len(h)%4)%4)
raw=struct.pack('<I',len(h))+h+blob;t=base64.b64encode(gzip.compress(raw,9));open('out/moves.txt','wb').write(t)
print(len(ref),'bones',len(head),'clips',len(raw)//1024,'KB ->',len(t)//1024,'KB');print([(c['n'],c['f'],c['s']) for c in head if c['s']])
