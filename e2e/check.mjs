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

  const choose = async (label, option) => {
    const input = p.getByRole("combobox", { name: label, exact: true });
    await input.focus();
    await input.fill(option);
    await input.press("Enter");
  };
  await click("Find local runs");
  await click("Use run");
  await expect(p.locator("[name=submittedBy]")).toHaveCount(0);
  for (const [k, v] of Object.entries({
    diameter: "8",
    height: "2",
    kv: "1900",
    prop: "5",
    pitch: "4.1",
    esc: "AM32",
    motorBrand: "Xing",
    motor: "Micro",
    propBrand: "Gemfan",
    escBrand: "SpeedyBee",
    escFirmware: "Bluejay",
    fcBrand: "iFlight",
    fc: "F405",
    fcFirmware: "Betaflight",
    notes: "first pass",
  }))
    await p.locator("[name=" + k + "]").fill(v);

  await choose("Test voltage", "12S");
  await p.locator("[name=loadCell]").check();
  await choose("Prop diameter unit", "mm");
  await expect(p.locator("[name=prop]")).toHaveValue("127.0");
  await p.screenshot({ path: "test-results/setup.png", fullPage: true });
  await click("Save run");
  await p.locator(".runs").waitFor();
  await p.reload();
  await expect(p.locator("tbody tr").last()).toContainText("F405");

  await expect(p.locator(".runs")).toContainText("0802");
  await click("Review & submit");
  await p.locator("summary").click();
  const record = JSON.parse(await p.locator("dialog textarea").inputValue());
  expect(record.sourceId).toBeUndefined();
  expect(record.kv).toBe(1900);
  expect(record.submittedBy).toBeUndefined();
  await p
    .context()
    .route("https://github.com/**", (route) =>
      route.fulfill({ status: 200, body: "Mock issue form" }),
    );
  const action = p.locator("dialog a.primary");
  const url = new URL(await action.getAttribute("href"));
  expect(url.pathname).toBe("/FractalEngineer/CrowdBench/issues/new");
  expect(url.searchParams.get("body")).not.toContain("Submitted by");
  expect(url.searchParams.get("title")).toContain("0802");
  expect(url.searchParams.get("body")).toContain("2 samples");
  expect(url.searchParams.get("body")).not.toContain("first pass");

  expect(url.searchParams.get("title")).toMatch(/^Xing Micro · 0802/);
  const fragment = url.searchParams
    .get("body")
    .split("#review=")[1]
    .split(")")[0];
  const review = await browser.newPage();
  await review.goto(p.url().split("#")[0] + "#review=" + fragment);
  await expect(
    review.getByRole("heading", { name: /Xing Micro/ }),
  ).toBeVisible();
  await expect(review.getByLabel("Approval command")).toHaveValue(
    /^\/publish [a-f0-9]{64}$/,
  );
  expect(JSON.parse(await review.locator("textarea").inputValue())).toEqual(
    record,
  );
  await review.close();
  const [inline] = await Promise.all([p.waitForEvent("popup"), action.click()]);
  await inline.close();
  await click("Use a file instead");
  const [file, issue] = await Promise.all([
    p.waitForEvent("download"),
    p.waitForEvent("popup"),
    action.click(),
  ]);
  expect(file.suggestedFilename()).toBe("CrowdBench-" + record.id + ".json");
  const { readFile } = await import("node:fs/promises");
  expect(JSON.parse(await readFile(await file.path(), "utf8"))).toEqual(record);
  await issue.close();
  await expect(p.locator("dialog input")).toHaveCount(0);
  await click("Close");
  await click("Import runs");
  await click("Find local runs");
  await expect(p.getByText("In library", { exact: true })).toBeVisible();

  await p.locator("#files").setInputFiles({
    name: "new.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("time_ms,throttle_pct,thrust_g\n0,0,0\n100,50,75"),
  });

  await choose("Reuse setup", "Saved");
  await expect(p.locator("[name=diameter]")).toHaveValue("08");
  await expect(p.locator("[name=height]")).toHaveValue("02");
  await choose("Motor brand", "xin");
  await expect(p.locator("[name=motorBrand]")).toHaveValue("Xing");

  await expect(p.locator("[name=fc]")).toHaveValue("F405");
  await p.locator("[name=linked]").check();
  await expect(p.locator("[name=fc]")).toHaveValue("AM32");
  await expect(p.locator("[name=fcFirmware]")).toHaveValue("Betaflight");
  await p.locator("[name=linked]").uncheck();
  await expect(p.locator("[name=fc]")).toHaveValue("F405");
  await p.locator("[name=linked]").check();
  await p.locator("[name=loadCell]").uncheck();
  await choose("Prop diameter unit", "in");
  for (const [k, v] of Object.entries({
    diameter: "20",
    height: "5",
    kv: "2200",
    prop: "5",
    pitch: "3",
    esc: "Bluejay",
  }))
    await p.locator("[name=" + k + "]").fill(v);
  await choose("Test voltage", "4S");
  await click("Save run");
  await expect(p.locator(".runs tbody tr")).toHaveCount(2);
  await click("KV");
  await expect(p.locator(".runs tbody tr").first()).toContainText("1900");
  await expect(p.locator(".recharts-line-curve")).toHaveCount(4);

  await click("Filters");
  const filters = p.locator(".filters");
  await expect(filters.locator("select")).toHaveCount(19);
  await filters
    .getByLabel("Prop diameter")
    .selectOption({ label: "5.0in / 127.0mm" });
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
