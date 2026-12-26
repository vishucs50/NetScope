# Q4 · NetScope — CO4 L4 Analyse

## i. Cloud Specifications

The previous project notes supply the planned configuration. Confirm each value before submitting.

|Parameter|Planned configuration or evidence required|
|---|---|
|1. Cloud provider|Amazon Web Services|
|2. Cloud service used|EC2, EBS and CloudWatch console|
|3. Cloud service model|Infrastructure as a Service|
|4. Deployment model|Public cloud, privately accessed dashboard|
|5. Cloud region|ap-south-1, Mumbai, pending confirmation|
|6. Compute specifications|Previously documented t3.small, 2 vCPUs, 2 GiB RAM|
|7. Storage specifications|Previously documented 20 GiB gp3 EBS|
|8. Operating system|Ubuntu, record exact release from preflight|
|9. Network configuration|Record VPC, subnet, interface and approved access path. Existing ports 3000 and 3100. Proposed loopback ports 3200 and 8200|
|10. Security configuration|Check actual security group and SSH source restrictions. NetScope uses administrator sessions and a fixed workload endpoint|
|11. Resource utilization|Insert measured idle and workload CPU, RAM, disk and network values|
|12. Cloud cost|Use actual billing period and usage. Include applicable compute, storage, public IP and data transfer charges. Reusing capacity does not establish a zero bill|

## ii. Steps

1. I inspected the empty workspace and created the Next.js dashboard and Python environment.
2. I sampled cumulative interface counters and calculated rates using elapsed time. I recorded CPU, memory, disk, TCP state and application checks in SQLite.
3. I protected the monitoring API and built time filters, alert rules, recording and replay.
4. I added bounded k6 workloads and compared measurements through summary tables and charts.
5. I built the production frontend and ran the Python tests. I exercised the nine views in Edge at three widths and tested local HTTP traffic.

Deployment remains pending. After approval, follow the README preflight, service installation, tunnel and application verification steps. Add first-person past-tense statements for the steps actually performed, with dates and evidence.

## iii. Source Code

Use short excerpts from these functions and explain their purpose.

|Evidence|Source|
|---|---|
|Metric collection|agent.py, samples and health|
|Bandwidth and packet rates|agent.py, rates, especially delta and elapsed-time division|
|Storage and protected API|api.py, schema, protect, record and state|
|Visualization|app/charts.tsx, Plot and app/dashboard.tsx, Traffic|
|Incidents|api.py, alarm, record and guard|
|Remote workload|client.py, main and load.js, per-vu-iterations|
|Replay and evaluation|api.py, replay, finish and summary plus app/lab.tsx, HistoryView|

## iv. Screenshots

Capture in order. Redact secrets, addresses and account identifiers. Local screenshots in screens/ are development evidence only.

1. Verified EC2 configuration and storage
2. Service status and active monitoring agent
3. Live Overview with timestamp
4. Network Analytics with the EC2 interface
5. Throughput in Mbps and reference utilization only when justified
6. CPU cores, RAM, disk and load
7. Pennywise and ExamShield availability before and after deployment
8. Experiment configuration, active status and laptop client
9. Historical playback paused at a timestamp
10. Evaluation comparison, bars and exported observations
11. CloudWatch at the same UTC interval
12. Python tests, Next build and browser verification

## v. Results

The local smoke test transferred ten 1,024-byte responses successfully. The two local service checks had no response. This test verified the reporting workflow only. No EC2 performance conclusion follows.

Use a row per trial. Export samples, stats and request CSVs before expiry. Record UTC start/end, instance, sampling interval, interface, concurrency, schedule and file bytes alongside each row.

|Trial|Duration s|In/out MB|Mean in/out Mbps|Peak in/out Mbps|CPU mean/peak %|RAM mean/peak %|Mean/P95 ms|Req/s|OK/failed|Error %|
|---|---|---|---|---|---|---|---|---|---|---|

Compare idle, normal, 1/10/25/50-user trials where safe, download, upload and three scheduling trials. Repeat under comparable conditions when possible. Mark aborted, missing and resource-limited trials explicitly. For idle use application check latency and leave test latency blank.

|Spread s|Clients|MB each|Completed|Individual times ms|P95 ms|Peak out Mbps|Payload Mbps|Client window s|Session s|
|---|---|---|---|---|---|---|---|---|---|

Plot time on the horizontal axis and Mbps on the vertical axis. Pair mean/peak CPU and RAM bars with latency charts. Check whether rates changed beyond idle variation. Compare peak reduction, completion time and errors for equal bytes. Explain an increase, decrease or inconclusive result using the actual values. Account for tunnel overhead, sampling boundaries, other applications, limited observations and CloudWatch aggregation. Correlation does not establish causation. A spike alone cannot diagnose a bottleneck.

## vi. Video Demonstration URL

Pending recording. Add the accessible URL after upload.

Show the verified EC2 setup, agent and private dashboard. Explain one byte-counter calculation. Switch interfaces and inspect resource and service health. Run a safe workload from the laptop, replay it, seek to a peak, compare measured trials, export CSV and cross-check CloudWatch. Close with the scheduling trade-off and limitations.

