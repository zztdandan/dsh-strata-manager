"""Private lifecycle adapter for the pinned Strata Control 0.1.95. Run via manage.py."""
import _thread, ctypes, os, subprocess, threading, time
from manage import RUN, STATE, RT, read, write, validate, allowed, plan, ENGINE


def contain():
    # JobObjectExtendedLimitInformation: BasicLimitInformation.LimitFlags at offset 16 (Win64).
    kernel=ctypes.WinDLL('kernel32',use_last_error=True)
    kernel.CreateJobObjectW.restype=ctypes.c_void_p
    job=ctypes.c_void_p(kernel.CreateJobObjectW(None,None))
    buf=ctypes.create_string_buffer(144)
    ctypes.c_uint32.from_buffer(buf,16).value=0x2000  # KILL_ON_JOB_CLOSE
    if not job or not kernel.SetInformationJobObject(job,9,buf,len(buf)) or not kernel.AssignProcessToJobObject(job,ctypes.c_void_p(-1)):
        raise ctypes.WinError(ctypes.get_last_error())
    # Retain the sole, non-inheritable job handle until process exit.


def serve(token):
    job=read(RUN/'launch.json')
    if job['token']!=token: raise RuntimeError('Stale launch')
    c=validate(job['active'])
    def state(value): write(STATE,dict(job,pid=os.getpid(),state=value))
    state('starting')
    contain()
    # Reuse the launcher's probe even if nvidia-smi temporarily becomes unavailable.
    cfg,opts=plan(c,job.get('hardware'))
    if cfg!=read(ENGINE): raise RuntimeError('Launch config changed')
    os.chdir(RT)
    from serve import server
    # Never terminate engines discovered by executable name, even after a crash.
    server.end_leftover_engines=lambda *a,**kw: None
    class Restricted(server.Server):
        def verify_request(self,sock,address):
            return allowed(c,address[0]) and super().verify_request(sock,address)
    server.Server=Restricted
    handler=server.make_handler
    def limited_handler(svc):
        class Handler(handler(svc)):
            def parse_request(self):
                if not super().parse_request(): return False
                if not self.client_address[0].startswith('127.'):
                    route=(self.command,self.path.partition('?')[0])
                    if route not in {('GET','/v1/models'),('GET','/health'),('POST','/v1/chat/completions'),('POST','/tokenize')}:
                        self.close_connection=True
                        self.send_error(403)
                        return False
                return True
        return Handler
    server.make_handler=limited_handler
    if 'max_tokens' in cfg:
        prepare=server.Service.prepare
        def limited(self,messages,tools,kwargs,max_new=None,*a,**kw):
            cap=cfg['max_tokens']
            return prepare(self,messages,tools,kwargs,min(cap,max_new) if max_new and max_new>0 else cap,*a,**kw)
        server.Service.prepare=limited
    popen=server.popen
    def launch(what,args,*a,**kw):
        if args[0]==cfg['exe']: print('[argv]',subprocess.list2cmdline(args),flush=True)
        return popen(what,args,*a,**kw)
    server.popen=launch
    def watch():
        stop=RUN/'stop.json'
        while True:
            time.sleep(.25)
            if stop.exists() and read(stop)['token']==token:
                state('stopping')
                _thread.interrupt_main()
                time.sleep(45)
                os._exit(3)
    def event(kind,data):
        if kind in ('ready','stopping'): state(kind)
    threading.Thread(target=watch,daemon=True).start()
    try:
        rc=server.main(opts,lifecycle_event=event)
    except KeyboardInterrupt:
        rc=0
    except BaseException:
        state('failed')
        raise
    state('failed' if rc else 'stopped')
