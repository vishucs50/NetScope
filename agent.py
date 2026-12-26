import os, time, psutil as p, httpx, collections
from contextlib import suppress

interval = max(1, min(10, float(os.getenv("INTERVAL", "2"))))
apps = {name: os.getenv(name.upper(), f"http://127.0.0.1:{port}/")
        for name, port in [('Pennywise',3000),('ExamShield',3100)]}

def rates(current, previous, dt):
    result = {}
    for name, row in current.items():
        old = previous.get(name)
        reset = not old or dt <= 0 or any(a<b for a,b in zip(row[:4],old[:4]))
        delta = [None]*4 if reset else [a-b for a,b in zip(row,old)]
        result[name] = dict(rx=row[0], tx=row[1], errors=row[4], drops=row[5],
                            received=delta[0], sent=delta[1])
        for i,key in enumerate(('down','up','inPps','outPps')):
            result[name][key] = None if reset else delta[i]*(8e-6 if i<2 else 1)/dt
    return result

def health(url, failures):
    start = time.monotonic()
    code = ms = None
    with suppress(httpx.HTTPError, ValueError):
        with httpx.stream('GET',url,timeout=2,trust_env=False,follow_redirects=False) as r:
            code = r.status_code
            ms = (time.monotonic()-start)*1000
    ok = code is not None and 200 <= code < 400
    return dict(t=time.time(),code=code,ms=ms,ok=ok,failures=0 if ok else failures+1)

def samples():
    previous, last, disk = {}, None, None
    p.cpu_percent()
    p.cpu_percent(percpu=True)
    while True:
        now = time.monotonic()
        dt = now-last if last else 0
        m = dict(t=time.time(),dt=dt,uptime=time.time()-p.boot_time(),net={})
        with suppress(Exception):
            current = {n:[c.bytes_recv,c.bytes_sent,c.packets_recv,c.packets_sent,
                          c.errin+c.errout,c.dropin+c.dropout]
                       for n,c in p.net_io_counters(pernic=True,nowrap=False).items()
                       if n!='lo' and 'loopback' not in n.lower()}
            m['net']=rates(current,previous,dt)
            previous=current
        if not m['net']: previous={}
        with suppress(Exception):
            mem=p.virtual_memory()
            m.update(ram=mem.percent,used=mem.used,available=mem.available)
        with suppress(Exception):
            m['disk']=p.disk_usage(os.path.abspath(os.sep)).percent
        with suppress(Exception):
            m['load']=os.getloadavg()
        with suppress(Exception):
            if last: m.update(cpu=p.cpu_percent(),cores=p.cpu_percent(percpu=True))
        with suppress(Exception):
            counts=collections.Counter(c.status for c in p.net_connections(kind='tcp'))
            m.update(states=counts,tcp=counts['ESTABLISHED'])
        old,disk=disk,None
        with suppress(Exception):
            disk=p.disk_io_counters(nowrap=False)
            if old and disk:
                for k in ('read','write'):
                    d=getattr(disk,k+'_bytes')-getattr(old,k+'_bytes')
                    if d>=0: m[k]=d/dt/1e6
        last=now
        yield m

