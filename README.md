# NetScope

Private host monitoring, session playback and controlled workload analysis for one Ubuntu EC2 host. The same code runs locally. Data belongs to the machine running Python.

## Architecture

Browser → localhost:3200 → Next.js App Router rewrite → localhost:8200 → FastAPI → SQLite WAL.
A single worker samples psutil, probes two configured URLs and tracks incident transitions. React, TypeScript, Tailwind, a customized shadcn/ui Button, Lucide and Recharts provide nine dashboard views. An authorized laptop runs client.py → k6 → SSH tunnel → dedicated payload handler. No workload starts at server boot.

## Windows quick start

Install Node 22+ and Python 3.11+ with pip. The optional lab needs k6 on PATH. This checkout already has local dependencies installed. For a fresh copy run in PowerShell

~~~powershell
npm.cmd ci
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
npm.cmd run build
~~~

In terminal one, generate a fresh password. Keep it private.

~~~powershell
$env:ADMIN_PASSWORD = python -c "import secrets; print(secrets.token_urlsafe(24))"
$env:ADMIN_PASSWORD
.\.venv\Scripts\python -m uvicorn api:app --host 127.0.0.1 --port 8200 --workers 1 --no-access-log
~~~

In terminal two run `npm.cmd start` for production or `npm.cmd run dev` for development. Visit http://127.0.0.1:3200 and sign in. Use Ctrl+C in each terminal to stop. Sessions expire after eight hours or a backend restart. Do not publish either listener. Authentication assumes a trusted loopback host or private SSH forwarding.

## Configuration

Set environment variables before starting Python. Never use NEXT_PUBLIC for secrets.

|Variable|Default or meaning|
|---|---|
|ADMIN_PASSWORD|Required, minimum 16 characters|
|DB|scope.db in working directory|
|INTERVAL|2 seconds, clamped to 1–10|
|DAYS|7 days, minimum 1|
|REFERENCE_MBPS|0 disables percentages. Positive value is a configured experimental reference|
|PENNYWISE|http://127.0.0.1:3000/|
|EXAMSHIELD|http://127.0.0.1:3100/|

The server administrator sets the two approved health URLs at installation. Use authorized HTTP(S) URLs without secrets. Restart the API after changing them. The UI accepts no arbitrary destinations. GET probes check headers every roughly ten seconds, with a two-second timeout and no redirect following. HTTP 200–399 counts as available. Verify that a login redirect is an appropriate signal. A failed connection has no latency measurement. Settings stores resource, traffic, failure and automatic cancellation thresholds.

Host throughput equals delta bytes × 8 / elapsed monotonic seconds / 1,000,000. Packet rate equals delta packets / elapsed seconds. Disk rates use decimal MB/s. First measurements, resets and new interfaces yield gaps. Host sums exclude loopback. Virtual adapters can double-count traffic, so choose the EC2 interface in Network Analytics. Percent of reference equals measured Mbps × 100 / reference Mbps. No EC2 capacity is assumed. TCP counts cover visible established sockets. Permissions may restrict visibility. Load averages can be unavailable. Traffic alerts apply to the host.

Use the range menu and adjacent end-time arrow for history. The overview incident feed reflects current incident history. Long ranges aggregate into up to 500 chart points. Peaks and arithmetic means use the underlying samples. Delta totals count intervals ending in the window, so boundaries have one-sample uncertainty. Samples expire even inside old recordings. Export before retention expiry. The UI lists the latest 100 runs and 200 incidents. Traffic Replay supports named recordings up to an hour, seeking, speed and elapsed-time comparison. Select Evaluation for completed experiments and CSV downloads.

## Experiments

1. Check both applications and adjust safety thresholds conservatively. Start an Idle baseline. Wait at least 30 seconds after each experiment.
2. Choose a unique name containing the client location, workload and trial. Queue Normal or Concurrent. From the laptop project directory run `.\.venv\Scripts\python client.py` within two minutes. Enter the same administrator password. The client claims one plan, runs the fixed load.js and posts timings. Use the SSH tunnel below for genuine off-host traffic. A local smoke test exercises loopback only. Host counters still include background traffic.
3. Normal uses one user. Concurrent allows 1, 10, 25 or 50. Begin at 1 and inspect headroom before increasing. Runs target 10, 30 or 60 seconds with per-user pacing and at most 600 requests. The request budget slows longer high-concurrency trials. Compare equal durations and report achieved requests/s.
4. Download and Upload each perform three synthetic transfers of 1, 5 or 10 decimal MB each. Uploads are length checked and discarded. Scheduled uses three identical downloads starting together or spread across 30 or 60 seconds. Keep size, host, tunnel and client constant. Disable SSH compression. Compare outgoing peaks, successful transfers, individual times, P95 and total window. A smaller peak may cost longer completion time. Determine the outcome from observations.
5. Stop cancels authorization for subsequent transfers. In-flight transfers can finish. A sleeping client exits on its next rejected request. Lost reports time out. Only one active session is allowed. A short observation tail gives the collector time to sample quick transfers. Session duration includes orchestration. Client transfer window runs from approximate first request start to last completion. Test bytes count successful payloads only. P95 uses nearest rank. Client timestamps use elapsed k6 time aligned to claim and can differ by startup latency. Repeated application check values in samples are held until the next check. Pearson r requires at least ten paired, varying observations. Correlation does not establish causation.

## Verification

~~~powershell
.\.venv\Scripts\python -m pytest -q
npm.cmd run build
.\.venv\Scripts\python verify.py
~~~

verify.py needs free ports, Edge, k6 and a production build. It starts temporary services with an in-memory database, runs ten local requests if safe, exercises Playwright, writes screens/ and stops both services. Use a quiet machine. The browser workflow assumes a successful smoke run. No cloud tests are included.

## EC2 deployment runbook — pending approval

1. Obtain approval and confirm the instance ID, region, type, OS, EBS settings, security group, current costs and available headroom. Compare the EC2 console against the assignment guide. Run `sh deploy/check.sh` remotely before installation. Record HTTP codes, timings and port ownership. Stop if resources or ports conflict. Keep existing processes, firewall rules and reverse proxies unchanged.
2. Use an existing compatible system Node and Python with venv. Verify /usr/bin/node or adjust the web unit. Build on a compatible Linux machine if the small instance cannot safely build. Transfer source, lockfile and deployment files to a new /opt/netscope directory. Exclude Windows dependencies, local DBs, screenshots, logs and secrets. In that directory, as the deployment account, run

~~~sh
npm ci
npm run build
python3 -m venv .venv
.venv/bin/python -m pip install -r requirements.txt
sudo useradd --system --home-dir /var/lib/netscope --shell /usr/sbin/nologin netscope
sudo install -m 600 /dev/null /etc/netscope.env
sudoedit /etc/netscope.env
~~~

Use a fresh account and environment file only on first installation. Set ADMIN_PASSWORD to a private random value and add optional variables as KEY=value lines. Keep application code readable by the service user. The API unit sets DB in /var/lib/netscope.

~~~sh
sudo install -m 644 deploy/netscope-*.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now netscope-api netscope-web
sudo systemctl status netscope-api netscope-web
sudo journalctl -u netscope-api -u netscope-web -n 50
ss -ltn
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3000/
curl -sS -o /dev/null -w '%{http_code}\n' http://127.0.0.1:3100/
~~~

Compare to preflight and check the original user flows. On regression stop only netscope-web and netscope-api. Restart with `sudo systemctl restart netscope-api netscope-web`. Interrupted runs are marked on startup. Back up with `sudo sqlite3 /var/lib/netscope/scope.db ".backup '/var/lib/netscope/backup.db'"`. Copy the backup to protected storage. To restore, stop NetScope, preserve the existing database and its WAL/SHM companions together, install the backup as scope.db owned by netscope with mode 600 in a clean state directory and restart.

3. On the laptop, stop local NetScope first and substitute the authorized SSH host.

~~~sh
ssh -N -o ExitOnForwardFailure=yes -o Compression=no -L 127.0.0.1:3200:127.0.0.1:3200 -L 127.0.0.1:8200:127.0.0.1:8200 ubuntu@EC2_HOST
~~~

Open the same localhost dashboard. No new public ports are required. deploy/nginx.conf is an optional private listener if separately approved. Check port 3280 and nginx -t before use. Forward local 3200 to remote 3280 in that case.

## CloudWatch console fallback

No AWS credentials or CloudWatch API access were supplied. In the authorized CloudWatch console choose the instance's region, Metrics, EC2, per-instance metrics and filter by InstanceId. Match UTC timestamps. Choose CPUUtilization Average and NetworkIn, NetworkOut, NetworkPacketsIn and NetworkPacketsOut Sum where available. Record the actual period in seconds. Divide summed bytes by that period and multiply by 8/1e6 for Mbps. Divide packet totals by that period for packets/s. Aggregate agent samples into the same complete periods. Short tests can be diluted across periods. Check gaps, background SSH traffic and interface scope before interpreting differences. Do not enable paid detailed monitoring for this exercise. No CloudWatch data appears automatically in NetScope.

