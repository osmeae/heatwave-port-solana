import json,base64,io,os,sys
from PIL import Image
D=os.path.join(os.path.dirname(os.path.abspath(__file__)),'../public/assets/chars/'); os.makedirs('/tmp/ppl/tex',exist_ok=True)
for n in sys.argv[1:]:
    j=json.load(open(D+n+'.gltf.json')); b=base64.b64decode(j['buffers'][0]['uri'].split(',')[1])
    for m in j['materials']:
        t=m.get('pbrMetallicRoughness',{}).get('baseColorTexture'); 
        if not t: continue
        T=j['textures'][t['index']]; i=T.get('source',T.get('extensions',{}).get('EXT_texture_webp',{}).get('source')); v=j['bufferViews'][j['images'][i]['bufferView']]
        im=Image.open(io.BytesIO(b[v.get('byteOffset',0):v.get('byteOffset',0)+v['byteLength']])).convert('RGBA'); print(n,m['name'],im.size); im.resize((256,256),Image.LANCZOS).save('/tmp/ppl/tex/x.png'); open(f"/tmp/ppl/tex/{n}_{m['name']}.raw",'wb').write(im.resize((256,256),Image.LANCZOS).tobytes())
