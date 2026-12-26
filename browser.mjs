import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
mkdirSync("screens", { recursive: true });
const browser = await chromium.launch({ channel: "msedge", headless: true });
try {
  const p = await browser.newPage();
  p.setDefaultTimeout(6000);
  p.on("pageerror", (e) => {
    console.log(e);
    process.exitCode = 1;
  });
  p.on("console", (m) => {
    if (["error", "warning"].includes(m.type()))
      console.log(m.text().slice(0, 140));
  });
  await p.goto("http://127.0.0.1:3200");
  await p.locator("input[name=password]").fill(process.env.ADMIN_PASSWORD);
  await p.getByText("Sign in", { exact: true }).click();
  await p.waitForSelector("header");
  for (const width of [1440, 1024, 390]) {
    await p.setViewportSize({ width, height: 940 });
    for (const name of [
      "Overview",
      "Network Analytics",
      "Resources",
      "Applications",
      "Experiments",
      "Traffic Replay",
      "Evaluation",
      "Alerts",
      "Settings",
    ]) {
      if (width < 900) await p.locator(".mobile").click();
      await p.locator("aside").getByTitle(name, { exact: true }).click();
      await p.getByRole("heading", { name, exact: true }).first().waitFor();
      await p.waitForTimeout(350);
      if (
        name === "Traffic Replay" &&
        (await p.getByText("Play", { exact: true }).count())
      ) {
        await p.getByText("Play", { exact: true }).click();
        await p.waitForTimeout(400);
        await p.getByText("Pause", { exact: true }).click();
        await p.getByLabel("Seek").press("End");
      }
      const overflow = await p.evaluate(
        () => document.documentElement.scrollWidth - innerWidth,
      );
      console.log(
        width,
        name,
        "overflow",
        overflow,
        "charts",
        await p.locator(".recharts-surface").count(),
      );
      if (overflow > 1) process.exitCode = 1;
      await p.screenshot({
        path: "screens/" + width + name + ".png",
        fullPage: true,
      });
    }
  }
  await p.setViewportSize({ width: 1440, height: 940 });
  const nav = (name) =>
    p.locator("aside").getByTitle(name, { exact: true }).click();
  p.on("dialog", (d) => d.accept());
  await nav("Traffic Replay");
  await p.getByPlaceholder("Morning baseline").fill("Browser recording");
  await p.getByText("Start recording").click();
  await p.waitForTimeout(2500);
  await p.getByText("Stop Recording", { exact: true }).click();
  await p.getByText("Start recording").waitFor();
  await nav("Experiments");
  await p.getByPlaceholder("Morning baseline").fill("Queue check");
  await p.locator("[name=duration]").selectOption("30");
  await p.locator("form select").first().selectOption("Concurrent");
  await p.locator("[name=users]").selectOption("10");
  await p.waitForTimeout(12000);
  await p.getByText("Queue for k6").click();
  await p.getByText("Stop Concurrent", { exact: true }).click();
  await p.getByText("Cancelled", { exact: true }).waitFor();
  await nav("Overview");
  await p.route("**/api/state*", (r) => r.abort());
  await p.getByText(/Readings may be stale/).waitFor();
  console.log(
    "Recording, numeric queue, cancellation and disconnection passed",
  );
} finally {
  await browser.close();
}
