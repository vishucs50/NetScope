import os,subprocess,time,secrets,sys,httpx,socket
for port in (8200,3200):
    with socket.socket() as s:s.bind(('127.0.0.1',port))
os.environ.update(ADMIN_PASSWORD=secrets.token_hex(24),DB=':memory:',INTERVAL='1')
worker=subprocess.Popen([sys.executable,'-m','uvicorn','api:app','--port','8200','--no-access-log'])
web=subprocess.Popen(['node','node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3200'])
try:
    time.sleep(5)
    with httpx.Client(base_url='http://127.0.0.1:8200/api/',headers={'X-Scope':'1'},trust_env=False) as c:
        c.post('login',json={'password':os.environ['ADMIN_PASSWORD']}).raise_for_status()
        r=c.post('start',json=dict(name='Local check',kind='Normal'))
        print(r.text,flush=True)
        if r.is_success:
            subprocess.run([sys.executable,'client.py'],check=True)
            print(c.get('run/1').json()['stats'],flush=True)
    subprocess.run(['node','browser.mjs'],check=True)
finally:
    worker.terminate()
    web.terminate()

