import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const p = await browser.newPage({ viewport: { width: 1366, height: 850 } });
  p.setDefaultTimeout(5000);
  p.on("pageerror", console.error);
  await p.goto(process.argv[2] || "http://localhost:5192/CrowdBench/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  await p.locator(".recharts-line-curve").first().waitFor();
  await p.screenshot({ path: "test-results/library.png" });
  await p.evaluate(async () => {
    const req = indexedDB.open("betabench", 3);
    req.onupgradeneeded = () => {
      req.result.createObjectStore("runs", { keyPath: "id" });
      req.result.createObjectStore("chunks", { keyPath: ["runId", "start"] });
    };
    await new Promise((resolve) => {
      req.onsuccess = () => {
        const db = req.result,
          tx = db.transaction(["runs", "chunks"], "readwrite");
        tx.objectStore("runs").put({
          id: "1",
          startedAt: new Date().toISOString(),
          state: "complete",
          profile: { name: "Test" },
          notes: "Saved",
          sampleCount: 2,
        });
        tx.objectStore("chunks").put({
          runId: "1",
          start: 0,
          samples: [
            { t: 0, throttle: 0, thrustG: 0 },
            { t: 100, throttle: 20, thrustG: 20 },
          ],
        });
        tx.oncomplete = () => {
          db.close();
          resolve();
        };
      };
    });
  });
  await click("Find local runs");
  await click("Use run");
  for (const [k, v] of Object.entries({
    diameter: "22",
    height: "7.5",
    kv: "1900",
    prop: "5",
    pitch: "4.1",
    esc: "AM32",
    aio: "F405",
  }))
    await p.locator("[name=" + k + "]").fill(v);
  await p.locator("select[name=cells]").selectOption("12");
  await click("Save run");
  await p.locator(".runs").waitFor();
  await p.reload();
  await expect(p.locator("tbody tr").last()).toContainText("F405");
  await click("Import runs");
  await p
    .locator("#files")
    .setInputFiles({
      name: "new.csv",
      mimeType: "text/csv",
      buffer: Buffer.from("time_ms,throttle_pct,thrust_g\n0,0,0\n100,50,75"),
    });
  await p.locator(".reuse select").selectOption({ index: 1 });
  await expect(p.locator("[name=aio]")).toHaveValue("F405");
  for (const [k, v] of Object.entries({
    diameter: "20",
    height: "5",
    kv: "2200",
    prop: "4",
    pitch: "3",
    esc: "Bluejay",
  }))
    await p.locator("[name=" + k + "]").fill(v);
  await p.locator("select[name=cells]").selectOption("4");
  await click("Save run");
  await expect(p.locator(".runs tbody tr")).toHaveCount(2);
  await click("KV");
  await expect(p.locator(".runs tbody tr").first()).toContainText("1900");
  await expect(p.locator(".recharts-line-curve")).toHaveCount(4);
  await p.setViewportSize({ width: 390, height: 844 });
  await p.waitForTimeout(400);
  await p.screenshot({ path: "test-results/mobile.png", fullPage: true });
  expect(await p.evaluate(() => document.documentElement.scrollWidth)).toBe(
    390,
  );
  console.log("Chrome checks passed");
} finally {
  await browser.close();
}

