import { describe, expect, it } from "vitest";
import { summarizeRun } from "./summary";
import type { ProfilePoint, Sample } from "./types";

const profile = (points: ProfilePoint[]) => ({ points });
const sample = (
  t: number,
  throttle: number,
  thrustG: number,
  current: number,
  power: number,
): Sample => ({ t, throttle, thrustG, current, power });

describe("run summary", () => {
  it("averages +/-100 ms around the midpoint of the last full-throttle hold", () => {
    const summary = summarizeRun({
      profile: profile([
        { timeMs: 0, throttle: 0 },
        { timeMs: 12000, throttle: 100 },
        { timeMs: 14000, throttle: 100 },
        { timeMs: 22000, throttle: 100 },
        { timeMs: 24000, throttle: 100 },
        { timeMs: 26000, throttle: 0 },
      ]),
      samples: [
        sample(12180, 100, 180, 4, 30),
        sample(12990, 100, 170, 8.6, 70),
        sample(22880, 100, 200, 9, 75),
        sample(22920, 100, 160, 6.5, 54),
        sample(23000, 100, 160.4, 6.52, 54.2),
        sample(23060, 100, 159.6, 6.48, 53.8),
        sample(23120, 100, 200, 9, 75),
      ],
    });
    expect(summary.basis).toBe("held");
    expect(summary.thrustG).toBeCloseTo(160, 1);
    expect(summary.current).toBeCloseTo(6.5, 2);
    expect(summary.power).toBeCloseTo(54, 1);
    expect(summary.efficiency).toBeCloseTo(160 / 54, 3);
  });

  it("uses each stream's acquisition time for the held summary", () => {
    const summary = summarizeRun({
      profile: profile([
        { timeMs: 0, throttle: 0 },
        { timeMs: 22000, throttle: 100 },
        { timeMs: 24000, throttle: 100 },
        { timeMs: 26000, throttle: 0 },
      ]),
      samples: [
        {
          t: 22900,
          throttle: 100,
          hxTimeMs: 22890,
          batteryTimeMs: 22950,
          thrustG: 500,
          current: 8.2,
          power: 65,
        },
        {
          t: 23000,
          throttle: 100,
          hxTimeMs: 23000,
          batteryTimeMs: 22920,
          thrustG: 160.4,
          current: 6.52,
          power: 54.2,
        },
        {
          t: 23050,
          throttle: 100,
          hxTimeMs: 23050,
          batteryTimeMs: 23200,
          thrustG: 159.6,
          current: 9,
          power: 75,
        },
        {
          t: 23120,
          throttle: 100,
          hxTimeMs: 23150,
          batteryTimeMs: 23060,
          thrustG: 220,
          current: 6.48,
          power: 53.8,
        },
      ],
    });
    expect(summary.basis).toBe("held");
    expect(summary.thrustG).toBeCloseTo(160, 1);
    expect(summary.current).toBeCloseTo((8.2 + 6.52 + 6.48) / 3, 2);
    expect(summary.power).toBeCloseTo((65 + 54.2 + 53.8) / 3, 1);
    expect(summary.efficiency).toBeCloseTo(160 / ((65 + 54.2 + 53.8) / 3), 3);
  });

  it("falls back to the peak sample without a usable recording profile", () => {
    const summary = summarizeRun({
      samples: [
        sample(0, 0, 0, 0.3, 2.5),
        sample(100, 50, 75, 2.2, 18),
        sample(200, 100, 164, 6.3, 52),
      ],
    });
    expect(summary).toEqual({
      basis: "peak",
      thrustG: 164,
      current: 6.3,
      power: 52,
      efficiency: 164 / 52,
    });
  });

  it("aligns peak efficiency electrical data to the load-cell timestamp", () => {
    const summary = summarizeRun({
      samples: [
        {
          t: 50,
          throttle: 50,
          hxTimeMs: 0,
          thrustG: 80,
          current: 2,
          power: 10,
        },
        {
          t: 100,
          throttle: 100,
          hxTimeMs: 50,
          thrustG: 164,
          current: 6.3,
          power: 52,
        },
        {
          t: 150,
          throttle: 100,
          hxTimeMs: 100,
          thrustG: 120,
          current: 4,
          power: 40,
        },
      ],
    });
    expect(summary).toEqual({
      basis: "peak",
      thrustG: 164,
      current: 2,
      power: 10,
      efficiency: 16.4,
    });
  });
});
