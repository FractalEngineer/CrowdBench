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
    motorBrand: "Xing",
    propBrand: "Gemfan",
    escBrand: "SpeedyBee",
    escFirmware: "Bluejay",
    fcBrand: "iFlight",
    fc: "F405",
    fcFirmware: "Betaflight",
    notes: "first pass",
  }))
    await p.locator("[name=" + k + "]").fill(v);

  await p.locator("select[name=cells]").selectOption("12");
  await p.locator("[name=loadCell]").check();
  await p.locator("[name=propUnit]").selectOption("mm");
  await expect(p.locator("[name=prop]")).toHaveValue("127");
  await p.screenshot({ path: "test-results/setup.png", fullPage: true });
  await click("Save run");
  await p.locator(".runs").waitFor();
  await p.reload();
  await expect(p.locator("tbody tr").last()).toContainText("F405");
  await click("Import runs");
  await p.locator("#files").setInputFiles({
    name: "new.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("time_ms,throttle_pct,thrust_g\n0,0,0\n100,50,75"),
  });
  await p.locator(".reuse select").selectOption({ index: 1 });

  await expect(p.locator("[name=fc]")).toHaveValue("F405");
  await p.locator("[name=linked]").check();
  await expect(p.locator("[name=fc]")).toHaveValue("AM32");
  await expect(p.locator("[name=fcFirmware]")).toHaveValue("Betaflight");
  await p.locator("[name=linked]").uncheck();
  await expect(p.locator("[name=fc]")).toHaveValue("F405");
  await p.locator("[name=linked]").check();
  await p.locator("[name=loadCell]").uncheck();
  await p.locator("[name=propUnit]").selectOption("in");
  for (const [k, v] of Object.entries({
    diameter: "20",
    height: "5",
    kv: "2200",
    prop: "5",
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

  await click("Filters");
  const filters = p.locator(".filters");
  await expect(filters.locator("select")).toHaveCount(18);
  await filters
    .getByLabel("Prop diameter")
    .selectOption({ label: "5 in / 127 mm" });
  await expect(p.locator(".runs tbody tr")).toHaveCount(2);
  await filters.getByLabel("AIO").selectOption("Yes");
  await expect(p.locator(".runs tbody tr")).toHaveCount(1);
  await expect(p.locator(".runs tbody tr")).toContainText("Bluejay");
  await filters.getByLabel("Load cell").selectOption("Yes");
  await expect(p.locator(".runs tbody tr")).toHaveCount(0);
  await click("Clear filters");
  await filters.getByLabel("Notes").fill("PASS");
  await expect(p.locator(".runs tbody tr")).toHaveCount(1);
  await p.screenshot({ path: "test-results/filters.png", fullPage: true });
  await click("Clear filters");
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
