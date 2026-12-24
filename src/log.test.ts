import { test, expect } from "vitest";
import { parse } from "./types";
test("BetaBench quoted CSV and calculated power", () => {
  const r = parse(
    'time_ms,throttle_pct,voltage_V,current_A,rpm,thrust_g\r\n"0","0",,,,\r\n"50","60","12","8","123;345","207"',
    "test.csv",
  );
  expect(r.samples[1]).toMatchObject({
    power: 96,
    rpm: [123, 345],
    thrustG: 207,
  });
  expect(r.samples[0].voltage).toBeUndefined();
  expect(r.samples[0].rpm).toBeUndefined();
});
test("legacy recordings fall back to the 50 ms load-cell timestamp offset", () => {
  const r = parse(
    JSON.stringify({
      samples: [
        { t: 0, throttle: 0, thrustG: 0 },
        { t: 100, throttle: 50, thrustG: 75 },
        { t: 200, throttle: 100, thrustG: 164 },
      ],
    }),
    "legacy.json",
  );
  expect(r.samples.map((s) => s.hxTimeMs)).toEqual([0, 50, 150]);
});
test("legacy recordings align the load-cell rise to the current rise", () => {
  const clamp = (value: number) => Math.max(0, Math.min(1, value));
  const currentAt = (timeMs: number) => {
    if (timeMs < 1000) return 0.5;
    if (timeMs < 2600) return 0.5 + 2 * clamp((timeMs - 1000) / 400);
    if (timeMs < 3400) return 0.5 + 2 * (1 - clamp((timeMs - 2600) / 200));
    if (timeMs < 5000) return 0.5 + 3.5 * clamp((timeMs - 3400) / 400);
    return 0.5 + 3.5 * (1 - clamp((timeMs - 5000) / 200));
  };
  const samples = Array.from({ length: 113 }, (_, index) => {
    const t = index * 50;
    const current = currentAt(t);
    const throttle =
      t >= 1000 && t < 2600 ? 50 : t >= 3400 && t < 5000 ? 75 : 5;
    return {
      t,
      throttle,
      voltage: 10,
      current,
      power: current * 10,
      thrustG: 0.2 + 4.8 * (currentAt(t - 150) - 0.5),
    };
  });
  const r = parse(JSON.stringify({ samples }), "legacy.json");
  const offsets = r.samples
    .filter((sample) => sample.t >= 1000)
    .map((sample) => sample.t - sample.hxTimeMs!);
  expect(new Set(offsets).size).toBe(1);
  expect(offsets[0]).toBeCloseTo(150, 6);
});
test("BetaBench CSV keeps source times and ESC telemetry quality", () => {
  const r = parse(
    "time_ms,throttle_pct,rpm,battery_time_ms,motor_telemetry_time_ms,hx_time_ms,esc_telemetry_invalid_pct,esc_telemetry_rejected\n" +
      "0,0,0;;;0,20,30,40,0;500;0;0,4;0;0;0\n" +
      "50,60,0;1200;;,70,80,90,0;0;0;0,1;0;0;0",
    "run.csv",
  );
  expect(r.samples[0]).toMatchObject({
    batteryTimeMs: 20,
    motorTelemetryTimeMs: 30,
    hxTimeMs: 40,
    escTelemetryInvalidPct: [0, 500, 0, 0],
    escTelemetryRejected: [4, 0, 0, 0],
  });
  expect(r.samples[1].rpm).toEqual([0, 1200, undefined, undefined]);
});
test("JSON motor selection and names", () => {
  const r = parse(
    JSON.stringify({
      notes: "run",
      selected: [1],
      samples: [
        { t: 0, throttle: 0 },
        { t: 10, throttle: 10, rpm: [0, 500] },
      ],
    }),
    "run.json",
  );
  expect(r.motors).toEqual([1]);
  expect(r.name).toBe("run");
});
test("imports synchronous BetaBench runs and their recording profile", () => {
  const profile = {
    version: 2,
    points: [
      { timeMs: 0, throttle: 0 },
      { timeMs: 22000, throttle: 100 },
      { timeMs: 24000, throttle: 100 },
      { timeMs: 26000, throttle: 0 },
    ],
  };
  const r = parse(
    JSON.stringify({
      id: "run-1",
      timing: "profile-synchronous-v1",
      profile,
      selected: [1],
      samples: [
        {
          t: 0,
          throttle: 100,
          commandTimeMs: 0,
          latencyMs: 50,
          batteryTimeMs: 10,
          motorTelemetryTimeMs: 20,
          hxTimeMs: 30,
          rpm: [0, undefined, 0, 0],
          escTelemetryInvalidPct: [0, 500, 0, 0],
          escTelemetryRejected: [0, 4, 0, 0],
        },
        {
          t: 50,
          throttle: 100,
          commandTimeMs: 50,
          latencyMs: 60,
        },
      ],
    }),
    "run.json",
  );
  expect(r.timing).toBe("profile-synchronous-v1");
  expect(r.profile?.points).toEqual(profile.points);
  expect(r.motors).toEqual([1]);
  expect(r.samples[0]).toMatchObject({
    batteryTimeMs: 10,
    motorTelemetryTimeMs: 20,
    hxTimeMs: 30,
    rpm: [0, undefined, 0, 0],
    escTelemetryInvalidPct: [0, 500, 0, 0],
    escTelemetryRejected: [0, 4, 0, 0],
  });
});
test("rejects malformed or unordered logs", () => {
  for (const input of [
    "time_ms,throttle_pct\n5,0\n1,2",
    "time_ms,throttle_pct\n0,0\n1,101",
    JSON.stringify({
      timing: "profile-future-v9",
      samples: [
        { t: 0, throttle: 0 },
        { t: 1, throttle: 0 },
      ],
    }),
    "{}",
    "foo",
  ])
    expect(() => parse(input, "bad")).toThrow();
});
