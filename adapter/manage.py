"""Windows Strata control. python -E -s -B -X utf8 adapter/manage.py status | preview | save | start | stop | logs"""
import contextlib, ctypes, http.client, ipaddress, json, msvcrt, os, socket, struct, subprocess, sys, time, uuid
from pathlib import Path
from functools import cache
ADAPTER = Path(__file__).resolve().parent
sys.path.insert(0, str(ADAPTER))
from options import OPTIONS, DEFAULTS, normalize, configure

ROOT = Path(os.environ['DSH_STRATA_ROOT'])
if not ROOT.is_absolute() or not ROOT.is_dir():
    raise ValueError('DSH_STRATA_ROOT 必须为已存在的绝对路径')
RUN, LOG, RT = (ROOT / x for x in ('run','logs','runtime'))
CFG, STATE, ENGINE = ROOT/'config/service.json', RUN/'state.json', RUN/'engine.json'
PY = RT/'python/python.exe'
WINDOWS = {16384:'fp16',32768:'fp16',65536:'fp16',131072:'int8',200000:'q4_0'}
sys.path[1:1] = [str(RT),str(RT/'serve')]
for directory in (RUN, LOG, CFG.parent):
    directory.mkdir(exist_ok=True)

LEGACY = {'base': 'qwen4-base', 'heretic': 'qwen4-heretic'}

def prepared(folder, ple):
    # Qwen4 split GGUF: architecture metadata is on the trunk, not the PLE shard.
    trunk = folder/'trunk40.gguf'
    try:
        for path in (trunk, ple, folder/'pack/dense.bin', folder/'pack/index.txt', folder/'expert-profile-40x256.bin'):
            if not path.is_file() or not path.stat().st_size:
                return False
        with trunk.open('rb') as f:
            header = f.read(65536)
        arch = b'general.architecture' + struct.pack('<IQ', 8, 8) + b'qwen4exp'
        if not header.startswith(b'GGUF') or arch not in header:
            return False
        with ple.open('rb') as f:
            shard = f.read(65536)
        return shard.startswith(b'GGUF') and b'per_layer_token_embd.weight' in shard
    except OSError:
        return False

@cache
def catalog():
    rows = json.loads(os.environ['DSH_STRATA_CATALOG'])
    if not isinstance(rows, list):
        raise ValueError('DSH_STRATA_CATALOG 必须是数组')
    models = {}
    for row in rows:
        if not isinstance(row, dict) or not all(isinstance(row.get(k), str) and row[k].strip() for k in ('id','label','dir','ple')):
            raise ValueError('模型目录项不完整')
        key = row['id']
        folder, ple = Path(row['dir']), Path(row['ple'])
        if key in models or key in LEGACY or not folder.is_absolute() or not ple.is_absolute():
            raise ValueError('模型 ID 重复、保留或模型路径不是绝对路径')
        models[key] = dict(id=key, label=row['label'], dir=folder, ple=ple)
    return models

def disk_config(c):
    for alias, key in LEGACY.items():
        if c['model'] == key and catalog()[key]['dir'] == ROOT/'models'/alias:
            return dict(c, model=alias)
    return c

def saved_config():
    if CFG.exists():
        return read(CFG)
    first = next((m['id'] for m in catalog().values() if prepared(m['dir'], m['ple'])), '')
    return dict(model=first, context=16384, kv='auto', port=8095, reserve=1280,
                chunk=1024, output=0, access='local', allow=[])

def read(path):
    return json.loads(path.read_text(encoding='utf-8-sig'))

def write(path, obj):
    tmp = path.with_suffix('.'+uuid.uuid4().hex+'.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2),encoding='utf8')
    for i in range(20):
        try:
            tmp.replace(path)
            return
        except PermissionError:
            if i == 19: raise
            time.sleep(.025)

BASE_KEYS = set('model context kv port reserve chunk output access allow'.split())

def validate(c, *, strict=True):
    if not strict and isinstance(c,dict) and 'model' not in c:
        c = dict(c, model='')
    if not isinstance(c,dict) or not BASE_KEYS <= c.keys() or c.keys() - BASE_KEYS - DEFAULTS.keys():
        raise ValueError('配置字段不完整或包含未知参数')
    model = c['model'] if isinstance(c['model'], str) else ''
    c = dict(c, model=LEGACY.get(model, model))
    if strict and c['model'] not in catalog():
        raise ValueError('无效参数 model：请选择可用模型')
    for key, choices in [('kv',('auto','int8','fp16','q4_0','k8v4','fp8')),('access',('local','all','allow'))]:
        if c[key] not in choices: raise ValueError('无效参数 '+key)
    for k in ['context','port','reserve','chunk','output']:
        if type(c[k]) is not int: raise ValueError(k+' 必须为整数')
    if c['context'] not in WINDOWS or c['chunk'] not in (512,1024,2048,4096): raise ValueError('无效窗口或预填充分块')
    for k,lo,hi in [('port',1024,65535),('reserve',512,8192),('output',0,min(38000,c['context']-8))]:
        if not lo<=c[k]<=hi: raise ValueError(f'{k} 范围 {lo}–{hi}')
    rules=c['allow']
    if not isinstance(rules,list) or len(rules)>128 or (c['access']=='allow' and not rules): raise ValueError('指定 IP 模式需要 1–128 个 IP 或网段')
    for s in rules:
        if not isinstance(s,str) or not ipaddress.IPv4Network(s,strict=True).prefixlen: raise ValueError('请使用 IPv4 地址或规范 CIDR，不能指定 /0')
    return normalize(c)

def allowed(c, peer):
    ip=ipaddress.IPv4Address(peer)
    return ip.is_loopback or c['access']=='all' or (c['access']=='allow' and any(ip in ipaddress.IPv4Network(s) for s in c['allow']))

@cache
def hardware():
    # Total (not free) GiB: preview must not depend on transient desktop load.
    kernel = ctypes.WinDLL('kernel32', use_last_error=True)
    memory = ctypes.create_string_buffer(64)  # MEMORYSTATUSEX on Win64
    ctypes.c_uint32.from_buffer(memory).value = len(memory)
    ram = ctypes.c_uint64.from_buffer(memory,8).value / 2**30 if kernel.GlobalMemoryStatusEx(memory) else None
    system = ctypes.create_unicode_buffer(32768)
    length = kernel.GetSystemDirectoryW(system, len(system))
    vram = None
    if 0 < length < len(system):
        # No PATH search, shell or model-directory working directory.
        smi = Path(system.value)/'nvidia-smi.exe'
        try:
            result = subprocess.run([str(smi),'--query-gpu=memory.total','--format=csv,noheader,nounits'],
                                    cwd=system.value, stdin=subprocess.DEVNULL, capture_output=True,
                                    creationflags=subprocess.CREATE_NO_WINDOW, timeout=2, check=True)
            cards = [int(line) for line in result.stdout.splitlines() if line.strip()]
            visible = os.environ.get('CUDA_VISIBLE_DEVICES','0').split(',')[0].strip()
            index = int(visible) if visible.isdecimal() else -1
            if 0 <= index < len(cards) and cards[index] > 0:
                vram = cards[index] / 1024
        except (OSError, ValueError, subprocess.SubprocessError):
            pass
    return dict(vram_gb=vram, ram_gb=ram)

def plan(c, totals=None):
    c=validate(c)
    model,ctx=c['model'],c['context']
    w,ple=catalog()[model]['dir'],catalog()[model]['ple']
    if not prepared(w,ple): raise ValueError('模型不是已准备好的 Qwen4 GGUF 或缺少 PLE、专家配置、派生权重')
    from strata_control import qwen4_family as q
    kv=WINDOWS[ctx] if c['kv']=='auto' else c['kv']
    if totals is None: totals=hardware()
    args=q.gguf_engine_args(str(w/'trunk40.gguf'),str(ple),pack=str(w/'pack'),profile=str(w/q.GGUF_PROFILE_FILE),ctx=ctx,kv=kv,backend='cuda',
                            vram_gb=totals['vram_gb'],ram_gb=totals['ram_gb'])
    if (not all(totals.values()) and ctx >= 65536 and (totals['ram_gb'] or 16) >= 16
            and '--kv-resident' not in args and '--kv-grow' not in args):
        args.extend(['--kv-resident','32768'])
    engine=ROOT/'engine'
    cfg=dict(exe=str(engine/'strata.exe'),args=args,cwd=str(RT),tokenizer=str(ROOT/'share/tokenizer'),model_name=model,arch=q.ARCH,log=str(LOG/'engine.log'),lib_dirs=[str(engine)],port=c['port'],drafting='off',**q.effort_keys(c['effort']))
    limit=c['output'] or (38000 if ctx>=65536 else 0)
    if limit: cfg['max_tokens']=limit
    host='127.0.0.1' if c['access']=='local' else '0.0.0.0'
    opts=['--engine','strata','--config',str(ENGINE),'--host',host,'--port',str(c['port']),'--parallel','1','--offline','--strict-model']
    configure(c,cfg,opts)
    return cfg,opts

def preview(c):
    cfg,opts=plan(c)
    from serve import server
    argv=[cfg['exe'],'--serve',*server.engine_args(cfg,cfg['exe'],announce=False)]
    cap=cfg.get('max_tokens')
    output='"max_tokens": '+str(cap) if cap else 'max_tokens 未设置（随剩余窗口）'
    access=c['access']+' '+', '.join(c['allow'] if c['access']=='allow' else [])
    settings={k:cfg[k] for k in ('effort','thinking','reasoning_budget_tokens','sampling') if k in cfg}
    return dict(command=subprocess.list2cmdline(argv),serverCommand='Control · server.main('+subprocess.list2cmdline(opts)+')',
                outputLimit=cap,details=f'Control 配置 · {output}（非引擎命令行参数）\n生成设置 · {json.dumps(settings,ensure_ascii=False)}\n访问控制 · {access.strip()}')

@contextlib.contextmanager
def lock(name):
    with (RUN/name).open('a+b') as f:
        f.seek(0)
        try: msvcrt.locking(f.fileno(),msvcrt.LK_NBLCK,1)
        except OSError: yield False
        else: yield True

def running():
    with lock('worker.lock') as free: return not free

def probe(port,path):
    h=http.client.HTTPConnection('127.0.0.1',port,timeout=1)
    try:
        h.request('GET',path)
        return json.loads(h.getresponse().read(262144))
    finally: h.close()

def status():
    c=validate(saved_config(), strict=False)
    models=[dict(id=m['id'],label=m['label']) for m in catalog().values() if prepared(m['dir'],m['ple'])]
    st=read(STATE) if STATE.exists() else {}
    if not running():
        state='failed' if st.get('state','stopped')!='stopped' else 'stopped'
        with socket.socket() as s:
            s.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
            try: s.bind(('127.0.0.1' if c['access']=='local' else '0.0.0.0',c['port']))
            except OSError: state='external'
        return dict(models=models,options=OPTIONS,config=c,active=None,pid=None,state=state,message={'external':'端口已被外部服务占用','failed':'进程已退出，请查看日志','stopped':'已停止'}[state])
    active=st.get('active')
    if active is not None:
        # Already-running pre-upgrade workers actually used effort=off.
        active=validate({'effort':'off',**active} if active.keys()==BASE_KEYS else active, strict=False)
    state=st.get('state','starting')
    limits={}
    if state=='ready':
        try:
            health=probe(active['port'],'/health')
            served=probe(active['port'],'/v1/models')['data']
            state,limits=classify(active,health,served)
        except (OSError,ValueError,KeyError,IndexError,TypeError,AttributeError,http.client.HTTPException): state='failed'
    return dict(models=models,options=OPTIONS,config=c,active=active,limits=limits,pid=st.get('pid'),state=state,message={'starting':'服务启动中','ready':'服务就绪','sleeping':'接口就绪，模型按需加载','stopping':'正在停止','failed':'健康或型号检查失败','stopped':'已停止'}[state])

def classify(active,health,models):
    expected=active['model']
    ctx=active['context']
    if health.get('status')!='ok' or health.get('model',expected)!=expected or health.get('max_context',ctx)!=ctx:
        return 'failed',{}
    if models:
        model=models[0]
        if model['id']!=expected or model['limit']['context']!=ctx: return 'failed',{}
        if health.get('loaded') is True: return 'ready',model['limit']
        if health.get('loaded') is False and model.get('status',{}).get('value')=='unloaded':
            return 'sleeping',model['limit']
    # During lazy restart Control clears engine.unloaded before reporting READY;
    # without idle-unload /v1/models can briefly be empty (server.py:9905).
    elif (models==[] and (active['lazy'] or active['idleUnload']) and health.get('loaded') is False
          and health.get('model')==expected and health.get('max_context')==ctx):
        return 'sleeping',dict(context=ctx,output=active['output'] or (38000 if ctx>=65536 else ctx-8))
    return 'failed',{}

def tail(path):
    if not path.exists(): return ''
    with path.open('rb') as f:
        f.seek(max(0,f.seek(0,2)-32768))
        return f.read().decode('utf8','replace')

def start(c):
    if running(): raise RuntimeError('实例已在运行，请先停止')
    c=validate(c)
    cfg,opts=plan(c)
    with socket.socket() as sock:
        sock.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
        sock.bind((opts[opts.index('--host')+1],c['port']))
    for name in ['engine','service']:
        path=LOG/(name+'.log')
        if path.exists(): path.replace(path.with_suffix('.previous.log'))
    token=uuid.uuid4().hex
    write(RUN/'launch.json',dict(token=token,active=disk_config(c),hardware=hardware()))
    write(ENGINE,cfg)
    env={k:v for k,v in os.environ.items() if not k.upper().startswith(('STRATA_','DSH_','PYTHON'))}
    for key in ('DSH_STRATA_ROOT','DSH_STRATA_CATALOG'):
        env[key]=os.environ[key]
    with (LOG/'service.log').open('wb') as out:
        p=subprocess.Popen([str(PY),'-E','-s','-B','-X','utf8','-u',str(ADAPTER/'manage.py'),'worker',token],cwd=ROOT,creationflags=subprocess.CREATE_NO_WINDOW,stdin=subprocess.DEVNULL,stdout=out,stderr=out,env=env)
    for _ in range(100):
        if p.poll() is not None: raise RuntimeError('启动失败，请查看日志')
        if STATE.exists() and read(STATE).get('token')==token:
            return dict(message='正在启动按需加载服务' if c['lazy'] else '正在加载模型',pid=p.pid)
        time.sleep(.05)
    raise RuntimeError('启动确认超时，请检查状态')

def dispatch(action):
    if action=='status': return status()
    if action=='logs': return dict(logs='[Control]\n'+tail(LOG/'service.log')+'\n[Engine]\n'+tail(LOG/'engine.log'))
    if action=='stop':
        if not running(): return dict(message='没有受管实例')
        write(RUN/'stop.json',{'token':read(STATE)['token']})
        return dict(message='已请求停止')
    if action not in ('preview','save','start','cmd'): raise ValueError('未知操作')
    if action=='cmd':
        c=saved_config()
        if len(sys.argv)>2: c['model']=LEGACY.get(sys.argv[2].lower(),sys.argv[2])
        if len(sys.argv)>3: c['context']=dict(zip(('16k','32k','64k','128k','200k'),WINDOWS))[sys.argv[3].lower()]
    else:
        raw=sys.stdin.buffer.read(65537).decode('utf-8-sig').strip()
        c=json.loads(raw) if raw else saved_config()
    c=validate(c)
    if action=='preview': return preview(c)
    if action=='save':
        plan(c)
        write(CFG,disk_config(c))
        return dict(message='已保存，下次启动生效')
    return start(c)

if __name__=='__main__':
    action=sys.argv[1] if len(sys.argv)>1 else 'status'
    if action=='worker':
        sys.modules['manage'] = sys.modules[__name__]
        from worker import serve
        with lock('worker.lock') as free:
            if not free: sys.exit(2)
            serve(sys.argv[2])
    else:
        try:
            with contextlib.redirect_stdout(sys.stderr):
                if action in ('save','start','stop','cmd'):
                    with lock('control.lock') as free:
                        if not free: raise RuntimeError('另一项操作进行中')
                        result=dispatch(action)
                else: result=dispatch(action)
            print(json.dumps(dict(ok=True,**result),ensure_ascii=False))
        except Exception as e:
            print(json.dumps(dict(ok=False,error=str(e)),ensure_ascii=False))
            sys.exit(1)
