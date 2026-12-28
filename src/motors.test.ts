import { describe, expect, it } from "vitest";
import {
  motorChannelSource,
  remapSampleMotorChannels,
  sameMotorSelection,
} from "./motors";
import type { Sample } from "./types";

describe("motor telemetry channels", () => {
  it("treats every single-motor selection as the same channel", () => {
    expect(sameMotorSelection([0], [3])).toBe(true);
    expect(sameMotorSelection([0, 2], [2, 0])).toBe(true);
    expect(sameMotorSelection([0, 2], [0])).toBe(false);
  });

  it("reads each run's only recorded motor without regard to its physical index", () => {
    expect(motorChannelSource([3], 0)).toBe(3);
    expect(motorChannelSource([3], 1)).toBe(3);
    expect(motorChannelSource([2, 0], 0)).toBe(0);
    expect(motorChannelSource([2, 0], 1)).toBe(2);

    const sample: Sample = {
      t: 0,
      throttle: 50,
      rpm: [100, 200, 300, 400],
      escTemperature: [31, 32, 33, 34],
    };
    expect(remapSampleMotorChannels(sample, [3])).toMatchObject({
      rpm: [400],
      escTemperature: [34],
    });
    expect(remapSampleMotorChannels(sample, [2, 0])).toMatchObject({
      rpm: [100, 300],
      escTemperature: [31, 33],
    });
  });
});
