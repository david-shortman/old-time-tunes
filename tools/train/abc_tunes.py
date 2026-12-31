"""ABC with chords -> per tune: tonic, mode, and parts of half bars, each with eight sixteenth-ish steps of melody and a chord."""
import re,glob,json,sys
from fractions import Fraction as F
B={'C':0,'D':2,'E':4,'F':5,'G':7,'A':9,'B':11}
SH='FCGDAEB'
MAJ={'C':0,'G':1,'D':2,'A':3,'E':4,'B':5,'F#':6,'F':-1,'Bb':-2,'Eb':-3,'Ab':-4}
def key(k):
    m=re.match(r'\s*([A-G])([#b]?)\s*(\w*)',k)
    if not m: return None
    t=(B[m[1]]+(m[2]=='#')-(m[2]=='b'))%12; mode=m[3].lower()[:3]
    off={'':0,'maj':0,'ion':0,'mix':-1,'dor':-2,'m':-3,'min':-3,'aeo':-3,'phr':-4,'lyd':1}.get(mode,0)
    base=MAJ.get(m[1]+m[2]); 
    if base is None: return None
    n=base+off; acc={}
    for i in range(abs(n)):
        acc[SH[i] if n>0 else SH[-1-i]]=1 if n>0 else -1
    return t,mode or 'maj',acc
def chord(c):
    m=re.match(r'([A-G])([#b]?)(m(?!aj))?',c)
    if not m: return None
    return ((B[m[1]]+(m[2]=='#')-(m[2]=='b'))%12, 1 if m[3] else 0)
TOK=re.compile(r'"([^"]*)"|(\|\]|\|\||\[\||:\||\|:|::|\|)|\[(\d)|(\((\d))|([_^=]*)([A-Ga-gzx])([,\']*)(\d*)(/*)(\d*)|([<>])|(\{[^}]*\})')
def parse(txt):
    h={};body=[]
    for l in txt.split('\n'):
        l=l.split('%')[0].rstrip()
        m=re.match(r'^([A-Za-z]):(.*)$',l)
        if m:
            if m[1]=='P' : body.append(' || ')
            elif m[1] in 'KML' and body and 'K' in h: return None   # changes key or time partway
            else: h.setdefault(m[1],m[2].strip())
        elif l: body.append(l.rstrip('\\'))
    if 'K' not in h or 'M' not in h: return None
    k=key(h['K']); 
    if not k: return None
    meter={'C':'4/4','C|':'2/2'}.get(h['M'],h['M'])
    try: L=F(h.get('L','1/8')); M=F(meter)
    except Exception: return None
    tonic,mode,acc=k; bars=[];cur=[];t=F(0);ch=None;loc={};brk=[False];trip=0;ending=0;swing=None
    def close():
        nonlocal cur,t,loc
        if t>0: bars.append(dict(notes=cur,len=t,brk=brk[0],end=ending)); brk[0]=False
        cur=[];t=F(0);loc={}
    for m in TOK.finditer(' '.join(body)):
        if m[1] is not None:
            c=chord(m[1]); 
            if c: ch=c
        elif m[2]:
            close()
            if m[2]!='|': brk[0]=True
            if m[2] in('|:','||','::','|]','[|'): ending=0
            if m[2]==':|' and ending!=1: ending=0
        elif m[3]: ending=int(m[3])
        elif m[4]: trip=int(m[5])
        elif m[7]:
            d=L*(int(m[9]) if m[9] else 1)
            if m[10]: d/= int(m[11]) if m[11] else 2**len(m[10])
            if trip==3 or trip<0:
                d=d*F(2,3); trip= -2 if trip==3 else trip+1
            if swing: d*=swing; swing=None
            p=None
            if m[7] not in 'zx':
                n=m[7].upper(); 
                if m[6]: loc[n]=m[6].count('^')-m[6].count('_')
                p=B[n]+loc.get(n,acc.get(n,0))+60+(12 if m[7].islower() else 0)+12*(m[8].count("'")-m[8].count(','))
            cur.append([t,d,p,ch]); t+=d
        elif m[12] and cur:
            f,g=(F(3,2),F(1,2)) if m[12]=='>' else (F(1,2),F(3,2))
            n=cur[-1]; t+=n[1]*(f-1); n[1]*=f; swing=g
    close()
    return dict(title=h.get('T','?'),tonic=tonic,mode=mode,meter=meter,M=M,bars=bars)
def tunes(paths):
    out=[]
    for p in paths:
        for t in re.split(r'\n(?=X:)',open(p,errors='replace').read()):
            if not t.startswith('X:'): continue
            r=parse(t)
            if r: r['file']=p.split('/')[-1]; out.append(r)
    return out
def parts(r):
    """whole bars grouped into parts; first endings kept, second ones dropped"""
    ps=[];cur=[]
    for b in r['bars']:
        if b['brk'] and len(cur)>=4: ps.append(cur);cur=[]
        if b['len']<r['M']*F(3,4) or b['end']==2: continue
        cur.append(b)
    if cur: ps.append(cur)
    out=[]
    for p in ps:
        if len(p)>8 and len(p)%8==0: out+= [p[i:i+8] for i in range(0,len(p),8)]
        else: out.append(p)
    return [p for p in out if len(p)==8]
