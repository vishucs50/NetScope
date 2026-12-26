import itertools, collections
import asyncio, csv, io, json, math, os, secrets, sqlite3, statistics, time, traceback
from contextlib import asynccontextmanager
from typing import Literal
from fastapi import FastAPI, HTTPException, Request, Response
from pydantic import BaseModel, Field
from agent import samples, interval, apps, health

db=sqlite3.connect(os.getenv('DB','scope.db'),check_same_thread=False)
db.row_factory=sqlite3.Row
sql=db.execute
db.executescript("""
pragma journal_mode=WAL;
create table if not exists samples(t real primary key,data text);
create table if not exists interfaces(name text primary key);
create table if not exists apps(name text primary key,url text);
create table if not exists checks(t real primary key,name text,data text);
create table if not exists rules(name text primary key,value real);
create table if not exists incidents(id integer primary key,name text,start real,detail text,ack real,end real);
create index if not exists alarms on incidents(start);
create table if not exists runs(id integer primary key autoincrement,name text,start real,end real,status text,config text,summary text);
create index if not exists history on runs(start);
""")
def rows(q,*args): return [dict(x) for x in sql(q,args)]
def require(ok,msg='Unavailable',code=400):
    if not ok: raise HTTPException(code,msg)

rules={'cpu':80,'ram':85,'disk':90,'traffic Mbps':100,'latency ms':800,'failures':2,'stop CPU':90,'stop RAM':92}
rules.update(dict(sql('select * from rules')))
capacity=float(os.getenv('REFERENCE_MBPS',0))
days=max(1,int(os.getenv('DAYS',7)))
checks={}
latest={}
active={}
clients={}
attempts=[]
reads=[]
secret=os.getenv('ADMIN_PASSWORD','')
local_hash=None
if not secret and os.name=='nt' and os.path.isfile('.env.netscope-hash'):
    from pathlib import Path
    local_hash=bytes.fromhex(Path('.env.netscope-hash').read_text('ascii').strip())

def password_matches(password):
    if local_hash:
        import hashlib
        candidate=hashlib.scrypt(password.encode(),salt=local_hash[:16],n=32768,r=8,p=1,maxmem=67108864)
        return secrets.compare_digest(candidate,local_hash[16:])
    return bool(secret) and secrets.compare_digest(password.encode(),secret.encode())
def project(m,nic=''):
    nets=m.pop('net')
    selected=[nets[nic]] if nic in nets else ([] if nic else list(nets.values()))
    for k in next(iter(selected),{}):
        vals=[r[k] for r in selected]
        m[k]=sum(vals) if None not in vals else None
    return m

def series(a,b,nic=''):
    return [project(json.loads(r[0]),nic) for r in sql('select data from samples where t between ? and ? order by t',(a,b))]

def values(data,k): return [x[k] for x in data if x.get(k)!=None]
def mean(v): return statistics.fmean(v) if v else None
def summary(data,requests,duration):
    s={'Duration s':duration,'Samples':len(data)}
    for k,u in [('down','Mbps'),('up','Mbps'),('cpu','%'),('ram','%')]:
        v=values(data,k)
        s['Mean '+k+' '+u]=mean(v)
        s['Peak '+k+' '+u]=max(v,default=None)
    for k in ('received','sent'):
        v=values(data,k)
        s[k+' bytes']=sum(v) if v else None
    lat=sorted(values(requests,'ms'))
    count=len(requests)
    ok=sum(x['ok'] for x in requests)
    if requests:
        elapsed=max(x['t'] for x in requests)-min(x['t']-x['ms']/1000 for x in requests)
        s['Client transfer window s']=elapsed
        s['Payload Mbps over window']=sum(x['bytes'] for x in requests)*8e-6/elapsed if elapsed>0 else None
    s.update({'Requests':count,'Success':ok,'Failed':count-ok,'Requests/s':count/duration if duration else None,
              'Error %':100*(count-ok)/count if count else None,'Mean latency ms':mean(lat),
              'P95 ms':lat[math.ceil(.95*len(lat))-1] if lat else None,
              'Test payload bytes':sum(x['bytes'] for x in requests)})
    for app in apps: s[app+' mean ms']=mean(values(data,app))
    for k in ('cpu','ram','latency'):
        pairs=[(x['down']+x['up'],x[k]) for x in data if all(x.get(j)!=None for j in ('down','up',k))]
        if len(pairs)>=10:
            try: s['Traffic r / '+k]=statistics.correlation(*zip(*pairs))
            except statistics.StatisticsError: pass
    return s

def alarm(name,bad,detail=''):
    old=sql('select id from incidents where name=? and end is null',(name,)).fetchone()
    if bad and not old:
        sql('insert into incidents(name,start,detail) values(?,?,?)',(name,time.time(),detail))
    elif old and bad is False:
        sql('update incidents set end=? where id=?',(time.time(),old[0]))

def unsafe():
    return not latest or time.time()-latest['t']>interval*3+2 or any(latest.get(k,101)>=rules['stop '+k.upper()] for k in ('cpu','ram'))

def finish(status):
    now=time.time()
    a=active['start']
    req=active['requests']
    data=series(a,now)
    for x in data:
        batch=[r['ms'] for r in req if x['t']-x['dt']<r['t']<=x['t']]
        x['latency']=mean(batch)
    result=summary(data,req,now-a)
    sql('update runs set end=?,status=?,summary=? where id=?',(now,status,json.dumps(dict(stats=result,requests=req)),active['id']))
    active.clear()
    db.commit()

def record(m):
    global latest
    x=project(m.copy())
    for k in ('cpu','ram','disk'):
        if k in x: alarm(k.upper()+' high',x[k]>=rules[k],str(x[k])+'%')
    if x.get('down')!=None:
        m['spike']=max(x['down'],x['up'])>=rules['traffic Mbps']
        alarm('Traffic spike',m['spike'],f"{x['down']:.3f} in / {x['up']:.3f} out Mbps")
    for name,h in checks.items():
        m[name]=h['ms']
        alarm(name+' unavailable',h['failures']>=rules['failures'],str(h['code'] or 'No response'))
        alarm(name+' slow',h['ms']!=None and h['ms']>=rules['latency ms'],str(h['ms'])+' ms')
    sql('insert or replace into samples values(?,?)',(m['t'],json.dumps(m)))
    db.executemany('insert or ignore into interfaces values(?)',[(n,) for n in m['net']])
    latest=m
    alarm('Agent disconnected',False)
    db.commit()

async def monitor():
    gen=samples()
    tick=0
    while True:
        start=time.monotonic()
        try:
            record(await asyncio.to_thread(next,gen))
            if tick%300==0:
                for table,key in [('samples','t'),('checks','t'),('runs','end'),('incidents','end')]:
                    sql(f'delete from {table} where {key}<?',(time.time()-days*86400,))
                db.commit()
            tick+=1
        except Exception:
            traceback.print_exc()
            gen=samples()
        await asyncio.sleep(max(.05,interval-time.monotonic()+start))

async def probe(name,url):
    while True:
        h=await asyncio.to_thread(health,url,checks.get(name,{}).get('failures',0))
        checks[name]=h
        sql('insert or replace into checks values(?,?,?)',(h['t'],name,json.dumps(h)))
        db.commit()
        await asyncio.sleep(10)

def guard():
    now=time.time()
    stale=now-latest.get('t',boot)>interval*3+2
    if stale: alarm('Agent disconnected',True,'Sample overdue')
    if active:
        if active['kind']!='Recording' and unsafe(): finish('Safety stop')
        elif now>=active['deadline']: finish('Completed' if active['kind'] in ('Idle','Recording') else 'Timed out')
    db.commit()
async def watchdog():
    while True:
        guard()
        await asyncio.sleep(.5)

boot=time.time()
@asynccontextmanager
async def lifespan(app):
    require(len(secret)>=16 or bool(local_hash),'Set ADMIN_PASSWORD (16+ characters)')
    sql("update runs set end=?,status='Interrupted' where end is null",(time.time(),))
    db.executemany('insert or replace into apps values(?,?)',apps.items())
    jobs=[asyncio.create_task(c) for c in [monitor(),watchdog(),*[probe(*item) for item in apps.items()]]]
    yield
    for j in jobs: j.cancel()

app=FastAPI(lifespan=lifespan,docs_url=None,redoc_url=None,openapi_url=None)
@app.middleware('http')
async def protect(r:Request,next_call):
    now=time.time()
    if r.url.hostname not in ('localhost','127.0.0.1','testserver'):return Response(status_code=403)
    if r.method!='GET' and r.headers.get('x-scope')!='1': return Response(status_code=403)
    if r.url.path=='/api/login':
        attempts[:]=[t for t in attempts if t>now-60]
        if len(attempts)>=10:return Response(status_code=429)
        attempts.append(now)
    elif r.url.path=='/api/payload':
        if not active.get('token') or r.headers.get('x-run')!=active['token']:return Response(status_code=403)
    elif clients.get(r.cookies.get('scope'),0)<now:return Response(status_code=401)
    if r.url.path not in ('/api/payload','/api/login'):
        reads[:]=[t for t in reads if t>now-60]
        if len(reads)>=240: return Response(status_code=429)
        reads.append(now)
    res=await next_call(r)
    res.headers['Cache-Control']='no-store'
    return res

@app.post('/api/login')
async def login(body:dict,response:Response):
    require(await asyncio.to_thread(password_matches,str(body.get('password'))),'Invalid password',401)
    token=secrets.token_hex(32)
    for old in list(clients):
        if clients[old]<time.time(): clients.pop(old)
    clients[token]=time.time()+28800
    response.set_cookie('scope',token,httponly=True,samesite='strict',max_age=28800)
    return True
@app.post('/api/logout')
async def logout(r:Request):
    clients.pop(r.cookies.get('scope'),None)
    return True

@app.get('/api/state')
async def state(seconds:int=300,end:float=0,nic:str=''):
    b=end or time.time()
    a=b-min(max(seconds,10),86400)
    count=sql('select count(*) from samples where t between ? and ?',(a,b)).fetchone()[0]
    stride=max(1,math.ceil(count/500))
    chart=[]
    last={}
    sums=collections.Counter()
    counts=collections.Counter()
    peaks={}
    stream=(project(json.loads(r[0]),nic) for r in sql('select data from samples where t between ? and ? order by t',(a,b)))
    while block:=list(itertools.islice(stream,stride)):
        last=block[-1]
        for sample in block:
            for k in ('down','up','received','sent'):
                val=sample.get(k)
                if val is not None:
                    sums[k]+=val
                    counts[k]+=1
                    peaks[k]=max(peaks.get(k,0),val)
        if len(chart)%10==0: await asyncio.sleep(0)
        point=block[-1].copy()
        if stride>1:
            for k in ('down','up','cpu','ram','read','write','inPps','outPps','Pennywise','ExamShield'):
                point[k]=mean(values(block,k))
            point['spike']=any(x.get('spike') for x in block)
        chart.append(point)
    stats={'Duration s':b-a,'Samples':count}
    for k in ('down','up'):
        stats['Mean '+k+' Mbps']=sums[k]/counts[k] if counts[k] else None
        stats['Peak '+k+' Mbps']=peaks.get(k)
    for k in ('received','sent'):
        stats[k+' bytes']=sums.get(k)
    services={}
    for name in apps:
        history=[json.loads(r[0]) for r in sql('select data from checks where name=? and t between ? and ? order by t',(name,a,b))]
        services[name]=dict(last=history[-1] if history else {},avg=mean(values(history,'ms')),availability=mean([100*x['ok'] for x in history]),failed=[x for x in history if not x['ok']][-5:])
    recent=sql("select summary from runs where status='Completed' and json_extract(config,'$.kind')!='Recording' order by id desc limit 1").fetchone()
    return dict(recent=json.loads(recent[0])['stats'] if recent else None,data=chart,last=last,stats=stats,services=services,interval=interval,days=days,
        stale=time.time()-latest.get('t',0)>interval*3+2,interfaces=[x[0] for x in sql('select name from interfaces')],
        incidents=rows('select * from incidents order by end is null desc,start desc limit 200'),rules=rules,capacity=capacity,
        runs=rows('select id,name,start,end,status,config from runs order by id desc limit 100'),
        active={k:v for k,v in active.items() if k not in ('token','requests')},stride=stride)

@app.post('/api/rules')
async def change(body:dict[str,float]):
    for k,v in body.items(): require(k in rules and 0<v<=(1000000 if k in ('traffic Mbps','latency ms') else 100))
    rules.update(body)
    db.executemany('insert or replace into rules values(?,?)',body.items())

    db.commit()
    return True

@app.post('/api/incident/{ident}/{action}')
async def incident(ident:int,action:Literal['ack','end']):
    sql(f'update incidents set {action}=? where id=?',(time.time(),ident))
    db.commit()
    return True

class Plan(BaseModel):
    model_config={"extra":"forbid"}
    name:str=Field(min_length=1,max_length=64,pattern=r'^[\w][\w .-]*$')
    kind:Literal['Recording','Idle','Normal','Concurrent','Download','Upload','Scheduled']
    users:Literal[1,10,25,50]=1
    duration:Literal[10,30,60]=10
    size:Literal[1,5,10]=1
    delay:Literal[0,30,60]=0

@app.post('/api/start')
async def start(plan:Plan):
    require(not active,'Another session is active')
    now=time.time()
    kind=plan.kind
    if kind!='Recording':
        require(not unsafe(),'Wait for safe CPU, memory and fresh samples')
        last=sql("select max(end) from runs where json_extract(config,'$.kind')!='Recording'").fetchone()[0]
        require(not last or now-last>=30,'Allow 30 seconds for recovery')
    conf=plan.model_dump()
    duration=3600 if kind=='Recording' else plan.duration if kind=='Idle' else 120
    status='Running' if kind in ('Idle','Recording') else 'Waiting for k6'
    ident=sql('insert into runs(name,start,status,config) values(?,?,?,?)',(plan.name,now,status,json.dumps(conf))).lastrowid
    active.update(**conf,id=ident,start=now,status=status,deadline=now+duration,requests=[])
    db.commit()
    return ident

@app.post('/api/stop')
async def stop():
    require(active,'No active run')
    finish('Completed' if active['kind']=='Recording' else 'Cancelled')
    return True

@app.get('/api/run/{ident}')
async def replay(ident:int,export:Literal['','samples','stats','requests']=''):
    found=rows('select * from runs where id=? and end is not null',ident)
    require(found,'Run unavailable',404)
    r=found[0]
    data=series(r['start'],r['end'])
    result=json.loads(r['summary'] or '{"stats":{},"requests":[]}')
    if export:
        items={'samples':data,'stats':[result['stats']],'requests':result['requests']}[export]
        out=io.StringIO()
        writer=csv.DictWriter(out,fieldnames=list(dict.fromkeys(k for x in items for k in x)))
        writer.writeheader()
        writer.writerows(items)
        return Response(out.getvalue(),media_type='text/csv',headers={'Content-Disposition':f'attachment; filename=scope-{ident}-{export}.csv'})
    return dict(**result,data=data,run=r)

@app.post('/api/claim')
async def claim():
    require(active.get('status')=='Waiting for k6' and not unsafe(),'Queue an experiment first')
    now=time.time()
    file=active['kind'] in ('Upload','Download','Scheduled')
    delay=active['delay'] if active['kind']=='Scheduled' else 0
    limit=delay+25 if file else active['duration']+15
    active.update(start=now,deadline=now+limit,status='Running',remaining=3 if file else 600,
                  token=secrets.token_hex(32))
    sql("update runs set status='Running',start=? where id=?",(now,active['id']))
    db.commit()
    return active

@app.api_route('/api/payload',methods=['GET','POST'])
async def payload(r:Request):
    require(active.get('remaining',0)>0 and time.time()<active['deadline'] and not unsafe(),'Run stopped',429)
    upload=active['kind']=='Upload'
    require(upload==(r.method=='POST'))
    active['remaining']-=1
    n=active['size']*1000000
    if upload:
        require(r.headers.get('content-length')==str(n))
        total=0
        async for chunk in r.stream():
            total+=len(chunk)
            require(total<=n)
        require(total==n)
        return Response(status_code=204)
    return Response(b'x'*(n if active['kind'] in ('Download','Scheduled') else 1024),media_type='application/octet-stream')

class Observation(BaseModel):
    ms:float=Field(ge=0,le=30000)
    offset:float=Field(ge=0,le=100)
    ok:bool

@app.post('/api/report/{ident}')
async def report(ident:int,body:list[Observation]):
    require(active.get('id')==ident and active.get('token') and 0<len(body)<=600)
    file=active['kind'] in ('Upload','Download','Scheduled')
    require(not file or len(body)<=3)
    size=active['size']*1000000 if file else 1024
    active['requests']=[dict(t=active['start']+o.offset,ms=o.ms,ok=o.ok,bytes=size if o.ok else 0) for o in body]
    finish('Completed')
    db.commit()
    return True

