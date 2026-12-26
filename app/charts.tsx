import { useState, useId } from "react";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  CartesianGrid,
  XAxis,
  YAxis,
  Tooltip,
  ReferenceDot,
  BarChart,
  Bar,
} from "recharts";
export const fmt = (x: any, d = 2) =>
  x == null
    ? "—"
    : Number(x).toLocaleString("en-US", { maximumFractionDigits: d });
export const clock = (x: number) =>
  x ? new Date(x * 1000).toLocaleTimeString("en-GB") : "—";
export const date = (x: number) =>
  x ? new Date(x * 1000).toLocaleString() : "—";
const colors = ["#426ed7", "#8660cc", "#008672", "#c36a2c"];
const names: any = {
  down: "Download",
  up: "Upload",
  cpu: "CPU",
  ram: "Memory",
  read: "Read",
  write: "Write",
  inPps: "Incoming",
  outPps: "Outgoing",
};
export function Plot({
  data,
  keys,
  title,
  unit,
  mini = false,
  color,
  bars = false,
  marker = false,
  elapsed = false,
}: any) {
  const id = useId(),
    [hidden, set] = useState<string[]>([]);
  const Chart = bars ? BarChart : AreaChart;
  const label = (k: string) => names[k] || k;
  const available = data.some((p: any) =>
    keys.some((k: string) => p[k] != null),
  );
  return (
    <div className={mini ? "mini" : "plot"}>
      {!mini && (
        <div className="row">
          <h3
            title={
              unit === "Mbps"
                ? "Megabits transferred per second"
                : unit === "pkt/s"
                  ? "Packets transferred per second"
                  : "Sampled values"
            }
          >
            {title} <small>{unit}</small>
          </h3>
          <div className="flex flex-wrap">
            {keys.map((k: string, i: number) => (
              <button
                key={k}
                style={{ opacity: hidden.includes(k) ? 0.45 : 1 }}
                onClick={() =>
                  set(
                    hidden.includes(k)
                      ? hidden.filter((x) => x !== k)
                      : [...hidden, k],
                  )
                }
              >
                <i style={{ background: colors[i] }} />
                {label(k)}
              </button>
            ))}
          </div>
        </div>
      )}
      {available ? (
        <ResponsiveContainer width="100%" height={mini ? 44 : 230} minWidth={0}>
          <Chart
            data={data}
            margin={{ top: 14, right: mini ? 0 : 20, left: 0, bottom: 0 }}
          >
            <defs>
              {keys.map((k: string, i: number) => (
                <linearGradient id={id + i} key={k} x1="0" y1="0" x2="0" y2="1">
                  <stop
                    offset="0%"
                    stopColor={color || colors[i]}
                    stopOpacity=".26"
                  />
                  <stop
                    offset="100%"
                    stopColor={color || colors[i]}
                    stopOpacity=".01"
                  />
                </linearGradient>
              ))}
            </defs>
            {!mini && (
              <CartesianGrid
                vertical={false}
                strokeDasharray="4 5"
                stroke="#e4e8f2"
              />
            )}
            {!mini && (
              <XAxis
                dataKey={bars ? "name" : "t"}
                type={bars ? "category" : "number"}
                domain={["dataMin", "dataMax"]}
                tickFormatter={
                  bars ? String : elapsed ? (x: number) => x + " s" : clock
                }
                minTickGap={34}
                axisLine={false}
                tickLine={false}
                tickMargin={8}
              />
            )}
            {!mini && (
              <YAxis
                width={57}
                axisLine={false}
                tickLine={false}
                domain={unit === "%" ? [0, 100] : [0, "auto"]}
                tickFormatter={(x) => String(+x.toPrecision(3))}
              />
            )}
            {!mini && (
              <Tooltip
                content={({ active, payload, label: l }: any) =>
                  active && payload?.length ? (
                    <div className="tip">
                      {bars ? l : elapsed ? l + " s" : date(l)}
                      {payload.map((p: any) => (
                        <div key={p.dataKey} style={{ color: p.color }}>
                          {label(p.dataKey)} {fmt(p.value, 4)} {unit}
                        </div>
                      ))}
                    </div>
                  ) : null
                }
              />
            )}
            {keys.map((k: string, i: number) =>
              bars ? (
                <Bar
                  key={k}
                  dataKey={k}
                  hide={hidden.includes(k)}
                  radius={[7, 7, 0, 0]}
                  fill={colors[i]}
                />
              ) : (
                <Area
                  key={k}
                  dataKey={k}
                  hide={hidden.includes(k)}
                  stroke={color || colors[i]}
                  strokeWidth={2.3}
                  fill={"url(#" + id + i + ")"}
                  connectNulls={elapsed}
                  type="monotone"
                  dot={data.length === 1}
                  activeDot={!mini}
                  isAnimationActive={false}
                />
              ),
            )}
            {marker &&
              data
                .filter((x: any) => x.spike && x.down!=null && x.up!=null)
                .slice(-50)
                .map((x: any) => (
                  <ReferenceDot
                    key={x.t}
                    x={x.t}
                    y={Math.max(x.down, x.up)}
                    r={4}
                    fill="#ce611b"
                  />
                ))}
          </Chart>
        </ResponsiveContainer>
      ) : (
        !mini && <p className="empty">No measurements in this range</p>
      )}
    </div>
  );
}
