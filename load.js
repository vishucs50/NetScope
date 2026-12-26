import http from "k6/http";
import { sleep } from "k6";
import exec from "k6/execution";
const p = JSON.parse(__ENV.PLAN);
const file = ["Upload", "Download", "Scheduled"].includes(p.kind);
const vus = file ? 3 : p.kind === "Normal" ? 1 : p.users;
export const options = {
  scenarios: {
    work: {
      executor: "per-vu-iterations",
      vus,
      iterations: file ? 1 : Math.min(600 / vus, p.duration),
      maxDuration: (file ? 80 : p.duration + 1) + "s",
      gracefulStop: "0s",
    },
  },
  discardResponseBodies: true,
};
export default function () {
  const index = exec.vu.idInTest - 1;
  if (p.kind === "Scheduled") sleep((index * p.delay) / 2);
  const upload = p.kind === "Upload";
  const body = upload ? "x".repeat(p.size * 1000000) : null;
  const before = Date.now();
  const r = http.request(
    upload ? "POST" : "GET",
    "http://127.0.0.1:8200/api/payload",
    body,
    {
      headers: { "X-Scope": "1", "X-Run": p.token },
      redirects: 0,
      timeout: "15s",
    },
  );
  console.log(
    "SCOPE " +
      JSON.stringify({
        offset: exec.instance.currentTestRunDuration / 1000,
        ms: r.timings.duration + r.timings.blocked,
        ok: r.status === (upload ? 204 : 200),
      }),
  );
  if ([403, 429].includes(r.status)) exec.test.abort("Stopped");
  if (!file)
    sleep(
      Math.max(
        0,
        Math.max(1, (vus * p.duration) / 600) - (Date.now() - before) / 1000,
      ),
    );
}
