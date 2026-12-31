"""The training tunes as arrays: melody by running note, chord by half bar."""
import glob,numpy as np
from abc_tunes import *
def load(folder):
    """X melody [n,64,12] relative to the tonic, Y chord per half bar [n,16], group ids so versions of one tune stay together"""
    X=[];Y=[];names=[];mode=[];jig=[]
    for r in tunes(sorted(glob.glob(folder+'/*.abc'))):
        if r['meter'] not in('4/4','2/2','2/4','6/8'): continue
        for p in parts(r):
            if len(p)!=8: continue
            x=np.zeros((64,12),np.float32); y=np.full(16,-1)
            for i,b in enumerate(p):
                w=np.zeros((2,24))
                for t,d,q,ch in b['notes']:
                    a=float(t/r['M'])*8; z=min(8,float((t+d)/r['M'])*8)
                    if q is not None:
                        for s in range(int(a),min(8,int(np.ceil(z)))):
                            o=min(z,s+1)-max(a,s)
                            if o>0: x[i*8+s,(q-r['tonic'])%12]+=o
                    if ch:
                        for h in(0,1):
                            o=min(z,h*4+4)-max(a,h*4)
                            if o>0: w[h,(ch[0]-r['tonic'])%12+12*ch[1]]+=o
                for h in(0,1):
                    if w[h].sum()>0: y[i*2+h]=w[h].argmax()
            if (y<0).sum()<=1 and len(set(y.tolist())-{-1})>1: X.append(x);Y.append(y);names.append(r['title']);mode.append(r['mode']);jig.append(r['meter']=='6/8')
    X=np.stack(X);Y=np.stack(Y)
    # versions of one tune: same title, or melodies much alike
    n=len(X);par=list(range(n))
    def f(a):
        while par[a]!=a: par[a]=par[par[a]];a=par[a]
        return a
    first={}
    for i,t in enumerate(names):
        k=re.sub(r'[^a-z]','',re.sub(r'\d|\(.*?\)|^the ','',t.lower())); 
        if k in first: par[f(i)]=f(first[k])
        first.setdefault(k,i)
    V=X.reshape(n,-1)-X.mean((0,1))[None].repeat(64,0).reshape(1,-1); V/=np.linalg.norm(V,axis=1,keepdims=True); S=V@V.T
    for i,j in zip(*np.where(np.triu(S,1)>.6)): par[f(i)]=f(j)
    return X,Y,np.array([f(i) for i in range(n)]),names,np.array(mode),np.array(jig)
if __name__=='__main__':
    X,Y,g,n,m,j=load(sys.argv[1]); print(X.shape,'groups',len(set(g)),'home share',(Y==0).mean().round(3))
