import { chromium, expect } from "@playwright/test";
const browser = await chromium.launch({ channel: "chrome" });
try {
  const context = await browser.newContext({
    viewport: { width: 1366, height: 850 },
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const p = await context.newPage();
  p.setDefaultTimeout(5000);
  await p.setDefaultNavigationTimeout(30000);
  p.on("pageerror", console.error);
  await p.addInitScript(() =>
    localStorage.setItem("crowdbench-selection", "public-previous"),
  );
  async function checkDefaults() {
    await expect(p.locator(".legend button")).toHaveText([
      /#1 Community · Lucid-AIO_0802_25k_WONKYNIPS_GF-1610/,
      /#2 Community · Lucid-AIO_0802_25k_STOUT_GF-1610/,
    ]);
    await expect(p.locator(".metric-selector input:checked")).toHaveCount(5);
    for (const k of ["Throttle", "Current", "Power", "Thrust", "Efficiency"])
      await expect(p.getByLabel("Show " + k, { exact: true })).toBeChecked();
    await expect(p.locator(".recharts-line-curve")).toHaveCount(10);
  }
  await p.goto(process.argv[2] || "http://localhost:5192/CrowdBench/");
  const click = (name) =>
    p.getByRole("button", { name, exact: true }).first().click();
  async function expectCompactTableTools() {
    const tools = p.locator(".runs-panel .table-tools");
    const fields = tools.getByRole("button", { name: "Fields", exact: true });
    const filters = tools.getByRole("button", { name: "Filters", exact: true });
    await expect(fields).toHaveCSS("height", "18px");
    await expect(fields).toHaveCSS("font-size", "11px");
    await expect(filters).toHaveCSS("height", "18px");
    await expect(filters).toHaveCSS("font-size", "11px");
    await expect(filters.locator("svg")).toHaveCount(1);
    await expect(tools.locator("input").first()).toHaveCSS("height", "18px");
  }
  await p.locator(".recharts-line-curve").first().waitFor();
  await checkDefaults();
  const runComparisonHeading = p.locator(
    ".comparison-panel > .section-heading",
  );
  await expect(runComparisonHeading).not.toContainText("selected");
  await expect(p.locator(".runs-panel > .section-heading")).toContainText(
    "2 of 3 selected",
  );
  const runShare = runComparisonHeading.getByRole("button", {
    name: "Share",
    exact: true,
  });
  const runFullscreen = runComparisonHeading.getByRole("button", {
    name: "Full screen",
    exact: true,
  });
  await expect(runShare).toBeVisible();
  await expect(runFullscreen).toBeVisible();
  await runFullscreen.click();
  await expect(p.locator(".comparison-panel")).toHaveClass(/chart-fullscreen/);
  await expect
    .poll(async () =>
      Math.round((await p.locator(".comparison-panel").boundingBox()).width),
    )
    .toBe(1366);
  await p
    .getByRole("button", { name: "Exit full screen", exact: true })
    .click();
  await expect(p.locator(".comparison-panel")).not.toHaveClass(
    /chart-fullscreen/,
  );
  const pinnedRunChart = p.locator(".comparison-panel > .chart");
  const pinnedRunChartBox = await pinnedRunChart.boundingBox();
  expect(pinnedRunChartBox).not.toBeNull();
  await p.mouse.move(
    pinnedRunChartBox.x + pinnedRunChartBox.width * 0.55,
    pinnedRunChartBox.y + pinnedRunChartBox.height * 0.45,
  );
  await p.waitForTimeout(200);
  await p.mouse.click(
    pinnedRunChartBox.x + pinnedRunChartBox.width * 0.55,
    pinnedRunChartBox.y + pinnedRunChartBox.height * 0.45,
  );
  await expect(pinnedRunChart).toHaveAttribute("data-pinned", "true");
  await expect(
    pinnedRunChart.locator(".chart-pinned-tooltip .tooltip-time"),
  ).toHaveCount(1);
  await runShare.click();
  await expect(p.locator(".chart-share-toast")).toHaveText("Link copied");
  const runShareUrl = await p.evaluate(() => navigator.clipboard.readText());
  const sharedRunUrl = new URL(runShareUrl);
  expect(sharedRunUrl.hash).toMatch(
    /^#r=20a0d6ab-0614-457d-95e9-b8078cd1ca99,a57c7659-9ee8-4cae-9d8f-247db09d27a6;m=3d;f=2;p=/,
  );
  expect(sharedRunUrl.searchParams.has("ids")).toBe(false);
  expect(runShareUrl.length).toBeLessThan(170);
  const sharedRun = await context.newPage();
  sharedRun.setDefaultTimeout(10000);
  await sharedRun.setDefaultNavigationTimeout(30000);
  await sharedRun.goto(runShareUrl);
  await sharedRun.locator(".chart-pinned-tooltip .tooltip-time").waitFor();
  await expect(sharedRun.locator(".comparison-panel > .chart")).toHaveAttribute(
    "data-pinned",
    "true",
  );
  await expect(
    sharedRun.locator(".comparison-panel > .legend button"),
  ).toHaveCount(2);
  await expect(
    sharedRun.getByLabel("Show Thrust", { exact: true }),
  ).toBeChecked();
  await sharedRun.close();
  await pinnedRunChart.click({ position: { x: 20, y: 20 } });
  await expect(pinnedRunChart).not.toHaveAttribute("data-pinned", "true");
  await p.mouse.move(0, 0);
  await expect(p.locator(".topbar")).toHaveCount(0);
  const themeToggle = p.locator(
    '.sidebar-footer button[aria-label="Switch theme"]',
  );
  await expect(themeToggle).toBeVisible();
  await expectCompactTableTools();
  await expect(p.locator(".runs thead")).toContainText("Stator ⌀ (mm)");
  await expect(p.locator(".runs thead")).toContainText("Stator H");
  await expect(p.locator(".runs thead")).toContainText("Motor connection");
  const headers = await p.locator(".runs thead th button").allTextContents();
  const headerNames = headers.map((h) => h.replace(/[↑↓]/g, "").trim());
  expect(headerNames).not.toContain("Run");
  expect(headerNames.at(-1)).toBe("Submitted date");
  expect(headerNames.indexOf("Prop brand")).toBeLessThan(
    headerNames.indexOf("Prop diameter"),
  );
  expect(headerNames.indexOf("Prop brand")).toBeLessThan(
    headerNames.indexOf("Prop pitch"),
  );
  const newest = p.locator(".runs tbody tr").first();
  await expect(newest.locator('input[type="checkbox"]')).toHaveAttribute(
    "aria-label",
    "Compare Community FE-GWING-AIO_HM-1202.5-11k_HQ3522",
  );
  await expect(newest.locator("td").last()).toContainText("2026");
  await expect(
    p.locator(".runs thead th").filter({ hasText: /^Stator$/ }),
  ).toHaveCount(0);
  await expect(p.locator(".runs tbody")).toContainText("HX711");
  await expect(p.locator(".runs tbody")).toContainText("AM32 2.22");
  await expect(p.locator(".runs tbody")).toContainText("25,000");
  await expect(p.locator(".runs tbody")).toContainText("toasty enamel smell");
  await click("Fields");
  const fieldMenu = p.locator("#run-fields");
  await expect(fieldMenu.getByLabel("Show Run field")).not.toBeChecked();
  await expect(fieldMenu.getByLabel("Show Submitted date field")).toBeChecked();
  await expect(
    fieldMenu.getByLabel("Show Sustained thrust (g) field"),
  ).toBeChecked();
  await fieldMenu.getByLabel("Show Sustained thrust (g) field").uncheck();
  await expect(p.locator(".runs thead")).not.toContainText(
    "Sustained thrust (g)",
  );
  await fieldMenu
    .getByRole("button", { name: "Show all", exact: true })
    .click();
  await expect(p.locator(".runs thead")).toContainText("Sustained thrust (g)");
  await expect(p.locator(".runs thead")).toContainText("Run");
  await click("Fields");
  const comparison = p.locator(".comparison-panel");
  const runChart = comparison.locator(".chart");
  const runTicks = () =>
    runChart
      .locator(".recharts-cartesian-axis-tick-value")
      .evaluateAll((nodes) =>
        nodes
          .map((node) => node.textContent?.trim() ?? "")
          .filter((text) => text.endsWith("s")),
      );
  const fullRunTicks = await runTicks();
  const smoothing = comparison.getByRole("slider", {
    name: "Smoothing",
  });
  const linePaths = () =>
    runChart
      .locator(".recharts-line-curve")
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("d")));
  await expect(smoothing).toHaveValue("1");
  const defaultSmoothPaths = await linePaths();
  await smoothing.fill("0");
  await expect(smoothing).toHaveValue("0");
  await expect
    .poll(async () => JSON.stringify(await linePaths()))
    .not.toBe(JSON.stringify(defaultSmoothPaths));
  const unsmoothedPaths = await linePaths();
  await smoothing.press("End");
  await expect(smoothing).toHaveValue("10");
  await expect(smoothing).toHaveAttribute(
    "aria-valuetext",
    "10 samples each side",
  );
  await expect
    .poll(async () => JSON.stringify(await linePaths()))
    .not.toBe(JSON.stringify(unsmoothedPaths));
  await smoothing.fill("1");
  await expect(smoothing).toHaveValue("1");
  const fullRunPath = await runChart
    .locator(".recharts-line-curve")
    .first()
    .getAttribute("d");
  const runSweep = comparison.getByRole("button", {
    name: "Sweep only",
    exact: true,
  });
  await expect(runSweep).toHaveAttribute("aria-pressed", "false");
  await runSweep.click();
  await expect(runSweep).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () => Math.min(...(await runTicks()).map(parseFloat)))
    .toBeGreaterThanOrEqual(15);
  await expect
    .poll(async () => Math.max(...(await runTicks()).map(parseFloat)))
    .toBeLessThanOrEqual(25);
  const clippedRunPath = await runChart
    .locator(".recharts-line-curve")
    .first()
    .getAttribute("d");
  expect(clippedRunPath?.length).toBeLessThan(fullRunPath?.length ?? 0);
  const comparisonBox = await comparison.boundingBox();
  expect(comparisonBox).not.toBeNull();
  const comparisonHeight = comparisonBox.height;
  await expect
    .poll(async () =>
      Math.abs((await comparison.boundingBox()).height - comparisonHeight),
    )
    .toBeLessThan(0.5);
  await comparison.getByRole("button", { name: "Reset view" }).click();
  await expect(runSweep).toHaveAttribute("aria-pressed", "false");
  await expect.poll(runTicks).toEqual(fullRunTicks);
  const runChartBox = await runChart.boundingBox();
  expect(runChartBox).not.toBeNull();
  await p.mouse.move(
    runChartBox.x + runChartBox.width / 2,
    runChartBox.y + runChartBox.height / 2,
  );
  await p.mouse.wheel(0, -800);
  await expect
    .poll(async () => JSON.stringify(await runTicks()))
    .not.toBe(JSON.stringify(fullRunTicks));
  const zoomedRunTicks = await runTicks();
  await p.getByLabel("Show Power", { exact: true }).uncheck();
  await expect
    .poll(async () =>
      Math.abs((await comparison.boundingBox()).height - comparisonHeight),
    )
    .toBeLessThan(0.5);
  await expect.poll(runTicks).toEqual(zoomedRunTicks);
  await p.getByLabel("Show Power", { exact: true }).check();
  await expect.poll(runTicks).toEqual(zoomedRunTicks);
  const runLegend = comparison.locator(".legend button");
  await runLegend.nth(1).click();
  await expect(runLegend).toHaveCount(1);
  await expect.poll(runTicks).toEqual(zoomedRunTicks);
  await p
    .locator(
      'input[aria-label="Compare Community Lucid-AIO_0802_25k_STOUT_GF-1610"]',
    )
    .check();
  await expect(runLegend).toHaveCount(2);
  await expect.poll(runTicks).toEqual(zoomedRunTicks);
  await comparison.getByRole("button", { name: "Reset view" }).click();
  await expect.poll(runTicks).toEqual(fullRunTicks);
  const separator = p.getByRole("separator", {
    name: "Resize run comparison and test runs",
  });
  const separatorBox = await separator.boundingBox();
  expect(separatorBox).not.toBeNull();
  const separatorX = separatorBox.x + separatorBox.width / 2;
  const separatorY = separatorBox.y + separatorBox.height / 2;
  await p.mouse.move(separatorX, separatorY);
  await p.mouse.down();
  await p.mouse.move(separatorX, separatorY + 32, { steps: 4 });
  await p.mouse.up();
  await expect
    .poll(async () => (await comparison.boundingBox()).height)
    .toBeGreaterThan(comparisonHeight + 20);
  await separator.dblclick();
  await expect
    .poll(async () =>
      Math.abs((await comparison.boundingBox()).height - comparisonHeight),
    )
    .toBeLessThan(0.5);
  const companion = p.locator(".companion-link");
  await expect(companion).toHaveAttribute(
    "href",
    "https://fractalengineer.github.io/Betabench/",
  );
  await expect(companion).toHaveAttribute("target", "_blank");
  await expect(companion.locator("span")).toBeVisible();
  await expect(companion.locator("img")).toHaveAttribute(
    "src",
    /betabench-wordmark\.svg$/,
  );
  await p.locator(".sidebar-toggle").click();
  await expect(companion.locator("span")).toBeHidden();
  await expect(companion.locator("img")).toHaveAttribute(
    "src",
    /betabench-icon\.svg$/,
  );
  await expect(themeToggle).toBeVisible();
  await themeToggle.click();
  await expect(p.locator(".app-shell")).toHaveAttribute("data-theme", "light");
  await themeToggle.click();
  await expect(p.locator(".app-shell")).toHaveAttribute("data-theme", "dark");
  await p.locator(".sidebar-toggle").click();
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
          timing: "profile-synchronous-v1",
          profile: {
            name: "Test",
            points: [
              { timeMs: 0, throttle: 0 },
              { timeMs: 100, throttle: 20 },
            ],
          },
          notes: "Saved",
          sampleCount: 2,
        });
        tx.objectStore("chunks").put({
          runId: "1",
          start: 0,
          samples: [
            {
              t: 0,
              throttle: 0,
              commandTimeMs: 0,
              latencyMs: 10,
              batteryTimeMs: 2,
              motorTelemetryTimeMs: 3,
              hxTimeMs: 4,
              thrustG: 0,
            },
            {
              t: 100,
              throttle: 20,
              commandTimeMs: 100,
              latencyMs: 12,
              batteryTimeMs: 90,
              motorTelemetryTimeMs: 95,
              hxTimeMs: 96,
              thrustG: 20,
            },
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

  const communityCount = await p.locator(".runs .public-status").count();
  if (communityCount) await click("Import runs");
  await click("Find local runs and charts");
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
    loadCell: "HX711",
    notes: "first pass",
  }))
    await p.locator("[name=" + k + "]").fill(v);
  await choose("Motor connection", "Plugged");
  await expect(p.locator("[name=motorConnection]")).toHaveValue("Plugged");

  const propeller = p.locator(".setup-section").filter({
    has: p.getByRole("heading", { name: "Propeller", exact: true }),
  });
  await expect(propeller.locator(".setup-grid > div > span")).toHaveText([
    "Prop brand",
    "Prop diameter",
    "Prop pitch",
    "Prop model (optional)",
  ]);
  await choose("Test voltage", "12S");
  await choose("Prop diameter unit", "mm");
  await expect(p.locator("[name=prop]")).toHaveValue("127.0");
  await p.screenshot({ path: "test-results/setup.png", fullPage: true });
  await click("Save run");
  await p.locator(".runs").waitFor();
  await p.getByLabel("Show Power", { exact: true }).uncheck();
  await p.reload();
  await checkDefaults();
  for (const k of ["Current", "Power", "Efficiency"])
    await p.getByLabel("Show " + k, { exact: true }).uncheck();
  await p.getByLabel("Show Thrust", { exact: true }).check();
  for (const picked of await p
    .locator(".runs tr:has(.public-status) input")
    .all())
    await picked.uncheck();
  await p.getByLabel("Compare Local Saved", { exact: true }).check();
  await expect(
    p.locator(".runs tbody tr").filter({ hasText: "Saved" }),
  ).toContainText("F405");

  await expect(p.locator(".runs")).toContainText("0802");

  const yellow = p.locator("button.unpublished").first();
  await p.mouse.move(0, 0);
  await expect(yellow.locator(".state")).toBeVisible();
  await expect(yellow).toHaveCSS("background-color", "rgb(255, 187, 0)");
  await yellow.hover();
  await expect(yellow.locator(".action")).toBeVisible();
  await expect(yellow).toHaveCSS("background-color", "rgb(73, 211, 145)");
  await yellow.click();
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

  expect(url.searchParams.get("title")).toBe(
    "Xing Micro · 0802 · 1,900 KV · Gemfan 127.0mm × 4.1in · 12S",
  );
  const fragment = url.searchParams
    .get("body")
    .split("#review=")[1]
    .split(")")[0];
  const review = await browser.newPage();
  await review.goto(p.url().split("#")[0] + "#review=" + fragment);
  await expect(
    review.getByRole("heading", { name: /Xing Micro/ }),
  ).toBeVisible();
  await expect(review.getByLabel("Approval command")).toHaveValue("/approve");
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
  await click("Find local runs and charts");
  await expect(p.getByText("In library", { exact: true })).toBeVisible();

  await p.locator("#files").setInputFiles({
    name: "new.csv",
    mimeType: "text/csv",
    buffer: Buffer.from("time_ms,throttle_pct,thrust_g\n0,0,0\n100,50,75"),
  });

  await choose("Reuse setup", "Saved");
  await expect(p.locator("[name=diameter]")).toHaveValue("08");
  await expect(p.locator("[name=height]")).toHaveValue("02");
  await expect(p.locator("[name=motorConnection]")).toHaveValue("Plugged");
  await choose("Motor brand", "xin");
  await expect(p.locator("[name=motorBrand]")).toHaveValue("Xing");

  await expect(p.locator("[name=fc]")).toHaveValue("F405");
  await p.locator("[name=linked]").check();
  await expect(p.locator("[name=fc]")).toHaveValue("AM32");
  await expect(p.locator("[name=fcFirmware]")).toHaveValue("Betaflight");
  await p.locator("[name=linked]").uncheck();
  await expect(p.locator("[name=fc]")).toHaveValue("F405");
  await p.locator("[name=linked]").check();
  await p.locator("[name=loadCell]").fill("HX711");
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
  await expect(p.locator(".runs tbody tr")).toHaveCount(2 + communityCount);
  await click("KV");
  await expect(
    p.locator(".runs tbody tr:has(.unpublished)").first(),
  ).toContainText("1,900");
  await expect(p.locator(".recharts-line-curve")).toHaveCount(4);

  await click("Filters");
  const filters = p.locator(".filters");
  await expect(filters.locator("select")).toHaveCount(22);
  const filterNames = await filters
    .locator("select")
    .evaluateAll((nodes) =>
      nodes.map((node) => node.getAttribute("aria-label")),
    );
  expect(filterNames.indexOf("Motor brand")).toBeLessThan(
    filterNames.indexOf("Stator ⌀ (mm)"),
  );
  expect(filterNames.indexOf("Motor model")).toBeLessThan(
    filterNames.indexOf("Stator ⌀ (mm)"),
  );
  expect(filterNames.indexOf("Prop brand")).toBeLessThan(
    filterNames.indexOf("Prop model"),
  );
  expect(filterNames.indexOf("Prop model")).toBeLessThan(
    filterNames.indexOf("Prop diameter"),
  );
  await expect(
    filters.getByLabel("Motor connection").locator("option"),
  ).toHaveText(["All", "Plugged", "Soldered"]);
  await filters.getByLabel("Source").selectOption("Local");
  await filters
    .getByLabel("Prop diameter")
    .selectOption({ label: "5.0in / 127.0mm" });
  await expect(p.locator(".runs tbody tr")).toHaveCount(2);
  await filters
    .getByRole("combobox", { name: "AIO", exact: true })
    .selectOption("Yes");
  await expect(p.locator(".runs tbody tr")).toHaveCount(1);
  await expect(p.locator(".runs tbody tr")).toContainText("Bluejay");
  await filters.getByLabel("Load cell").selectOption("HX711");
  await expect(p.locator(".runs tbody tr")).toHaveCount(1);
  await click("Clear filters");
  await filters.getByLabel("Status").selectOption("Unpublished");
  await filters.getByLabel("Notes").fill("PASS");
  await expect(p.locator(".runs tbody tr")).toHaveCount(1);
  await p.screenshot({ path: "test-results/filters.png", fullPage: true });
  await click("Clear filters");

  if (communityCount) {
    const { readdir } = await import("node:fs/promises");
    const first = (await readdir("runs")).find((file) =>
      file.endsWith(".json"),
    );
    const record = JSON.parse(await readFile("runs/" + first, "utf8"));
    const { submittedBy, selected, ...local } = record;
    await p.evaluate(
      async (entry) => {
        const db = await new Promise((resolve) => {
          const r = indexedDB.open("crowdbench");
          r.onsuccess = () => resolve(r.result);
        });
        const tx = db.transaction("entries", "readwrite");
        tx.objectStore("entries").put(entry);
        await new Promise((resolve) => (tx.oncomplete = resolve));
        db.close();
      },
      { ...local, info: "Local copy", motors: selected },
    );
    await p.reload();
    const published = p.locator("button.published").first();
    await p.mouse.move(0, 0);
    await expect(published).toHaveCSS("background-color", "rgb(73, 211, 145)");
    await p.screenshot({ path: "test-results/status.png", fullPage: true });
    await click("Filters");
    await filters.getByLabel("Submitted by").selectOption(submittedBy);
    await filters.getByLabel("Status").selectOption("Published");
    await filters.getByLabel("Source").selectOption("Community");
    await expect(p.locator(".runs .publication")).toHaveCount(0);
    await expect(p.locator(".runs .public-status").first()).toBeVisible();
    await filters.getByLabel("Source").selectOption("Local");
    await expect(p.locator(".runs tbody tr")).toHaveCount(1);
    await p.locator(".runs tbody input").focus();
    await p.keyboard.press("Tab");
    await expect(published).toBeFocused();
    await expect(published.locator(".action")).toHaveText("Delete");
    await expect(published).toHaveCSS("background-color", "rgb(255, 105, 105)");
    await published.hover();
    await expect(published.locator(".action")).toBeVisible();
    p.once("dialog", async (d) => {
      expect(d.message()).toContain("community run will remain");
      await d.dismiss();
    });
    await published.click();
    await expect(published).toBeVisible();
    p.once("dialog", (d) => d.accept());
    await published.click();
    await expect(published).toHaveCount(0);
    await click("Clear filters");
    await p.reload();
    await expect(p.locator(".public-status")).toHaveCount(communityCount);
    await expect(p.locator("button.published")).toHaveCount(0);
    await click("Filters");
  }
  const clearSelection = p.locator(
    '.runs thead input[aria-label="Clear selected runs"]',
  );
  await expect(p.locator(".runs tr.picked")).toHaveCount(2);
  expect(await clearSelection.evaluate((el) => el.indeterminate)).toBe(true);
  await expect(clearSelection).toHaveCSS("accent-color", "rgb(138, 138, 138)");
  await clearSelection.click();
  await expect(p.locator(".runs tr.picked")).toHaveCount(0);
  await expect(clearSelection).toBeDisabled();
  await p.getByTitle("3D charts").click();
  await p.locator(".sweep-graph").waitFor();
  await expectCompactTableTools();
  const comparisonHeading = p.locator(".comparison-panel > .section-heading");
  await expect(comparisonHeading.locator("h2")).toHaveText(
    "Chart review and comparison",
  );
  const chartSelectionHeading = p.locator(
    ".runs-panel > .section-heading.runs-heading",
  );
  await expect(chartSelectionHeading).toContainText("2 of 2 selected");
  await expect(comparisonHeading).not.toContainText("selected");
  const chartShare = comparisonHeading.getByRole("button", {
    name: "Share",
    exact: true,
  });
  const chartFullscreen = comparisonHeading.getByRole("button", {
    name: "Full screen",
    exact: true,
  });
  await expect(chartShare).toBeVisible();
  await expect(chartFullscreen).toBeVisible();
  await chartFullscreen.click();
  await expect(p.locator(".comparison-panel")).toHaveClass(/chart-fullscreen/);
  await expect
    .poll(async () =>
      Math.round((await p.locator(".sweep-graph").boundingBox()).height),
    )
    .toBeGreaterThan(500);
  await p.keyboard.press("Escape");
  await expect(p.locator(".comparison-panel")).not.toHaveClass(
    /chart-fullscreen/,
  );
  const chartLegend = p.locator(".comparison-panel > .legend button");
  await expect(chartLegend).toHaveCount(2);
  await expect(chartLegend.first()).toContainText(
    "#1 Community · TEBS Lucid 1-2S AIO - HM EX1202.5 11k - HQ 3522",
  );
  await expect(chartLegend.nth(1)).toContainText(
    "#2 Community · FREN G-Wing AIO - HM EX1202.5 11k - HQ 3522",
  );
  await expect(p.getByLabel("Surface Thrust", { exact: true })).toBeChecked();
  await expect(
    p.getByLabel("Surface Efficiency", { exact: true }),
  ).toBeChecked();
  await expect(p.locator(".chart-controls-help")).toHaveAttribute(
    "title",
    "Drag to rotate · Scroll to zoom · Shift-drag to pan · Click a point to lock the cursor",
  );
  await expect(p.locator(".chart-instructions")).toHaveCount(0);
  await expect(p.getByRole("button", { name: "Reset view" })).toBeVisible();
  for (const preset of ["Orbit", "Front", "Side", "Top"])
    await expect(
      p.getByRole("button", { name: preset, exact: true }),
    ).toHaveCount(0);
  const sweep = p.locator(".sweep-graph");
  const chartTable = p.locator(".runs");
  await expect(chartTable.locator("tbody tr")).toHaveCount(3);
  await expect(chartTable.locator("tbody tr.picked")).toHaveCount(2);
  await expect(chartTable.locator("thead")).toContainText("Chart");
  await expect(chartTable.locator("thead")).toContainText("Voltage layers");
  const chartSweep = p.locator(".comparison-panel").getByRole("button", {
    name: "Sweep only",
    exact: true,
  });
  const readSweepColumns = () =>
    sweep.evaluate((el) =>
      (el.data ?? [])
        .filter((trace) => trace.type === "surface")
        .map(
          (trace) =>
            (trace.x ?? []).filter((value) => typeof value === "number").length,
        ),
    );
  const fullSweepRange = await sweep.evaluate(
    (el) => el.layout.scene.xaxis.range,
  );
  const fullSweepColumns = await readSweepColumns();
  const chartSmoothing = p
    .locator(".comparison-panel")
    .getByRole("slider", { name: "Smoothing", exact: true });
  const readSurfaceZ = () =>
    sweep.evaluate((el) =>
      JSON.stringify(
        (el.data ?? [])
          .filter((trace) => trace.type === "surface")
          .map((trace) => trace.z),
      ),
    );
  await expect(chartSmoothing).toHaveValue("1");
  const defaultSurfaceZ = await readSurfaceZ();
  await chartSmoothing.fill("0");
  await expect(chartSmoothing).toHaveValue("0");
  await expect.poll(readSurfaceZ).not.toBe(defaultSurfaceZ);
  const unsmoothedSurfaceZ = await readSurfaceZ();
  await chartSmoothing.fill("10");
  await expect(chartSmoothing).toHaveValue("10");
  await expect.poll(readSurfaceZ).not.toBe(unsmoothedSurfaceZ);
  await chartSmoothing.fill("1");
  await expect(chartSmoothing).toHaveValue("1");
  await expect.poll(readSurfaceZ).toBe(defaultSurfaceZ);
  await expect(chartSweep).toHaveAttribute("aria-pressed", "false");
  await chartSweep.click();
  await expect(chartSweep).toHaveAttribute("aria-pressed", "true");
  await expect
    .poll(async () =>
      JSON.stringify(await sweep.evaluate((el) => el.layout.scene.xaxis.range)),
    )
    .toBe(JSON.stringify([15, 25]));
  expect((await readSweepColumns())[0]).toBeLessThan(fullSweepColumns[0]);
  await expect
    .poll(async () =>
      sweep.evaluate((el) => {
        const values = (el.data ?? []).flatMap((trace) =>
          (trace.x ?? []).filter((value) => typeof value === "number"),
        );
        return (
          values.length > 0 &&
          values.every((value) => value >= 15 && value <= 25)
        );
      }),
    )
    .toBe(true);
  await chartSweep.click();
  await expect(chartSweep).toHaveAttribute("aria-pressed", "false");
  await expect
    .poll(async () =>
      JSON.stringify(await sweep.evaluate((el) => el.layout.scene.xaxis.range)),
    )
    .toBe(JSON.stringify(fullSweepRange));
  await p.waitForTimeout(350);
  const readChartView = () =>
    sweep.evaluate((el) => ({
      camera: el._fullLayout?.scene?.camera ?? el.layout.scene.camera,
      aspectratio:
        el._fullLayout?.scene?.aspectratio ?? el.layout.scene.aspectratio,
      dragmode: el._fullLayout?.scene?.dragmode,
    }));
  await expect
    .poll(async () => sweep.evaluate((el) => el._fullLayout?.scene?.dragmode))
    .toBe("turntable");
  const sweepBox = await sweep.boundingBox();
  expect(sweepBox).not.toBeNull();
  await p.mouse.move(
    sweepBox.x + sweepBox.width / 2,
    sweepBox.y + sweepBox.height / 2,
  );
  await p.mouse.down();
  await p.mouse.move(
    sweepBox.x + sweepBox.width / 2 + 90,
    sweepBox.y + sweepBox.height / 2 + 40,
    { steps: 8 },
  );
  await p.mouse.up();
  await p.mouse.wheel(0, -300);
  await p.waitForTimeout(300);
  await p.mouse.move(
    sweepBox.x + sweepBox.width - 40,
    sweepBox.y + sweepBox.height / 2,
  );
  await expect(p.locator(".modebar")).toHaveCount(0);
  const reviewedView = JSON.stringify(await readChartView());
  const surfaceVoltage = p.getByLabel("Surface Voltage", { exact: true });
  await surfaceVoltage.check();
  await expect(p.locator(".sweep-library")).not.toContainText(
    "Each measurement uses its highest absolute value",
  );
  await expect
    .poll(async () => JSON.stringify(await readChartView()))
    .toBe(reviewedView);
  await surfaceVoltage.uncheck();
  await expect
    .poll(async () => JSON.stringify(await readChartView()))
    .toBe(reviewedView);
  const extrapolation = p.getByRole("slider", {
    name: "VBat Extrapolation",
  });
  await expect(extrapolation).toHaveValue("0");
  await expect(p.locator(".chart-extrapolation strong")).toHaveText("Off");
  const extrapolationBox = await extrapolation.boundingBox();
  expect(extrapolationBox).not.toBeNull();
  await extrapolation.focus();
  await extrapolation.press("ArrowRight");
  await expect(extrapolation).toHaveValue("1");
  await expect(p.locator(".chart-extrapolation strong")).toHaveText("0.20 V");
  expect(
    Math.abs((await extrapolation.boundingBox()).x - extrapolationBox.x),
  ).toBeLessThan(0.5);
  await extrapolation.press("ArrowRight");
  await expect(extrapolation).toHaveValue("2");
  await expect(p.locator(".chart-extrapolation strong")).toHaveText("0.10 V");
  expect(
    Math.abs((await extrapolation.boundingBox()).x - extrapolationBox.x),
  ).toBeLessThan(0.5);
  await extrapolation.press("ArrowRight");
  await expect(extrapolation).toHaveValue("3");
  await expect(p.locator(".chart-extrapolation strong")).toHaveText("0.01 V");
  expect(
    Math.abs((await extrapolation.boundingBox()).x - extrapolationBox.x),
  ).toBeLessThan(0.5);
  await extrapolation.press("ArrowRight");
  await expect(extrapolation).toHaveValue("3");
  await extrapolation.press("Home");
  await expect(extrapolation).toHaveValue("0");
  await chartLegend.nth(1).click();
  await expect(chartLegend).toHaveCount(1);
  await expect(chartSelectionHeading).toContainText("1 of 2 selected");
  await expect
    .poll(async () => JSON.stringify(await readChartView()))
    .toBe(reviewedView);
  await expect(
    chartTable.locator('tbody input[type="checkbox"]:not(:checked)').first(),
  ).toBeEnabled();
  await chartTable
    .locator('tbody input[type="checkbox"]:not(:checked)')
    .first()
    .check();
  await expect(chartLegend).toHaveCount(2);
  await expect(chartSelectionHeading).toContainText("2 of 2 selected");
  await expect
    .poll(async () => JSON.stringify(await readChartView()))
    .toBe(reviewedView);
  await expect(chartLegend.first().locator("svg path").first()).toHaveAttribute(
    "stroke-opacity",
    "0.9",
  );
  await expect(chartLegend.nth(1).locator("svg path").first()).toHaveAttribute(
    "stroke-opacity",
    "1",
  );
  await expect(chartLegend.nth(1).locator("svg path").first()).toHaveAttribute(
    "stroke-dasharray",
    "7 4",
  );
  await expect(
    chartTable.locator('tbody input[type="checkbox"]:not(:checked)').first(),
  ).toBeDisabled();
  const surfaceThrust = p.getByLabel("Surface Thrust", { exact: true });
  const surfaceEfficiency = p.getByLabel("Surface Efficiency", {
    exact: true,
  });
  const surfaceRpm = p.getByLabel("Surface RPM", { exact: true });
  const surfaceEscTemp = p.getByLabel("Surface ESC temp", { exact: true });
  await surfaceEfficiency.uncheck();
  await expect
    .poll(async () => JSON.stringify(await readChartView()))
    .toBe(reviewedView);
  const allSurfacesHaveData = () =>
    sweep.evaluate((el) => {
      const surfaces = (el.data ?? []).filter(
        (trace) => trace.type === "surface",
      );
      return (
        surfaces.length === 2 &&
        surfaces.every((trace) =>
          (trace.z ?? []).some((row) =>
            row.some((value) => typeof value === "number" && value !== null),
          ),
        )
      );
    });
  await surfaceThrust.uncheck();
  await surfaceRpm.check();
  await expect(p.locator(".chart-motor-select")).toHaveCount(0);
  await expect.poll(allSurfacesHaveData).toBe(true);
  await surfaceRpm.uncheck();
  await surfaceEscTemp.check();
  await expect(p.locator(".chart-motor-select")).toHaveCount(0);
  await expect.poll(allSurfacesHaveData).toBe(true);
  await surfaceEscTemp.uncheck();
  await surfaceThrust.check();
  await extrapolation.fill("3");
  await expect(extrapolation).toHaveValue("3");
  await expect(p.locator(".chart-extrapolation strong")).toHaveText("0.01 V");
  await expect
    .poll(async () =>
      p.locator(".sweep-graph").evaluate((el) => {
        const wires = (el.data ?? []).filter(
          (trace) => trace.type === "scatter3d",
        );
        if (wires.length !== 2) return false;
        const rows = wires.map(
          (trace) => new Set((trace.y ?? []).filter((v) => v !== null)).size,
        );
        return (
          rows[0] === rows[1] &&
          rows[0] > 15 &&
          JSON.stringify(wires[0].x) === JSON.stringify(wires[1].x) &&
          JSON.stringify(wires[0].y) === JSON.stringify(wires[1].y)
        );
      }),
    )
    .toBe(true);
  const plot = await p.locator(".sweep-graph").evaluate((el) => {
    const data = el.data ?? [];
    return {
      colors: data.map((trace) =>
        trace.type === "surface"
          ? trace.colorscale?.[0]?.[1]
          : trace.line?.color,
      ),
      surfaceOpacity: data
        .filter((trace) => trace.type === "surface")
        .map((trace) => Number(trace.opacity.toFixed(2))),
      wireOpacity: data
        .filter((trace) => trace.type === "scatter3d")
        .map((trace) => Number(trace.opacity.toFixed(2))),
      wireDash: data
        .filter((trace) => trace.type === "scatter3d")
        .map((trace) => trace.line?.dash),
    };
  });
  expect(plot).toEqual({
    colors: ["#35c581", "#35c581", "#35c581", "#35c581"],
    surfaceOpacity: [0.34, 0.01],
    wireOpacity: [0.9, 1],
    wireDash: ["solid", "solid"],
  });
  const expectedChartView = await readChartView();
  await chartShare.click();
  await expect(p.locator(".chart-share-toast")).toHaveText("Link copied");
  const chartShareUrl = await p.evaluate(() => navigator.clipboard.readText());
  const sharedChartUrl = new URL(chartShareUrl);
  expect(sharedChartUrl.hash).toMatch(
    /^#c=184cf282-c3d6-4fb4-89e1-4ae78e12ee4d,f90dd58c-868a-4c54-a522-db35315df2d5;m=10;f=2;x=0\.01;c=/,
  );
  expect(chartShareUrl.length).toBeLessThan(220);
  const sharedChart = await context.newPage();
  sharedChart.setDefaultTimeout(10000);
  await sharedChart.setDefaultNavigationTimeout(30000);
  await sharedChart.goto(chartShareUrl);
  await sharedChart.locator(".sweep-graph").waitFor();
  await sharedChart.waitForTimeout(700);
  await expect(
    sharedChart.getByLabel("Surface Thrust", { exact: true }),
  ).toBeChecked();
  await expect(
    sharedChart.getByLabel("Surface Efficiency", { exact: true }),
  ).not.toBeChecked();
  await expect(
    sharedChart.getByRole("slider", { name: "Smoothing", exact: true }),
  ).toHaveValue("1");
  await expect(
    sharedChart.getByRole("slider", { name: "VBat Extrapolation" }),
  ).toHaveValue("3");
  await expect(
    sharedChart.locator(".comparison-panel > .legend button"),
  ).toHaveCount(2);
  const sharedView = await sharedChart
    .locator(".sweep-graph")
    .evaluate((el) => ({
      camera: el._fullLayout?.scene?.camera ?? el.layout.scene.camera,
      aspectratio:
        el._fullLayout?.scene?.aspectratio ?? el.layout.scene.aspectratio,
    }));
  for (const axis of ["x", "y", "z"])
    expect(
      Math.abs(
        sharedView.camera.eye[axis] - expectedChartView.camera.eye[axis],
      ),
    ).toBeLessThan(0.001);
  for (const axis of ["x", "y", "z"])
    expect(
      Math.abs(
        sharedView.aspectratio[axis] - expectedChartView.aspectratio[axis],
      ),
    ).toBeLessThan(0.001);
  await sharedChart.close();
  await chartLegend.nth(1).click();
  await expect(chartLegend).toHaveCount(1);
  await expect
    .poll(async () => JSON.stringify(await readChartView()))
    .toBe(reviewedView);
  await expect(chartSelectionHeading).toContainText("1 of 2 selected");
  await expect(
    chartTable.locator('tbody input[type="checkbox"]:not(:checked)').first(),
  ).toBeEnabled();
  await p.setViewportSize({ width: 3840, height: 1600 });
  await p.waitForTimeout(300);
  const wideContent = await p.locator(".content").boundingBox();
  expect(wideContent).not.toBeNull();
  expect(wideContent.width).toBeGreaterThan(2500);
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
