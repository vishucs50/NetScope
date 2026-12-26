"use client";
import { useEffect, useState } from "react";
import {
  Activity,
  LayoutDashboard,
  Network,
  Cpu,
  Blocks,
  FlaskConical,
  History,
  Bell,
  Settings2,
  ChartColumn,
  PanelLeft,
  ArrowDownLeft,
  ArrowUpRight,
  MemoryStick,
  Clock3,
  Menu,
  Wallet,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";
import { Button } from "./ui/button";
import { Plot, fmt, date, clock } from "./charts";
import { HistoryView, Lab } from "./lab";
const pages = [
  "Overview",
  "Network Analytics",
  "Resources",
  "Applications",
  "Experiments",
  "Traffic Replay",
  "Evaluation",
  "Alerts",
  "Settings",
];
const icons = [
  LayoutDashboard,
  Network,
  Cpu,
  Blocks,
  FlaskConical,
  History,
  ChartColumn,
  Bell,
  Settings2,
];
export async function api(path: string, body?: any) {
  const r = await fetch(
    "/api/" + path,
    body === undefined
      ? { cache: "no-store" }
      : {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Scope": "1" },
          body: JSON.stringify(body),
        },
  );
  if (!r.ok) {
    const detail = (await r.json().catch(() => ({}))).detail;
    throw Error(
      r.status === 401
        ? "Sign in required"
        : r.status === 429
          ? "Please wait a minute before retrying"
          : typeof detail === "string"
            ? detail
            : "Monitoring API unavailable or invalid input",
    );
  }
  return r.json();
}
function Logo() {
  return (
    <strong className="logo">
      <span>
        <Activity size={24} />
      </span>
      <b>NetScope</b>
    </strong>
  );
}
export function Traffic({ data }: any) {
  return (
    <Plot
      title="Network traffic"
      unit="Mbps"
      keys={["down", "up"]}
      data={data}
      marker
    />
  );
}
export function Resources({ data }: any) {
  return (
    <Plot title="Resource history" unit="%" keys={["cpu", "ram"]} data={data} />
  );
}
function Health({ services, full }: any) {
  return (
    <>
      {Object.entries(services).map(([name, s]: any, i) => {
        const h = s.last;
        return (
          <div key={name} className="service">
            <div className="row">
              <span className={"badge c" + i}>
                {i ? <ShieldCheck /> : <Wallet />}
              </span>
              <div className="grow">
                <b>{name}</b>
                <small>{fmt(s.availability)}% availability</small>
              </div>
              <div className="text-right">
                <b className={!h.t ? "" : h.ok ? "good" : "bad"}>
                  {!h.t ? "Pending" : h.ok ? "Online" : "Offline"}
                </b>
                <small>{fmt(h.ms)} ms</small>
              </div>
            </div>
            {full && (
              <>
                <p>
                  {date(h.t)} · HTTP {h.code ?? "—"} · Mean {fmt(s.avg)} ms ·{" "}
                  {h.failures ?? "—"} consecutive failures
                </p>
                {s.failed.map((f: any) => (
                  <small key={f.t}>
                    {date(f.t)} · {f.code || "No response"}
                  </small>
                ))}
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
export default function Home() {
  const [page, P] = useState(0),
    [s, S] = useState<any>(),
    [auth, A] = useState(true),
    [error, E] = useState(""),
    [toast, T] = useState(""),
    [small, C] = useState(false),
    [menu, M] = useState(false),
    [range, R] = useState(300),
    [end, D] = useState(""),
    [nic, N] = useState(""),
    [version, V] = useState(0);
  const history = page < 4,
    filter = page === 1 ? nic : "";
  useEffect(() => {
    let alive = true,
      timer: any;
    if (!auth) return;
    async function refresh() {
      try {
        const state = await api(
          "state?seconds=" +
            (history ? range : 300) +
            "&nic=" +
            encodeURIComponent(filter) +
            "&end=" +
            (history && end ? Date.parse(end) / 1000 : 0),
        );
        if (alive) {
          S(state);
          E("");
        }
      } catch (e: any) {
        if (alive) {
          if (e.message === "Sign in required") {
            A(false);
            S(null);
          } else E(e.message);
        }
      } finally {
        if (alive)
          timer = setTimeout(refresh, history && range > 3600 ? 15000 : 2000);
      }
    }
    refresh();
    return () => {
      alive = false;
      clearTimeout(timer);
    };
  }, [range, end, filter, auth, version, history]);
  useEffect(() => {
    const t = setTimeout(() => T(""), 4000);
    return () => clearTimeout(t);
  }, [toast]);
  async function act(path: string, body = {}, msg = "Saved") {
    try {
      await api(path, body);
      V((x) => x + 1);
      T(msg);
      return true;
    } catch (e: any) {
      T(e.message);
      return false;
    }
  }
  if (!auth)
    return (
      <main className="login">
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            try {
              await api(
                "login",
                Object.fromEntries(new FormData(e.currentTarget)),
              );
              E("");
              A(true);
            } catch (e: any) {
              E(
                e.message === "Sign in required"
                  ? "Incorrect password"
                  : e.message,
              );
            }
          }}
        >
          <Logo />
          <h1>Administrator sign in</h1>
          <label>
            Password
            <input
              required
              type="password"
              name="password"
              autoComplete="current-password"
            />
          </label>
          <Button>Sign in</Button>
          <p className="bad">{error}</p>
        </form>
      </main>
    );
  if (!s)
    return (
      <main className="login">
        <section className="animate-pulse">
          <Logo />
          <div className="h-12 w-64 bg-slate-100 rounded-xl mb-4" />
          {error || "Connecting to monitoring agent…"}
        </section>
      </main>
    );
  const { data, last: x, stats, rules, incidents } = s,
    open = incidents.filter((i: any) => !i.end).length;
  const past = history && end,
    stale = error || s.stale;
  function go(i: number) {
    P(i);
    M(false);
    window.scrollTo(0, 0);
  }
  const incidentList = (all = false) => (
    <>
      {!incidents.length && <p>No incidents recorded</p>}
      {incidents.slice(0, all ? 200 : 4).map((i: any) => (
        <details key={i.id}>
          <summary>
            <i className={i.end ? "green" : i.ack ? "orange" : "red"} />
            {i.name} · {i.end ? "Resolved" : i.ack ? "Acknowledged" : "Open"}
            <small>{date(i.start)}</small>
          </summary>
          <p>
            {i.detail} {i.end && "· Closed " + date(i.end)}
          </p>
          {!i.end && (
            <div className="flex gap-2">
              {!i.ack && (
                <Button onClick={() => act("incident/" + i.id + "/ack")}>
                  Acknowledge
                </Button>
              )}
              <Button
                variant="outline"
                onClick={() => act("incident/" + i.id + "/end")}
              >
                Resolve
              </Button>
            </div>
          )}
        </details>
      ))}
    </>
  );
  const bars = (
    <>
      {["cpu", "ram", "disk"].map((k, i) => (
        <div className="meter" key={k}>
          <div className="row">
            {["CPU", "Memory", "Disk"][i]}
            <b className={x[k] >= rules[k] ? "bad" : ""}>{fmt(x[k], 1)}%</b>
          </div>
          <div>
            <span
              style={{
                width: (x[k] || 0) + "%",
                background:
                  x[k] >= rules[k]
                    ? "#ce5050"
                    : ["#f1a66c", "#52b99c", "#8983da"][i],
              }}
            />
          </div>
        </div>
      ))}
      <div className="row">
        Established TCP <b>{fmt(x.tcp)}</b>
      </div>
    </>
  );
  return (
    <div className={(small ? "compact " : "") + (menu ? "show" : "")}>
      {menu && (
        <button
          aria-label="Dismiss"
          className="shade"
          onClick={() => M(false)}
        />
      )}
      <aside>
        <Logo />
        {pages.map((name, i) => {
          const Icon = icons[i];
          return (
            <button
              key={name}
              title={name}
              className={i === page ? "selected" : ""}
              onClick={() => go(i)}
            >
              <Icon />
              <span>{name}</span>
              {i === 7 && !!open && <em>{open}</em>}
            </button>
          );
        })}
        <button
          title="Toggle sidebar"
          className="collapseNav"
          onClick={() => {
            C(!small);
            M(false);
          }}
        >
          <PanelLeft />
          <span>Collapse</span>
        </button>
      </aside>
      <main>
        <header>
          <button
            className="mobile"
            aria-label="Navigation"
            onClick={() => M(true)}
          >
            <Menu />
          </button>
          <div className="grow">
            <h1>{pages[page]}</h1>
            <div className="status">
              <b className={stale ? "bad" : past ? "" : "good"}>
                <i />
                {past ? "Historical" : stale ? "Disconnected" : "Live"}
              </b>{" "}
              {past ? date(x.t) : "Updated " + clock(x.t)}
            </div>
          </div>
          {history && (
            <div className="filters">
              <Clock3 size={16} />
              <select
                aria-label="Time range"
                value={range}
                onChange={(e) => R(+e.target.value)}
              >
                {[60, 300, 900, 3600, 21600, 86400].map((n, i) => (
                  <option key={n} value={n}>
                    Last{" "}
                    {
                      [
                        "minute",
                        "5 min",
                        "15 min",
                        "hour",
                        "6 hours",
                        "24 hours",
                      ][i]
                    }
                  </option>
                ))}
              </select>
              <details>
                <summary title="End time">▾</summary>
                <div className="pop">
                  <label>
                    End time
                    <input
                      type="datetime-local"
                      value={end}
                      onChange={(e) => D(e.target.value)}
                    />
                  </label>
                  <Button onClick={() => D("")}>Return to live</Button>
                </div>
              </details>
            </div>
          )}
          <button className="bell" title="Open alerts" onClick={() => go(7)}>
            <Bell />
            {!!open && <i />}
          </button>
          <details>
            <summary className="avatar" aria-label="Admin menu">
              AD
            </summary>
            <div className="pop">
              <b>Administrator</b>
              <Button
                variant="outline"
                onClick={async () => {
                  if (await act("logout", {}, "")) {
                    S(null);
                    A(false);
                  }
                }}
              >
                Sign out
              </Button>
            </div>
          </details>
        </header>
        {toast && (
          <div role="status" className="toast">
            {toast}
          </div>
        )}
        {stale && (
          <p className="bad">
            {error || "Agent disconnected"} · Readings may be stale
          </p>
        )}
        {history && s.stride > 1 && (
          <small>Charts average up to {s.stride} samples per point</small>
        )}
        {page === 0 && (
          <>
            <div className="tiles">
              {["down", "up", "cpu", "ram"].map((k, i) => {
                const Icon = [ArrowDownLeft, ArrowUpRight, Cpu, MemoryStick][i];
                return (
                  <article key={k} className={"c" + i}>
                    <div className="flex items-center gap-2">
                      <span className="badge">
                        <Icon />
                      </span>
                      {["Download", "Upload", "CPU usage", "Memory"][i]}
                    </div>
                    <strong>
                      {fmt(x[k], i < 2 ? 3 : 1)}{" "}
                      <small>{i < 2 ? "Mbps" : "%"}</small>
                    </strong>
                    <Plot
                      mini
                      keys={[k]}
                      color={["#4279ce", "#8468cf", "#c97539", "#25876b"][i]}
                      data={data.slice(-40)}
                    />
                    <small>
                      {x[k] == null
                        ? "Awaiting sample"
                        : i < 2
                          ? x[k] >= rules["traffic Mbps"]
                            ? "High traffic"
                            : "Host traffic"
                          : x[k] >= rules[k]
                            ? "Above threshold"
                            : "Within threshold"}
                    </small>
                  </article>
                );
              })}
            </div>
            <div className="split">
              <section>
                <Traffic data={data} />
              </section>
              <section>
                <h3>Resource usage</h3>
                {bars}
              </section>
            </div>
            <div className="twins">
              <section>
                <div className="row">
                  <h3>Application health</h3>
                  <button title="View applications" onClick={() => go(3)}>
                    <ChevronRight />
                  </button>
                </div>
                <Health services={s.services} />
              </section>
              <section>
                <div className="row">
                  <h3>Recent incidents</h3>
                  <button onClick={() => go(7)}>{open} open →</button>
                </div>
                {incidentList()}
              </section>
            </div>
          </>
        )}

        {page === 1 && (
          <>
            <section>
              <div className="row">
                <h3>Network interface</h3>
                <select value={nic} onChange={(e) => N(e.target.value)}>
                  <option value="">Host · excluding loopback</option>
                  {s.interfaces.map((n: string) => (
                    <option key={n}>{n}</option>
                  ))}
                </select>
              </div>
              <Traffic data={data} />
              <Plot
                title="Packet rate"
                keys={["inPps", "outPps"]}
                unit="pkt/s"
                data={data}
              />
            </section>
            <div className="twins">
              <section>
                <h3>Selected range</h3>
                {Object.keys(stats)
                  .slice(2, 6)
                  .concat(["received bytes", "sent bytes"])
                  .map((k) => (
                    <p className="row" key={k}>
                      {k}
                      <b>{fmt(stats[k], 4)}</b>
                    </p>
                  ))}
                {s.capacity > 0 ? (
                  <p>
                    Experimental reference {s.capacity} Mbps · In{" "}
                    {fmt(x.down == null ? null : (x.down * 100) / s.capacity)}%
                    · Out {fmt(x.up == null ? null : (x.up * 100) / s.capacity)}
                    %
                  </p>
                ) : (
                  <p>No reference capacity configured</p>
                )}
              </section>
              <section>
                <h3>Latest counters</h3>
                <p>
                  Received {fmt(x.rx)} B · Sent {fmt(x.tx)} B
                </p>
                <p>
                  Errors {fmt(x.errors)} · Drops {fmt(x.drops)}
                </p>
                <h3>Host TCP states</h3>
                {x.states
                  ? Object.keys(x.states).map((k) => (
                      <p className="row" key={k}>
                        {k}
                        <b>{x.states[k]}</b>
                      </p>
                    ))
                  : "Unavailable"}
              </section>
            </div>
          </>
        )}
        {page === 2 && (
          <div className="twins">
            <section>
              <h3>Host utilization</h3>
              {bars}
              <p>
                Used {fmt(x.used == null ? null : x.used / 2 ** 30)} GiB ·
                Available{" "}
                {fmt(x.available == null ? null : x.available / 2 ** 30)} GiB
              </p>
              <p>Uptime {fmt(x.uptime == null ? null : x.uptime / 3600)} h</p>
              <p>
                Load (1, 5, 15 min){" "}
                {x.load?.map((v: number) => fmt(v)).join(" · ") || "—"}
              </p>
            </section>
            <section>
              <h3>Logical cores</h3>
              <div className="cores">
                {x.cores?.map((v: number, i: number) => (
                  <span key={i}>
                    #{i} · {v}%
                  </span>
                )) || "Unavailable"}
              </div>
            </section>
            <section>
              <Plot
                title="Disk activity"
                keys={["read", "write"]}
                unit="MB/s"
                data={data}
              />
            </section>
          </div>
        )}
        {page === 3 && (
          <section>
            <h3>HTTP health checks</h3>
            <Health services={s.services} full />
            <p>
              Only configured services are probed. Host traffic includes all
              workloads.
            </p>
          </section>
        )}
        {[0, 2].includes(page) && (
          <section>
            <Resources data={data} />
          </section>
        )}
        {[0, 3].includes(page) && (
          <section>
            <Plot
              title="HTTP response"
              unit="ms"
              keys={Object.keys(s.services)}
              data={data}
            />
          </section>
        )}
        {page === 4 && <Lab {...{ s, act }} />}
        {[5, 6].includes(page) && (
          <HistoryView key={page} {...{ s, act }} evaluation={page === 6} />
        )}
        {page === 7 && (
          <section>
            <h3>Incident history</h3>
            {incidentList(true)}
          </section>
        )}
        {page === 8 && (
          <section>
            <h3>Alert & safety thresholds</h3>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                act("rules", Object.fromEntries(new FormData(e.currentTarget)));
              }}
            >
              <div className="twins">
                {Object.keys(rules).map((k) => (
                  <label key={k}>
                    {k}
                    {/cpu|ram|disk/i.test(k) ? " %" : ""}
                    <input
                      required
                      name={k}
                      type="number"
                      min=".01"
                      step="any"
                      defaultValue={rules[k]}
                    />
                  </label>
                ))}
              </div>
              <Button>Save thresholds</Button>
            </form>
            <p>
              Agent interval {s.interval} s · Retention {s.days} days ·
              Configure health URLs on the server.
            </p>
          </section>
        )}
      </main>
    </div>
  );
}
