"""Trains the network that says where a part begins. python starts.py FOLD [EPOCHS]

Each part is set between others from the same tune, as when a tune goes round, and it learns to pick the true start from
places up to two bars either side. Folds as in chords.py."""
import os,sys
import numpy as np,torch,torch.nn as nn
import chords as C
from chords import X,Y,F,names,jig,rough
rng=np.random.default_rng(0)
def rounds(idx):
    """for each part: what comes before it (itself or a part of the same tune), and after"""
    by={}
    for i in range(len(X)): by.setdefault(names[i],[]).append(i)
    a=[];b=[]
    for i in idx:
        o=by[names[i]]; a.append(rng.choice(o)); b.append(rng.choice(o))
    return np.array(a),np.array(b)
def prep(z):
    """z [n,T,12] -> levels and what is newly struck"""
    s=np.linalg.norm(z,axis=2).mean(1)[:,None,None]+1e-6; z=z/s; on=np.maximum(0,np.diff(z,axis=1,prepend=z[:,:1])); return np.concatenate([z,on],2).astype(np.float32)
class Net2(nn.Module):
    """same idea, looks further back, sees the part's second half and the note after it"""
    def __init__(s,h,W):
        super().__init__(); s.e=nn.Linear(24,h); s.c=nn.ModuleList([nn.Conv1d(h,h,4,stride=2,padding=1) for _ in range(3)]); s.f=nn.Linear(h*(W//8),48); s.o=nn.Linear(48,1); s.d=nn.Dropout(.35)
    def forward(s,x):
        x=torch.relu(s.e(x)).transpose(1,2)
        for c in s.c: x=s.d(torch.relu(c(x)))
        return s.o(s.d(torch.relu(s.f(x.flatten(1))))).squeeze(1)
def make(idx,lo=.3,hi=1.15,lv=None):
    a,b=rounds(idx); f=lambda i:np.concatenate([rough(X[q],Y[q],float(rng.uniform(lo,hi)) if lv is None else lv)[0] for q in np.array_split(i,1 if lv is not None else 8)])
    # each stretch is pooled over the same times through, so what comes before and after is roughened separately, as when heard
    return prep(np.concatenate([f(a),f(idx),f(b)],1))
def train2(tr,B,A,h,ep,seed=0):
    W=B+64+A; torch.manual_seed(seed); m=Net2(h,W); o=torch.optim.AdamW(m.parameters(),2e-3,weight_decay=.05); sch=torch.optim.lr_scheduler.CosineAnnealingLR(o,ep); off=np.arange(-16,17)
    for e in range(ep):
        m.train(); p=rng.permutation(tr); s=make(p)
        for i in range(0,len(p),32):
            q=s[i:i+32]; hard=[x for x in(-16,-8,8,16)]; k=np.concatenate([[0],hard,rng.choice([x for x in off if x%8],9,False)]); w=torch.from_numpy(np.stack([q[:,64-B+x:64-B+x+W] for x in k],1)); n=len(q)
            l=nn.functional.cross_entropy(m(w.reshape(-1,W,24)).reshape(n,-1),torch.zeros(n,dtype=torch.long)); o.zero_grad(); l.backward(); o.step()
        sch.step()
    return m.eval(),W
def scores2(m,W,seq,at):
    with torch.no_grad(): return m(torch.from_numpy(np.stack([seq[:,o:o+W] for o in at],1)).reshape(-1,W,24)).reshape(len(seq),-1).numpy()
if __name__=='__main__':
    f=int(sys.argv[1]); ep=int(sys.argv[2]) if len(sys.argv)>2 else 160; torch.set_num_threads(1); rng=C.rng=np.random.default_rng(f); os.makedirs('out',exist_ok=True); B,A=32,24
    if f<5:
        tr,te=np.where((F!=f)&~jig)[0],np.where((F==f)&~jig)[0]; m,W=train2(tr,B,A,48,ep,f); o=np.arange(-16,17); at=o[scores2(m,W,make(te,lv=1),64-B+o).argmax(1)]
        print(f'bad sound: exactly right {100*(at==0).mean():.0f}%, right place in the bar {100*(at%8==0).mean():.0f}%, chance 3%')
    else: torch.save(train2(np.where(~jig)[0],B,A,48,ep,f)[0].state_dict(),'out/starts.pt')
