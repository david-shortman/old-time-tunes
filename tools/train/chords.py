"""Trains the network that says which chords belong under a tune. python chords.py FOLD [WIDTH EPOCHS]

Folds 0 to 4 hold back a fifth of the tunes and print the score on them. Any other number trains on them all."""
import os,sys
import numpy as np,torch,torch.nn as nn
from tunes import load
torch.set_num_threads(4); rng=np.random.default_rng(0); torch.manual_seed(0)
X,Y,G,names,mode,jig=load(os.environ['TUNES']); ids=np.unique(G); rng.shuffle(ids); fold={g:i%5 for i,g in enumerate(ids)}; F=np.array([fold[g] for g in G])
TR=np.zeros((24,12),np.float32)
for c in range(24):
    for s in (0,3 if c>=12 else 4,7): TR[c,(c+s)%12]=1
SCALE=np.array([1,.05,1,.3,.8,1,.1,1,.1,1,.4,.6]);
def rough(x,y,level):
    """what a phone hears of it: several rough passes, others playing along, a drone, wrong notes. level 0 clean .. 1 bad"""
    n=len(x);out=np.zeros_like(x);bass=np.zeros((n,16,12),np.float32);yy=np.where(y<0,0,y);ct=TR[yy].repeat(4,1)
    K=rng.integers(1,7,n)
    for k in range(6):
        on=(k<K)[:,None,None]
        keep=rng.random((n,64,1))>(.05+.45*level)
        z=x*keep
        sh=np.where(rng.random(n)<.35*level,rng.choice([-1,1],n),0); z=np.stack([np.roll(a,s,0) for a,s in zip(z,sh)])
        wrong=(rng.random((n,64,12))<.12*level*SCALE)*rng.random((n,64,12))
        out+=on*(z+wrong)
    out/=K[:,None,None]
    back=rng.random((n,1,1))**2*1.2*(rng.random((n,1,1))<.75)
    out+=back*ct*rng.random((n,64,12))*(rng.random((n,64,1))<.6)
    dr=np.zeros((n,1,12));dr[:,0,0]=rng.random(n)*.4*level;dr[:,0,7]=rng.random(n)*.3*level; out+=dr
    out+=.33*np.roll(out,7,2)*rng.random((n,1,1))*level # third harmonic heard as a note
    r=np.zeros((n,16,12),np.float32); idx=yy%12; r[np.arange(n)[:,None],np.arange(16)[None],idx]=1
    bass=r*rng.random((n,16,1))*(rng.random((n,16,1))<rng.random((n,1,1)))*(rng.random((n,1,1))<.5)+(rng.random((n,16,12))<.1*level)*rng.random((n,16,12))
    return out.astype(np.float32),bass.astype(np.float32)
def feats(o,b):
    n,L=len(o),o.shape[1]//4; c=o.reshape(n,L,48); s=np.linalg.norm(c.reshape(n,-1),axis=1)[:,None,None]/np.sqrt(L)+1e-6
    pool=o.reshape(n,L,4,12).sum(2); pool=pool/(np.linalg.norm(pool,axis=2,keepdims=True)+1e-3); bb=b/(b.max((1,2),keepdims=True)+1e-3)
    whole=o.sum(1);whole=np.repeat((whole/(np.linalg.norm(whole,axis=1,keepdims=True)+1e-6))[:,None],L,1)
    pos=np.zeros((n,L,16),np.float32); pos[:,np.arange(L),np.arange(L)%16]=1
    return np.concatenate([c/s,pool,bb,whole,pos],2).astype(np.float32)
D=48+12+12+12+16
class Net(nn.Module):
    def __init__(s,h=48):
        super().__init__(); s.i=nn.Linear(D,h); s.c=nn.ModuleList([nn.Conv1d(h,h,5,padding=2) for _ in range(2)]); s.o=nn.Linear(h,24); s.d=nn.Dropout(.25)
    def forward(s,x):
        x=s.d(torch.relu(s.i(s.d(x))))
        for c in s.c: x=x+s.d(torch.relu(c(x.transpose(1,2)).transpose(1,2)))
        return s.o(x)
f,h,ep=[int(a) for a in sys.argv[1:4]]+[0,64,240][len(sys.argv)-1:] if __name__=='__main__' else (0,64,240)
rng=np.random.default_rng(f)
def unheard(a,b,p=.35):
    """live, only some of the part has been heard so far"""
    a=a.copy();b=b.copy()
    for i in np.where(rng.random(len(a))<p)[0]:
        n=rng.integers(3,16); s=0 if rng.random()<.6 else rng.integers(0,17-n); k=np.ones(16,bool);k[s:s+n]=False; a[i].reshape(16,4,12)[k]=0;b[i][k]=0
    return a,b
def guitar(a,b,y):
    """boom-chuck: root or fifth under the first of four, the chord on the third, as loud as it may be"""
    a=a.copy();b=b.copy();n=len(a);on=rng.random(n)<.55; loud=rng.random(n)
    for i in np.where(on)[0]:
        for c in range(16):
            if y[i,c]<0: continue
            r=y[i,c]%12; t=3 if y[i,c]>11 else 4
            if rng.random()<.85: b[i,c]*=.3; b[i,c,(r+(7 if c%2 and rng.random()<.8 else 0))%12]+=(1.2+rng.random())*(.3+loud[i])
            for q in(0,t,7):
                if rng.random()<.8: k=(r+q)%12; v=.35*loud[i]*(.6+.8*rng.random()); a[i,c*4+2,k]+=v; a[i,c*4+3,k]+=v*.5
            if rng.random()<.1: b[i,c,rng.integers(12)]+=rng.random()*2
    return a,b
def anytune(x,y,p):
    """some tunes nobody ever played: real chords, notes picked to suit them"""
    x=x.copy()
    for i in np.where(rng.random(len(x))<p)[0]:
        m=np.zeros((64,12),np.float32); last=0
        for s in range(0,64,1 if rng.random()<.5 else 2):
            c=max(0,y[i,s//4]); w=(TR[c]*(3 if s%4==0 else 1.2)+SCALE*.35)*np.exp(-np.minimum((np.arange(12)-last)%12,(last-np.arange(12))%12)/3.); last=rng.choice(12,p=w/w.sum()); m[s:s+2]=0; m[s:s+2,last]=1
        x[i]=m
    return x
def once(X_,Y_):
    x=anytune(X_,Y_,.15); a,b=rough(x,Y_,float(rng.uniform(.1,1.1))); return feats(*unheard(*guitar(a,b,Y_)))
def fit3(tr):
    torch.manual_seed(f); m=Net(h); o=torch.optim.AdamW(m.parameters(),3e-3,weight_decay=.03); sch=torch.optim.lr_scheduler.CosineAnnealingLR(o,ep)
    for e in range(ep):
        m.train(); p=rng.permutation(tr); z=[once(X[q],Y[q]) for q in np.array_split(p,6)]; fx=torch.from_numpy(np.concatenate(z)); y=torch.from_numpy(Y[p])
        for i in range(0,len(p),64):
            l=nn.functional.cross_entropy(m(fx[i:i+64]).reshape(-1,24),y[i:i+64].reshape(-1),ignore_index=-1,label_smoothing=.05); o.zero_grad(); l.backward(); o.step()
        sch.step()
    return m.eval()
if __name__=='__main__':
    torch.set_num_threads(1); os.makedirs('out',exist_ok=True)
    if f<5:
        tr,te=np.where(F!=f)[0],np.where(F==f)[0]; m=fit3(tr); q=Y[te]>=0; away=q&(Y[te]>0)
        for name,(a,b) in dict(alone=(X[te],np.zeros((len(te),16,12),np.float32)),rough=rough(X[te],Y[te],1)).items():
            with torch.no_grad(): p=m(torch.from_numpy(feats(a,b))).argmax(2).numpy()
            print(f'{name}: {100*(p[q]==Y[te][q]).mean():.1f}% right, away from home {100*(p[away]==Y[te][away]).mean():.1f}%, always home {100*(Y[te][q]==0).mean():.1f}%')
    else: torch.save(fit3(np.arange(len(X))).state_dict(),'out/chords.pt')
