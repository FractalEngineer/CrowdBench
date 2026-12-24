import { describe, expect, it } from "vitest";
import {
  chartEfficiency,
  efficiencySeries,
  metricTimeMs,
} from "./MeasurementsChart";
import type { Sample } from "./types";

const sample: Sample = {
  t: 1000,
  batteryTimeMs: 960,
  motorTelemetryTimeMs: 975,
  hxTimeMs: 920,
  throttle: 50,
};

describe("chart timeline", () => {
  it("plots each stream at its own acquisition time and falls back to t", () => {
    expect(metricTimeMs(sample, "throttle")).toBe(1000);
    expect(metricTimeMs(sample, "voltage")).toBe(960);
    expect(metricTimeMs(sample, "current")).toBe(960);
    expect(metricTimeMs(sample, "power")).toBe(960);
    expect(metricTimeMs(sample, "rpm")).toBe(975);
    expect(metricTimeMs(sample, "escTemp")).toBe(975);
    expect(metricTimeMs(sample, "thrustG")).toBe(920);
    expect(metricTimeMs(sample, "efficiency")).toBe(920);
    expect(
      metricTimeMs(
        { ...sample, batteryTimeMs: undefined, hxTimeMs: undefined },
        "thrustG",
      ),
    ).toBe(1000);
  });
});

describe("chart efficiency", () => {
  it("draws zero for zero power and preserves genuinely missing data", () => {
    expect(chartEfficiency({ ...sample, thrustG: 20, power: 0 })).toBe(0);
    expect(chartEfficiency({ ...sample, thrustG: 20, power: 0.5 })).toBe(0);
    expect(chartEfficiency({ ...sample, thrustG: 20, power: 10 })).toBe(2);
    expect(
      chartEfficiency({ ...sample, thrustG: undefined, power: 10 }),
    ).toBeUndefined();
    expect(
      chartEfficiency({ ...sample, thrustG: 20, power: undefined }),
    ).toBeUndefined();
  });
  it("fades efficiency in smoothly across the low-power gate", () => {
    const low = chartEfficiency({ ...sample, thrustG: 20, power: 1 }) ?? 0;
    const full = chartEfficiency({ ...sample, thrustG: 20, power: 2 }) ?? 0;
    expect(low).toBeGreaterThan(0);
    expect(low).toBeLessThan(full);
    expect(full).toBe(10);
  });
  it("smooths narrow efficiency spikes with a centered time window", () => {
    const points = [
      [0, 0, 0],
      [20, 10, 0.5],
      [40, 12, 2],
      [60, 10, 2],
      [80, 12, 2],
      [100, 0, 0],
    ].map(([t, thrustG, power]) => ({
      ...sample,
      t,
      batteryTimeMs: t,
      hxTimeMs: t,
      thrustG,
      power,
    }));
    const values = efficiencySeries(points);
    expect(values[2]).toBeCloseTo((0 + 0 + 6 + 5 + 6 + 0) / 6, 6);
    expect(values[2]).toBeLessThan(6);
  });
  it("pairs thrust with power interpolated at the load-cell timestamp", () => {
    const points: Sample[] = [
      {
        t: 0,
        batteryTimeMs: 0,
        hxTimeMs: 0,
        throttle: 0,
        thrustG: 0,
        power: 10,
      },
      {
        t: 500,
        batteryTimeMs: 500,
        hxTimeMs: 250,
        throttle: 50,
        thrustG: 15,
        power: 50,
      },
    ];
    expect(efficiencySeries(points)[1]).toBeCloseTo(15 / 30, 6);
  });
});
