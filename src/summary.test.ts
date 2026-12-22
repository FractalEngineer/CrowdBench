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
});
