#!/usr/bin/env python3
# What a shader costs on the Intel chip of an ordinary laptop (UHD 630): instructions, cycles, texture reads, spills, from Mesa's own compiler. No such chip is needed.
#   gcc -O1 -rdynamic -o /tmp/uhd tests/picture/uhd.c -ldl        (needs Mesa 25.2 with its iris driver; the name of its library stands in uhd.c)
#   python3 tests/picture/uhd.py out/pp_low_new [more folders or files.frag]     pairs NAME.vert / NAME.frag, as play.mjs dump=1 writes them
import subprocess,sys,os,re,glob
def run(pairs,env={}):
    a=[]; 
    for v,f in pairs: a+=[v,f]
    e=dict(os.environ,MESA_SHADER_CACHE_DISABLE='1',MESA_LOADER_DRIVER_OVERRIDE='iris',INTEL_DEBUG='fs,perf',**env)
    r=subprocess.run([os.environ.get('UHD', '/tmp/uhd')]+a,capture_output=True,text=True,env=e,errors='replace').stderr
    out={}; cur=None
    for l in r.split('\n'):
        if l.startswith('### '): cur=l[4:]; out[cur]=[]; continue
        m=re.match(r'SIMD(\d+) shader: (\d+) inst.*?(\d+) loops. (\d+) cycles. (\d+):(\d+) spills:fills, (\d+) sends',l)
        if m and cur: out[cur].append(dict(simd=int(m[1]),ins=int(m[2]),cyc=int(m[4]),spill=int(m[5]),sends=int(m[7])))
        if re.search(r'SIMD16 shader (failed|skipped)|COMPILE|LINK|not compiled|ERROR',l) and cur: out[cur].append(l.strip()[:200])
    return out
if __name__=='__main__':
    P=[]
    for a in sys.argv[1:]:
        for f in (sorted(glob.glob(a+'/*.frag')) if os.path.isdir(a) else [a]): P.append((f[:-5]+'.vert',f))
    for k,v in run(P).items(): print(os.path.basename(k)[:-5].ljust(34),' | '.join('SIMD%d %d ins %d cyc %d sends%s'%(x['simd'],x['ins'],x['cyc'],x['sends'],' SPILL %d'%x['spill'] if x['spill'] else '') if isinstance(x,dict) else x for x in v))
