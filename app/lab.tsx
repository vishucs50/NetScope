import { useState, useEffect } from "react";
import { api, Traffic, Resources } from "./dashboard";
import { Plot, date, fmt } from "./charts";
import { Button } from "./ui/button";
const kinds = [
  "Idle",
  "Normal",
  "Concurrent",
  "Download",
  "Upload",
  "Scheduled",
];
function Controls({ s, act, record = false }: any) {
  const [kind, K] = useState(record ? "Recording" : "Idle");
  const a = s.active,
    i = kinds.indexOf(kind);
  const select = (key: string, title: string, list: number[]) => (
    <label>
      {title}
      <select name={key}>
        {list.map((n) => (
          <option key={n}>{n}</option>
        ))}
      </select>
    </label>
  );
  if (a.id)
    return (
      <div>
        <b>
          {a.name} · {a.status}
        </b>
        <progress
          value={Math.max(0, Date.now() / 1000 - a.start)}
          max={a.deadline - a.start}
        />
        {a.status === "Waiting for k6" && (
          <p>
            Run <code>python client.py</code> on the authorized laptop within
            two minutes.
          </p>
        )}
        <Button
          onClick={() => {
            if (confirm("Stop this session?"))
              act("stop", {}, "Session stopped");
          }}
        >
          Stop {a.kind}
        </Button>
      </div>
    );
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        act(
          "start",
          {
            kind,
            ...Object.fromEntries(
              Array.from(new FormData(e.currentTarget), ([k, v]) => [
                k,
                k === "name" ? v : Number(v),
              ]),
            ),
          },
          "Session created",
        );
      }}
    >
      <label>
        Session name
        <input
          name="name"
          required
          maxLength={64}
          placeholder="Morning baseline"
        />
      </label>
      {!record && (
        <>
          <label>
            Experiment
            <select value={kind} onChange={(e) => K(e.target.value)}>
              {kinds.map((k) => (
                <option key={k}>{k}</option>
              ))}
            </select>
          </label>
          {i < 3 && select("duration", "Duration (s)", [10, 30, 60])}
          {i === 2 && select("users", "Virtual users", [1, 10, 25, 50])}
          {i >= 3 && select("size", "MB per file · 3 transfers", [1, 5, 10])}
          {i === 5 &&
            select("delay", "Spread over (s) · 0 = simultaneous", [0, 30, 60])}
          <p>
            {
              [
                "Measure background utilization without test traffic.",
                "Measure a single client at up to one request per second.",
                "Compare latency across clients. Limit of 600 requests per run.",
                "Measure outgoing traffic.",
                "Measure incoming traffic.",
                "Compare equal payloads across schedules. Check peak rate against total duration.",
              ][i]
            }
          </p>
        </>
      )}
      <Button>
        {record ? "Start recording" : i ? "Queue for k6" : "Start baseline"}
      </Button>
    </form>
  );
}
export function Lab({ s, act }: any) {
  return (
    <>
      <div className="split">
        <section>
          <Traffic data={s.data} />
          <Resources data={s.data} />
        </section>
        <section>
          <h3>Workload</h3>
          <Controls {...{ s, act }} />
        </section>
      </div>
      <section>
        <h3>Experiment history</h3>
        {s.recent && (
          <p>
            Latest completed run ? Peak upload{" "}
            {fmt(s.recent["Peak up Mbps"], 4)} Mbps ? Peak download{" "}
            {fmt(s.recent["Peak down Mbps"], 4)} Mbps ? P95{" "}
            {fmt(s.recent["P95 ms"])} ms
          </p>
        )}
        <p>Results save automatically. Open Evaluation to compare runs.</p>
        {s.runs
          .filter((r: any) => JSON.parse(r.config).kind !== "Recording")
          .map((r: any) => (
            <p key={r.id} className="row">
              {date(r.start)} · {r.name} <b>{r.status}</b>
            </p>
          ))}
      </section>
    </>
  );
}
function overlay(a: any[], b: any[], start: number, other: number) {
  const bins = new Map<number, any>();
  for (const [data, t, key] of [
    [a, start, "First"],
    [b, other, "Second"],
  ] as const)
    for (const x of data) {
      const sec = Math.round(x.t - t),
        point = bins.get(sec) || { t: sec };
      if (x.up != null && x.down != null) point[key] = x.up + x.down;
      bins.set(sec, point);
    }
  return Array.from(bins.values()).sort((x, y) => x.t - y.t);
}
export function HistoryView({ s, act, evaluation }: any) {
  const runs = s.runs.filter(
    (r: any) =>
      r.end &&
      (!evaluation ||
        (r.status === "Completed" &&
          JSON.parse(r.config).kind !== "Recording")),
  );
  const [first, F] = useState(0),
    [second, B] = useState(0),
    [pair, P] = useState<any[]>([]),
    [pos, X] = useState(0),
    [playing, Y] = useState(false),
    [speed, Z] = useState(1),
    [err, E] = useState("");
  const id = first || runs[0]?.id;
  useEffect(() => {
    let alive = true;
    P([]);
    Y(false);
    X(0);
    E("");
    if (id)
      Promise.all([id, second].filter(Boolean).map((i) => api("run/" + i)))
        .then((v) => {
          if (alive) P(v);
        })
        .catch((e) => {
          if (alive) E(e.message);
        });
    return () => {
      alive = false;
    };
  }, [id, second]);
  const [a, b] = pair,
    d = a?.run.end - a?.run.start || 0;
  useEffect(() => {
    if (!playing) return;
    let last = performance.now();
    const timer = setInterval(() => {
      const now = performance.now();
      const step = ((now - last) * speed) / 1000;
      last = now;
      X((x) => Math.min(d, x + step));
    }, 150);
    return () => clearInterval(timer);
  }, [playing, speed, d]);
  useEffect(() => {
    if (pos >= d) Y(false);
  }, [pos, d]);
  const options = (exclude: number) =>
    runs
      .filter((r: any) => r.id !== exclude)
      .map((r: any) => (
        <option key={r.id} value={r.id}>
          #{r.id} {r.name} · {date(r.start)}
        </option>
      ));
  const slice = (p: any) =>
    p.data.filter((x: any) => evaluation || x.t <= p.run.start + pos);
  const barData = pair.map(({ stats: q, run: r }) => ({
    name: "#" + r.id,
    "Avg CPU": q["Mean cpu %"],
    "Peak CPU": q["Peak cpu %"],
    "Avg RAM": q["Mean ram %"],
    "Peak RAM": q["Peak ram %"],
    Mean: q["Mean latency ms"],
    P95: q["P95 ms"],
  }));
  return (
    <>
      {!evaluation && (
        <section>
          <h3>Record host metrics</h3>
          <Controls {...{ s, act }} record />
        </section>
      )}
      <section className="player">
        <h3>{evaluation ? "Measured results" : "Historical playback"}</h3>
        {!id ? (
          <p>
            {evaluation
              ? "Complete an experiment to see results."
              : "Stop a recording to enable replay."}
          </p>
        ) : (
          <div className="twins">
            <label>
              Session
              <select
                value={id}
                onChange={(e) => {
                  F(+e.target.value);
                  B(0);
                }}
              >
                {options(0)}
              </select>
            </label>
            <label>
              Compare with
              <select value={second} onChange={(e) => B(+e.target.value)}>
                <option value={0}>No comparison</option>
                {options(id)}
              </select>
            </label>
          </div>
        )}
        {err}
        {a && !evaluation && (
          <>
            <input
              aria-label="Seek"
              type="range"
              min="0"
              max={d}
              step=".01"
              value={pos}
              onChange={(e) => X(+e.target.value)}
            />
            <div className="row">
              <Button
                onClick={() => {
                  if (pos >= d) X(0);
                  Y(!playing);
                }}
              >
                {playing ? "Pause" : "Play"}
              </Button>
              {date(a.run.start + pos)} · {fmt(pos, 1)} / {fmt(d, 1)} s
              <select
                aria-label="Speed"
                value={speed}
                onChange={(e) => Z(+e.target.value)}
              >
                {[0.5, 1, 2, 4, 8].map((n) => (
                  <option key={n} value={n}>
                    {n}×
                  </option>
                ))}
              </select>
            </div>
            {a.data
              .filter((x: any) => x.spike)
              .map((x: any) => (
                <button key={x.t} onClick={() => X(x.t - a.run.start)}>
                  Spike · {date(x.t)}
                </button>
              ))}
          </>
        )}
      </section>
      {a && (
        <>
          {b && (
            <section>
              <Plot
                title="Combined traffic by elapsed second"
                unit="Mbps"
                keys={["First", "Second"]}
                data={overlay(slice(a), slice(b), a.run.start, b.run.start)}
                elapsed
              />
            </section>
          )}
          <div className={b ? "twins" : ""}>
            {pair.map((p) => {
              const c = JSON.parse(p.run.config);
              return (
                <section key={p.run.id}>
                  <h3>
                    #{p.run.id} {p.run.name}
                  </h3>
                  <p>
                    {c.kind} · {p.run.status} ·{" "}
                    {c.kind === "Concurrent"
                      ? c.users + " VUs"
                      : kinds.indexOf(c.kind) >= 3
                        ? "3 × " + c.size + " MB · " + c.delay + " s spread"
                        : ""}
                  </p>
                  <Traffic data={slice(p)} />
                  <Resources data={slice(p)} />
                  <div className="flex gap-3 flex-wrap">
                    {["samples", "stats", "requests"].map((k) => (
                      <a key={k} href={"/api/run/" + p.run.id + "?export=" + k}>
                        {k} CSV ↓
                      </a>
                    ))}
                  </div>
                  {!!p.requests.length && (
                    <details>
                      <summary>Individual request times</summary>
                      {p.requests.map((r: any, i: number) => (
                        <small key={i}>
                          {date(r.t)} · {r.ms} ms · {r.ok ? "OK" : "Failed"}
                        </small>
                      ))}
                    </details>
                  )}
                </section>
              );
            })}
          </div>
          {evaluation && (
            <div className="twins">
              <section>
                <Plot
                  bars
                  title="Utilization"
                  keys={["Avg CPU", "Peak CPU", "Avg RAM", "Peak RAM"]}
                  unit="%"
                  data={barData}
                />
              </section>
              <section>
                <Plot
                  bars
                  title="Response latency"
                  keys={["Mean", "P95"]}
                  unit="ms"
                  data={barData}
                />
              </section>
            </div>
          )}
          <section>
            <h3>Full session summary</h3>
            <p>
              P95 is the 95th percentile of client times. Exploratory traffic
              correlations require ten paired samples. Correlation does not
              establish causation.
            </p>
            <table>
              <thead>
                <tr>
                  <th>Metric</th>
                  {pair.map((p) => (
                    <th key={p.run.id}>#{p.run.id}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {Array.from(
                  new Set<string>(pair.flatMap((p) => Object.keys(p.stats))),
                ).map((k) => (
                  <tr key={k}>
                    <td>{k}</td>
                    {pair.map((p) => (
                      <td key={p.run.id}>{fmt(p.stats[k], 4)}</td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </section>
        </>
      )}
    </>
  );
}
