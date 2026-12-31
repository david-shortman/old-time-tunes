"""Squeezes both networks to a byte a number and writes them where the app reads them."""
import base64,json,os
import numpy as np,torch
def pack(sd):
    ts=[];raw=b''
    for k,v in sd.items():
        a=v.numpy().astype(np.float64); s=float(np.abs(a).max()/127) or 1.0; q=np.round(a/s).astype(np.int8); ts.append(dict(name=k,shape=list(a.shape),scale=float(f'{s:.6g}'))); raw+=q.tobytes()
    return dict(tables=ts,bytes=base64.b64encode(raw).decode())
HERE=os.path.dirname(os.path.abspath(__file__))
OUT=os.path.join(HERE,'../../libs/react/playback/src/lib/tune-sense-weights.ts')
text="// Made by training, not by hand: see tools/train and docs/key-and-chords.md.\nimport type { Packed } from './tune-sense';\n"
for name,file in(('START_SENSE','starts'),('CHORD_SENSE','chords')): text+=f"\nexport const {name}: Packed = "+json.dumps(pack(torch.load(f'out/{file}.pt')))+";\n"
open(OUT,'w').write(text); print(len(text)//1024,'KB')
