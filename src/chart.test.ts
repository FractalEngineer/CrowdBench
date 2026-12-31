import { describe, expect, it } from "vitest";
import {
  canonicalizeMotorSeries,
  chartEfficiency,
  clipSweepSamples,
  curveControls,
  curveValue,
  deltaReadout,
  efficiencySeries,
  metricTimeMs,
  nearestPlottedPoint,
  plotSeries,
  smoothTrace,
  zoomTimeRange,
  type Metric,
  type PlottedCurve,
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
  it("keeps missing battery detections blank even beside valid power", () => {
    const rows = [0, 20, 40].map((t) => ({
      ...sample,
      t,
      hxTimeMs: t,
      batteryTimeMs: t,
      thrustG: 20,
      power: t === 20 ? undefined : 4,
    }));
    expect(efficiencySeries(rows)[1]).toBeUndefined();
  });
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
  it("does not average future thrust into efficiency before smoothing", () => {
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
    expect(values).toEqual([0, 0, 6, 5, 6, 0]);
  });
  it("pairs thrust with the latest power available at the load-cell timestamp", () => {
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
    expect(efficiencySeries(points)[1]).toBeCloseTo(15 / 10, 6);
  });
});

describe("graphical smoothing", () => {
  const points = [0, 5, 8, 1, 1, 10].map((value, i) => ({
    seconds: [0, 0.01, 0.05, 0.06, 0.2, 0.22][i],
    value,
    seriesIndex: 0,
    sampleIndex: i,
    metric: "current" as const,
  }));
  it("passes through every observation, without overshooting or moving peaks", () => {
    for (const radius of [0, 1]) {
      const curve = points.map((p, i) => ({
        ...p,
        controls: i && radius ? curveControls(points, i) : undefined,
      }));
      for (const [i, p] of curve.entries()) {
        expect(curveValue(curve, p.seconds)).toBe(p.value);
        if (!i) continue;
        const a = curve[i - 1];
        for (let j = 1; j < 20; j++) {
          const value = curveValue(
            curve,
            a.seconds + ((p.seconds - a.seconds) * j) / 20,
          )!;
          expect(value).toBeGreaterThanOrEqual(
            Math.min(a.value, p.value) - 1e-9,
          );
          expect(value).toBeLessThanOrEqual(Math.max(a.value, p.value) + 1e-9);
        }
      }
    }
  });
  it("progressively rounds spikes at the same timestamp", () => {
    const line = Array.from({ length: 41 }, (_, seconds) => ({
      ...points[0],
      seconds,
      value: seconds === 20 ? 10 : 0,
    }));
    let lastPeak = 10;
    for (let radius = 1; radius <= 10; radius++) {
      const trace = line.map((p) => ({ ...p }));
      smoothTrace(trace, radius);
      const peak = trace[20].value;
      if (radius === 1) expect(peak).toBe(10);
      else expect(peak).toBeLessThan(lastPeak);
      lastPeak = peak;
      expect(Math.max(...trace.map((p) => p.value))).toBe(peak);
      expect(trace[19].value).toBeCloseTo(trace[21].value);
      expect(trace.map((p) => p.seconds)).toEqual(line.map((p) => p.seconds));
    }
  });
  it("preserves irregular linear ramps and isolates gaps and steps", () => {
    const ramp = points.map((p) => ({ ...p, value: 3 * p.seconds + 1 }));
    smoothTrace(ramp, 5);
    ramp.forEach((p) => expect(p.value).toBeCloseTo(3 * p.seconds + 1));
    for (const boundary of ["hold", "gap"]) {
      const step = points.map((p, i) => ({
        ...p,
        value: i < 3 ? 0 : 1,
        [boundary]: i === 3,
      }));
      smoothTrace(step, 10);
      expect(step.map((p) => p.value)).toEqual([0, 0, 0, 1, 1, 1]);
    }
  });
  it("holds across command edges and leaves gaps blank", () => {
    expect(curveValue([points[0], { ...points[1], hold: true }], 0.005)).toBe(
      0,
    );
    expect(
      curveValue([points[0], { ...points[1], gap: true }], 0.005),
    ).toBeUndefined();
  });
  it("smooths on each trace clock and includes throttle", () => {
    const build = (
      sampleTime: (index: number) => number,
      throttleFor: (index: number) => number = () => 50,
    ): Sample[] =>
      Array.from({ length: 9 }, (_, index) => ({
        ...sample,
        t: sampleTime(index),
        batteryTimeMs: index * 100,
        hxTimeMs: index * 100,
        motorTelemetryTimeMs: index * 100,
        throttle: throttleFor(index),
        voltage: 10,
        current: index === 4 ? 10 : 0,
        power: index === 4 ? 20 : 0,
        thrustG: index === 4 ? 10 : 0,
        rpm: [index === 4 ? 1000 : 0],
        escTemperature: [index === 4 ? 40 : 20],
      }));
    const active: Metric[] = [
      "throttle",
      "voltage",
      "current",
      "power",
      "thrustG",
      "rpm",
      "escTemp",
    ];
    const sparse = plotSeries(
      {
        id: "sparse",
        name: "",
        samples: build((index) => index * 1000),
        motors: [0],
      },
      0,
      active,
      "g",
      2,
    );
    const dense = plotSeries(
      {
        id: "dense",
        name: "",
        samples: build((index) => index * 100),
        motors: [0],
      },
      0,
      active,
      "g",
      2,
    );
    const curve = (series: typeof sparse, metric: Metric, motor?: number) =>
      series._curves!.find(
        (candidate) => candidate.metric === metric && candidate.motor === motor,
      )!;
    for (const [metric, motor] of [
      ["voltage", undefined],
      ["current", undefined],
      ["power", undefined],
      ["thrustG", undefined],
      ["rpm", 0],
      ["escTemp", 0],
    ] as const) {
      expect(curve(sparse, metric, motor).points.map((p) => p.value)).toEqual(
        curve(dense, metric, motor).points.map((p) => p.value),
      );
    }
    const steppedSamples = build(
      (index) => index * 100,
      (index) => (index < 4 ? 0 : 50),
    );
    const raw = curve(
      plotSeries(
        { id: "raw", name: "", samples: steppedSamples, motors: [0] },
        0,
        ["throttle"],
        "g",
        0,
      ),
      "throttle",
    );
    expect(raw.points.map((p) => p.value)).toEqual([
      0, 0, 0, 0, 50, 50, 50, 50, 50,
    ]);
    expect(raw.points.every((p) => p.hold)).toBe(true);
    const smoothed = curve(
      plotSeries(
        { id: "smoothed", name: "", samples: steppedSamples, motors: [0] },
        0,
        ["throttle"],
        "g",
        2,
      ),
      "throttle",
    );
    expect(smoothed.points.every((p) => !p.hold)).toBe(true);
    expect(smoothed.points[4].value).toBeGreaterThan(0);
    expect(smoothed.points[4].value).toBeLessThan(50);
  });
});

describe("chart zoom", () => {
  it("zooms around the pointer and clamps to the full time range", () => {
    const full: [number, number] = [0, 10];
    expect(zoomTimeRange(full, full, 0.5, 0.5)).toEqual([2.5, 7.5]);
    expect(zoomTimeRange([2.5, 7.5], full, 0, 0.5)).toEqual([2.5, 5]);
    expect(zoomTimeRange([2.5, 7.5], full, 1, 0.5)).toEqual([5, 7.5]);
    expect(zoomTimeRange([2.5, 7.5], full, 0.5, 2)).toBeUndefined();
    const minimum = zoomTimeRange(full, full, 0.5, 0.0001);
    expect(minimum?.[0]).toBeCloseTo(4.9, 6);
    expect(minimum?.[1]).toBeCloseTo(5.1, 6);
  });
});

describe("sweep-only clipping", () => {
  it("removes samples outside the 15–25 second sweep", () => {
    const samples = [14.99, 15, 20, 25, 25.01].map((seconds) => ({
      ...sample,
      t: seconds * 1000,
    }));
    expect(clipSweepSamples(samples).map((item) => item.t / 1000)).toEqual([
      15, 20, 25,
    ]);
  });
});

describe("motor telemetry comparison", () => {
  it("normalizes each single-motor run to the same motor channel", () => {
    const routed = canonicalizeMotorSeries({
      id: "motor-3",
      name: "Run recorded on motor 3",
      motors: [3],
      samples: [
        {
          ...sample,
          rpm: [100, 200, 300, 400],
          escTemperature: [20, 22, 24, 26],
        },
      ],
    });
    expect(routed.motors).toEqual([0]);
    expect(routed.samples[0].rpm).toEqual([400]);
    expect(routed.samples[0].escTemperature).toEqual([26]);
  });
});

describe("locked chart pointer", () => {
  const curves: PlottedCurve[] = [
    {
      key: "current-line",
      metric: "current",
      seriesIndex: 0,
      points: [
        {
          seconds: 1,
          value: 1,
          seriesIndex: 0,
          sampleIndex: 0,
          metric: "current",
        },
        {
          seconds: 2,
          value: 2,
          seriesIndex: 0,
          sampleIndex: 1,
          metric: "current",
        },
      ],
    },
    {
      key: "power-line",
      metric: "power",
      seriesIndex: 1,
      points: [
        {
          seconds: 1.02,
          value: 10,
          seriesIndex: 1,
          sampleIndex: 0,
          metric: "power",
        },
      ],
    },
  ];
  const xScale = (value: number) => value * 100;
  const yScale = (metric: Metric) =>
    metric === "current"
      ? (value: number) => 200 - value * 20
      : (value: number) => 190 - value * 4;

  it("snaps the free pointer to the nearest plotted sample across curves", () => {
    const first = nearestPlottedPoint(curves, 104, 177, xScale, yScale);
    expect(first?.curve.key).toBe("current-line");
    expect(first?.point.sampleIndex).toBe(0);
    expect(first?.x).toBe(100);
    expect(first?.y).toBe(180);

    const second = nearestPlottedPoint(curves, 195, 161, xScale, yScale);
    expect(second?.point.sampleIndex).toBe(1);
  });

  it("ignores curves without an available y scale", () => {
    const nearest = nearestPlottedPoint(curves, 104, 177, xScale, (metric) =>
      metric === "power" ? yScale(metric) : undefined,
    );
    expect(nearest?.curve.key).toBe("power-line");
  });

  it("ignores plotted points outside the visible plot area", () => {
    const nearest = nearestPlottedPoint(curves, 195, 161, xScale, yScale, {
      x: 99,
      y: 0,
      width: 2,
      height: 220,
    });
    expect(nearest?.curve.key).toBe("current-line");
    expect(nearest?.point.sampleIndex).toBe(0);
  });
});

describe("comparison delta readout", () => {
  it("uses the same sign, rounding and neutral threshold as run comparison", () => {
    expect(deltaReadout(110, 100)).toMatchObject({
      className: "delta-up",
      label: "+10.0%",
    });
    expect(deltaReadout(90, 100)).toMatchObject({
      className: "delta-down",
      label: "-10.0%",
    });
    expect(deltaReadout(100.04, 100)).toMatchObject({
      className: "",
      label: "0.0%",
    });
    expect(deltaReadout(undefined, 100)).toMatchObject({
      className: "",
      label: "—",
    });
  });
});
