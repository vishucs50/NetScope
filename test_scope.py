import os,time,pytest,httpx
os.environ.update(DB=':memory:',ADMIN_PASSWORD='test-credentials-only')
from fastapi.testclient import TestClient
import api as a
from agent import rates,health

@pytest.fixture
def client():
    for t in ('samples','runs','incidents'):a.sql('delete from '+t)
    a.active.clear()
    a.attempts.clear()
    a.latest=dict(t=time.time(),cpu=10,ram=20)
    c=TestClient(a.app,headers={'X-Scope':'1'})
    assert c.post('/api/login',json={'password':a.secret}).is_success
    return c

@pytest.mark.parametrize('dt,expected',[(2,4),(1,8),(0,None),(4,2)])
def test_rate(dt,expected):
    r=rates({'x':[1000000,2000000,100,40,0,0]},{'x':[0]*6},dt)['x']
    assert r['down']==expected
    if dt: assert r['outPps']==40/dt and r['up']==expected*2

def test_missing_and_reset():
    for prev in ({},{'y':[0]*6},{'x':[10]*6}):
        assert rates({'x':[0]*6},prev,5)['x']['down'] is None

def test_summary():
    x=a.summary([dict(cpu=10,received=9),dict(cpu=20,received=2)],[dict(t=1,ms=3,ok=True,bytes=9)],2)
    assert x['Client transfer window s']==pytest.approx(.003)
    assert x['Mean cpu %']==15 and x['received bytes']==11 and x['P95 ms']==3

def test_range(client):
    for i in range(501):
        n=dict(down=i,up=i,received=i,sent=i)
        a.record(dict(t=time.time()-502+i,net={'test':n}))
    result=client.get('/api/state?seconds=600').json()
    assert result['stats']['Mean down Mbps']==250
    assert result['last']['up']==500
    assert len(result['data'])==251

def test_auth():
    c=TestClient(a.app)
    assert c.get('/api/state').status_code==401
    assert c.post('/api/stop').status_code==403

def test_alerts(client):
    for cpu in (90,95,1):a.record(dict(t=time.time(),cpu=cpu,net={}))
    rows=a.rows('select * from incidents')
    assert len(rows)==1 and rows[0]['end']

def test_plan(client):
    for key in ('size','duration','users','kind'):
        assert client.post('/api/start',json={'name':'x','kind':'Idle',key:999}).status_code==422

def test_cancel(client):
    client.post('/api/start',json={'name':'x','kind':'Upload'})
    token=client.post('/api/claim').json()['token']
    client.headers['X-Run']=token
    assert client.post('/api/payload',content=b'x').status_code==400
    client.post('/api/stop')
    assert client.get('/api/payload').status_code==403
    assert client.get('/api/state').json()['runs'][0]['status']=='Cancelled'

def test_safety(client):
    client.post('/api/start',json={'name':'x','kind':'Idle'})
    a.latest['cpu']=100
    a.guard()
    assert not a.active

def test_replay_export(client):
    ident=client.post('/api/start',json={'name':'x','kind':'Recording'}).json()
    for i in range(3):
        time.sleep(.002)
        a.record(dict(t=time.time(),cpu=i,dt=1,net={}))
    client.post('/api/stop')
    path='/api/run/'+str(ident)
    assert [x['cpu'] for x in client.get(path).json()['data']]==[0,1,2]
    assert len(client.get(path+'?export=samples').text.splitlines())==4

def test_probe(monkeypatch):
    monkeypatch.setattr(httpx,'stream',lambda *a,**k: (_ for _ in ()).throw(httpx.ConnectError('offline')))
    assert health('http://127.0.0.1',1)['failures']==2

