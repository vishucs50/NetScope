"""Run once on the laptop after queuing a test. Connect only to loopback."""
import getpass, json, os, subprocess, time
import httpx

def main():
    with httpx.Client(base_url='http://127.0.0.1:8200/api/',trust_env=False,headers={'X-Scope':'1'}) as c:
        c.post('login',json={'password':os.getenv('ADMIN_PASSWORD') or getpass.getpass()}).raise_for_status()
        plan=c.post('claim').raise_for_status().json()
        env=dict(os.environ,PLAN=json.dumps(plan),K6_NO_USAGE_REPORT='true')
        env.pop('ADMIN_PASSWORD',None)
        start=time.monotonic()
        result=subprocess.run(['k6','run','--quiet','--log-format','raw','--log-output','stdout','load.js'],
                              capture_output=True,text=True,env=env,timeout=95,check=True)
        observations=[json.loads(line[6:]) for line in result.stdout.splitlines() if line.startswith('SCOPE ')]
        time.sleep(max(0,4-(time.monotonic()-start)))
        c.post('report/'+str(plan['id']),json=observations).raise_for_status()
        print('Saved',len(observations),'observations')
if __name__=='__main__': main()

