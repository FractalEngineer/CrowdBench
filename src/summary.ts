import { sourceTimeMs, type Log, type Sample, type SourceClock } from "./types";

export type RunSummary = {
  basis: "held" | "peak";
  thrustG?: number;
  current?: number;
  power?: number;
  efficiency?: number;
};

const SAMPLE_HALF_WINDOW_MS = 100;
const THROTTLE_EPSILON = 1e-6;

function average(values: (number | undefined)[]) {
  const finite = values.filter(
    (value): value is number => value !== undefined && Number.isFinite(value),
  );
  return finite.length
    ? finite.reduce((sum, value) => sum + value, 0) / finite.length
    : undefined;
}

function valueAtTime(
  samples: Sample[],
  key: "current" | "power",
  clock: SourceClock,
  timeMs: number,
) {
  const points = samples
    .flatMap((sample) => {
      const value = sample[key];
      return value !== undefined && Number.isFinite(value)
        ? [{ time: sourceTimeMs(sample, clock), value }]
        : [];
    })
    .sort((a, b) => a.time - b.time);
  if (!points.length) return undefined;
  if (timeMs <= points[0].time) return points[0].value;
  if (timeMs >= points.at(-1)!.time) return points.at(-1)!.value;
  for (let i = 1; i < points.length; i++) {
    const before = points[i - 1];
    const after = points[i];
    if (timeMs > after.time) continue;
    if (after.time <= before.time) return after.value;
    const ratio = Math.max(
      0,
      Math.min(1, (timeMs - before.time) / (after.time - before.time)),
    );
    return before.value + (after.value - before.value) * ratio;
  }
  return points.at(-1)!.value;
}

function lastFullThrottleWindow(log: Pick<Log, "profile">) {
  const points = log.profile?.points;
  if (!points?.length) return undefined;
  let maxThrottle = 0;
  for (const point of points)
    if (Number.isFinite(point.throttle) && point.throttle > maxThrottle)
      maxThrottle = point.throttle;
  if (maxThrottle <= 0) return undefined;

  let center: number | undefined;
  for (let i = 1; i < points.length; i++) {
    const start = points[i - 1];
    const end = points[i];
    if (
      end.timeMs > start.timeMs &&
      Math.abs(start.throttle - maxThrottle) <= THROTTLE_EPSILON &&
      Math.abs(end.throttle - maxThrottle) <= THROTTLE_EPSILON
    )
      center = (start.timeMs + end.timeMs) / 2;
  }
  return center === undefined ? undefined : { center, maxThrottle };
}

export function summarizeRun(
  log: Pick<Log, "samples" | "profile">,
): RunSummary {
  let peak: Sample | undefined;
  for (const sample of log.samples)
    if (
      sample.thrustG !== undefined &&
      Number.isFinite(sample.thrustG) &&
      (peak === undefined || sample.thrustG > peak.thrustG!)
    )
      peak = sample;
  if (!peak) return { basis: "peak" };

  const peakTime = sourceTimeMs(peak, "hx");
  const peakCurrent = valueAtTime(log.samples, "current", "battery", peakTime);
  const peakPower = valueAtTime(log.samples, "power", "battery", peakTime);
  const peakSummary: RunSummary = {
    basis: "peak",
    thrustG: peak.thrustG,
    current: peakCurrent,
    power: peakPower,
    efficiency:
      peak.thrustG !== undefined && peakPower !== undefined && peakPower > 0
        ? peak.thrustG / peakPower
        : undefined,
  };

  const hold = lastFullThrottleWindow(log);
  if (hold !== undefined) {
    const window = (clock: SourceClock) =>
      log.samples.filter(
        (sample) =>
          Math.abs(sourceTimeMs(sample, clock) - hold.center) <=
            SAMPLE_HALF_WINDOW_MS &&
          Math.abs(sample.throttle - hold.maxThrottle) <= THROTTLE_EPSILON,
      );
    const thrust = window("hx");
    const electrical = window("battery");
    const held = {
      thrustG: average(thrust.map((sample) => sample.thrustG)),
      current: average(electrical.map((sample) => sample.current)),
      power: average(electrical.map((sample) => sample.power)),
    };
    if (held.thrustG !== undefined)
      return {
        basis: "held",
        ...held,
        efficiency:
          held.power !== undefined && held.power > 0
            ? held.thrustG / held.power
            : undefined,
      };
  }
  return peakSummary;
}
