import { expect, test } from "vitest";
import { community, validateRecord, recordFor } from "./community";
import { examples, sameTrace, type Sample } from "./types";
import { format, stator, suggestions } from "./Setup";
function halfRiseTime(
  samples: Sample[],
  key: "current" | "thrustG",
  time: (sample: Sample) => number,
  startMs: number,
) {
  const points = samples.flatMap((sample) => {
    const value = sample[key];
    return typeof value === "number" && Number.isFinite(value)
      ? [{ time: time(sample), value }]
      : [];
  });
  const before = points.filter(
    (point) => point.time >= startMs - 400 && point.time < startMs,
  );
  const after = points.filter(
    (point) => point.time >= startMs && point.time <= startMs + 1600,
  );
  const tail = after.filter((point) => point.time >= startMs + 1200);
  if (!before.length || !after.length || !tail.length) return undefined;
  const average = (values: number[]) =>
    values.reduce((sum, value) => sum + value, 0) / values.length;
  const baseline = average(before.map((point) => point.value));
  const plateau = average(tail.map((point) => point.value));
  if (plateau - baseline < (key === "current" ? 0.1 : 1)) return undefined;
  const target = baseline + (plateau - baseline) / 2;
  let previous = before.at(-1)!;
  for (const next of after) {
    if (next.value >= target) {
      if (next.time === previous.time || next.value === previous.value)
        return next.time;
      return (
        next.time -
        ((next.time - previous.time) * (next.value - target)) /
          (next.value - previous.value)
      );
    }
    previous = next;
  }
  return after.at(-1)!.time;
}
test("validate every repository record and keep IDs unique", () => {
  expect(new Set(community.map((e) => e.id)).size).toBe(community.length);
  expect(community.every((e) => !e.escFirmware.includes('"'))).toBe(true);
  expect(
    community
      .filter((e) => e.diameter === 8)
      .every((e) => e.motorConnection === "Plugged"),
  ).toBe(true);
  expect(
    community
      .filter((e) => e.diameter === 12)
      .every((e) => e.motorConnection === "Soldered"),
  ).toBe(true);
  expect(
    community.every(
      (e) =>
        typeof e.submittedAt === "string" &&
        !Number.isNaN(Date.parse(e.submittedAt)),
    ),
  ).toBe(true);
});
test("legacy published runs receive the aligned load-cell clock", () => {
  expect(community.length).toBeGreaterThan(0);
  expect(
    community.every((e) =>
      e.samples.every(
        (sample) => Number.isFinite(sample.hxTimeMs) && sample.hxTimeMs! >= 0,
      ),
    ),
  ).toBe(true);
  const legacy = community.filter(
    (e) => !e.samples.some((sample) => sample.batteryTimeMs !== undefined),
  );
  expect(legacy.length).toBeGreaterThan(0);
  for (const entry of legacy) {
    const offsets = entry.samples
      .filter((sample) => sample.t >= 400)
      .map((sample) => sample.t - sample.hxTimeMs!);
    const offset = offsets[0];
    expect(offset, entry.name).toBeGreaterThanOrEqual(0);
    expect(offset, entry.name).toBeLessThanOrEqual(300);
    expect(
      offsets.every((value) => Math.abs(value - offset) < 1e-6),
      entry.name,
    ).toBe(true);
    for (let i = 1; i < entry.samples.length; i++) {
      if (entry.samples[i].throttle - entry.samples[i - 1].throttle <= 10)
        continue;
      const startMs = entry.samples[i].t;
      const before = entry.samples.filter(
        (sample) =>
          sample.t >= startMs - 400 &&
          sample.t < startMs &&
          Number.isFinite(sample.thrustG),
      );
      const after = entry.samples.filter(
        (sample) =>
          sample.t >= startMs &&
          sample.t <= startMs + 1600 &&
          Number.isFinite(sample.thrustG),
      );
      const tail = after.filter((sample) => sample.t >= startMs + 1200);
      expect(before.length, entry.name).toBeGreaterThan(0);
      expect(after.length, entry.name).toBeGreaterThan(0);
      expect(tail.length, entry.name).toBeGreaterThan(0);
      const average = (samples: Sample[]) =>
        samples.reduce((sum, sample) => sum + sample.thrustG!, 0) /
        samples.length;
      const baseline = average(before);
      const plateau = average(tail);
      const noise = Math.max(
        ...before.map((sample) => Math.abs(sample.thrustG! - baseline)),
      );
      const threshold =
        baseline + Math.max(0.5, noise * 2, (plateau - baseline) * 0.05);
      const riseIndex = after.findIndex(
        (sample) => sample.thrustG! > threshold,
      );
      expect(riseIndex, entry.name).toBeGreaterThanOrEqual(0);
      expect(after[riseIndex].hxTimeMs, entry.name).toBeGreaterThanOrEqual(
        startMs,
      );
      if (riseIndex > 0)
        expect(
          after[riseIndex - 1].hxTimeMs,
          entry.name,
        ).toBeGreaterThanOrEqual(startMs);
    }
  }
});
test("accept valid repository records with current ESC firmware spelling", () => {
  const id = crypto.randomUUID();
  const record = {
    ...recordFor(examples[0]),
    id,
    escFirmware: "AM32 2.22",
  };
  expect(validateRecord(JSON.stringify(record), id + ".json").escFirmware).toBe(
    "AM32 2.22",
  );
});
test("submission drops private metadata and rejects unknown fields", () => {
  const id = crypto.randomUUID();
  const record = recordFor({ ...examples[0], id, sourceId: "private-id" });
  const file = id + ".json";
  expect(record).not.toHaveProperty("sourceId");
  expect(record).not.toHaveProperty("submittedBy");
  expect(record).not.toHaveProperty("submittedAt");
  expect(() => validateRecord(JSON.stringify(record), file, true)).toThrow();
  expect(() =>
    validateRecord(
      JSON.stringify({ ...record, submittedBy: "Pilot" }),
      file,
      true,
    ),
  ).toThrow("Missing submission date");
  expect(
    validateRecord(
      JSON.stringify({
        ...record,
        submittedBy: "Pilot",
        submittedAt: "2026-12-20T17:34:30Z",
      }),
      file,
      true,
    ).submittedBy,
  ).toBe("Pilot");
  expect(record).not.toHaveProperty("info");
  expect(validateRecord(JSON.stringify(record), file).id).toEqual(
    "public-" + id,
  );
  expect(() =>
    validateRecord(JSON.stringify({ ...record, sourceId: "secret" }), file),
  ).toThrow();
  expect(() =>
    validateRecord(JSON.stringify({ ...record, kv: 0 }), file),
  ).toThrow();
  expect(() =>
    validateRecord(JSON.stringify({ ...record, loadCell: "" }), file),
  ).toThrow();
  expect(() =>
    validateRecord(
      JSON.stringify({ ...record, motorConnection: "Solder" }),
      file,
    ),
  ).toThrow();
});
test("format dimensions and deduplicate templates across units and spelling", () => {
  expect(stator({ diameter: 8, height: 2 })).toBe("0802");
  expect(format("prop", "1")).toBe("1.0");
  expect(format("pitch", "1.25")).toBe("1.25");
  const rows = [
    examples[0],
    {
      ...examples[0],
      prop: 127,
      propUnit: "mm" as const,
      propBrand: " gemFAN ",
    },
  ];
  expect(suggestions(rows, "prop", "in")).toEqual([
    { id: "5.0", label: "5.0" },
  ]);
  expect(suggestions(rows, "propBrand")).toHaveLength(1);
});
test("old records match only when every measurement matches", () => {
  const a = examples[0].samples;
  const b = structuredClone(a);
  expect(sameTrace(a, b)).toBe(true);
  b[3].current = 100;
  expect(sameTrace(a, b)).toBe(false);
});
test("preserves playback timing, source timestamps and recording profile", () => {
  for (const timing of [
    "profile-monotonic-v1",
    "profile-synchronous-v1",
  ] as const) {
    const id = crypto.randomUUID();
    const profile = {
      points: [
        { timeMs: 0, throttle: 5 },
        { timeMs: 100, throttle: 5 },
      ],
    };
    const record = recordFor({
      ...examples[0],
      id,
      timing,
      profile,
      samples: [
        {
          t: 0,
          throttle: 5,
          commandTimeMs: 0,
          latencyMs: 32,
          batteryTimeMs: 10,
          motorTelemetryTimeMs: 12,
          hxTimeMs: 14,
          escTelemetryInvalidPct: [0],
          escTelemetryRejected: [0],
        },
        { t: 50, throttle: 5, commandTimeMs: 40, latencyMs: 30 },
      ],
    });
    const read = () => validateRecord(JSON.stringify(record), id + ".json");
    expect(read().timing).toBe(timing);
    expect(read().profile).toEqual(profile);
    expect(read().samples[0]).toMatchObject({
      batteryTimeMs: 10,
      motorTelemetryTimeMs: 12,
      hxTimeMs: 14,
      escTelemetryInvalidPct: [0],
      escTelemetryRejected: [0],
    });
    if (!("samples" in record)) throw Error("Expected a run");
    record.samples[1].commandTimeMs = 51;
    expect(read).toThrow();
  }
});
