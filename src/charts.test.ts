import "fake-indexeddb/auto";
import { openDB } from "idb";
import { expect, test } from "vitest";
import {
  chartKind,
  chartLog,
  measurementCount,
  findCharts,
  readChart,
} from "./charts";
import { community, recordFor, validateRecord } from "./community";
import { issueDraft, fingerprint } from "./issue";
import { prepareSweep, surface } from "./sweep";
import { libraryRows } from "./library";

function fixture() {
  return {
    kind: chartKind,
    name: "Hardware sweep",
    layers: [4.2, 3.4, 2.8].map((voltage) => ({
      selected: [0],
      identity: { uid: "private-id" },
      notes: "private notes",
      profile: {
        points: [
          { timeMs: 0, throttle: 0 },
          { timeMs: 100, throttle: 50 },
        ],
      },
      samples: [
        { t: 0, throttle: 0, voltage, current: 0 },
        { t: 100, throttle: 50, voltage, current: 3, thrustG: 40, raw: 12345 },
      ],
    })),
  };
}
function entry() {
  return { ...community[0], ...chartLog(fixture()), id: crypto.randomUUID() };
}
test("imports a same-origin snapshot without modifying the original", async () => {
  const db = await openDB("betabench-sweeps", 1, {
    upgrade(db) {
      db.createObjectStore("directory");
      db.createObjectStore("snapshots");
    },
  });
  const item = { id: "local", name: "Voltages" };
  const raw = fixture().layers;
  await db.put("directory", item, item.id);
  await db.put("snapshots", raw, item.id);
  expect(await findCharts()).toEqual([item]);
  const log = await readChart(item);
  expect(measurementCount(log)).toBe(6);
  expect(log.layers?.map((r) => r.samples[0].voltage)).toEqual([2.8, 3.4, 4.2]);
  expect(await db.get("snapshots", item.id)).toEqual(raw);
  db.close();
});
test("round trips a chart through the public record, credit and GitHub draft", async () => {
  const e = entry();
  const record = recordFor(e);
  const body = JSON.stringify(record);
  expect(body).not.toMatch(
    /private-id|private notes|"raw"|sourceId|submittedBy/,
  );
  const log = chartLog(JSON.parse(body));
  expect(log.layers).toEqual(e.layers);
  const published = validateRecord(
    JSON.stringify({
      ...record,
      submittedBy: "tester",
      submittedAt: new Date().toISOString(),
    }),
    e.id + ".json",
    true,
  );
  expect(published.layers).toEqual(e.layers);
  expect(libraryRows([e, published])[0].publishedCopy?.submittedBy).toBe(
    "tester",
  );
  const draft = await issueDraft(e);
  const params = new URL(draft.attachment).searchParams;
  expect(params.get("title")).toContain("3D VBat");
  expect(params.get("body")).toContain(await fingerprint(body));
  expect(params.get("body")).toContain("6 samples");
});
test("checks every layer and rejects extra private fields", () => {
  const e = entry();
  const record = JSON.parse(JSON.stringify(recordFor(e)));
  const check = () => validateRecord(JSON.stringify(record), e.id + ".json");
  expect(check).not.toThrow();
  record.layers[2].samples[1].raw = 1;
  expect(check).toThrow();
  delete record.layers[2].samples[1].raw;
  record.layers[2].samples[0].voltage = 2.8;
  expect(check).toThrow(/Duplicate/);
  record.layers[2].samples[0].voltage = 4.2;
  record.layers[1].profile.points[1].throttle = 75;
  expect(check).toThrow(/profile/);
});
test("keeps unavailable current out of the surface and marks simulation", () => {
  const raw = fixture();
  Object.assign(raw.layers[0].samples[1], { cellCount: 0 });
  Object.assign(raw.layers[1], { simulated: true });
  const log = chartLog(raw);
  expect(log.info).toMatch(/^Simulator/);
  expect(surface(prepareSweep(log.layers!), "current", "g", 0).z[2]).toEqual([
    0,
    null,
  ]);
});

test("one picker recognizes mixed runs and charts from content and keeps chart setup", async () => {
  const { parseImport } = await import("./import");
  const chart = entry();
  const logs = [
    parseImport(
      "time_ms,throttle_pct,voltage_V,current_A\n0,0,4,0\n50,60,3,8",
      "run.csv",
    ),
    parseImport(JSON.stringify(fixture()), "sweep.json"),
    parseImport(JSON.stringify(recordFor(community[0])), "run.json"),
    parseImport(JSON.stringify(recordFor(chart)), "published.json"),
  ];
  expect(logs.map((l) => l.layers?.length)).toEqual([
    undefined,
    3,
    undefined,
    3,
  ]);
  expect(logs[0].samples[1].power).toBe(24);
  expect(logs[3]).toMatchObject({ name: chart.name, esc: chart.esc });
  expect(logs[3]).not.toHaveProperty("id");
  expect(() =>
    parseImport(JSON.stringify({ ...fixture(), layers: [] }), "bad.json"),
  ).toThrow(/layers/);
});
