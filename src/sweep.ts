import type { Log, Sample } from "./types";
export type Run = Log & {
  profile: NonNullable<Log["profile"]>;
  selected: number[];
};
import type { LoadUnit } from "./calibration";
import {
  efficiencySeries,
  measurementValue,
  type Metric,
} from "./MeasurementsChart";

export function startVoltage(run: Run) {
  return run.samples.find((s) => Number.isFinite(s.voltage) && s.voltage! > 0)
    ?.voltage;
}

export function lostBattery(s: Sample) {
  return s.current === undefined && s.voltage !== undefined;
}

export function prepareSweep(runs: Run[]) {
  if (runs.length < 2)
    throw Error("A chart needs at least two voltage layers.");
  const signature = (r: Run) =>
    JSON.stringify([r.profile.points, [...r.selected].sort()]);
  const expected = signature(runs[0]);
  const rows = runs
    .map((run) => {
      if (signature(run) !== expected)
        throw Error(
          "Use one profile and motor selection throughout the chart.",
        );
      const voltage = startVoltage(run);
      if (voltage === undefined)
        throw Error("Every layer needs a starting voltage.");
      return { run, voltage };
    })
    .sort((a, b) => a.voltage - b.voltage);
  if (new Set(rows.map((r) => r.voltage)).size !== runs.length)
    throw Error("Duplicate starting voltage.");
  return rows;
}
export type Sweep = ReturnType<typeof prepareSweep>;

// Use the profile clock, so the same throttle step lines up across runs.
// Interpolate between adjacent valid samples only. Preserve missing cells.
export function surface(
  rows: Sweep,
  metric: Metric,
  unit: LoadUnit,
  motor: number,
) {
  const times = [
    ...new Set(rows.flatMap(({ run }) => run.samples.map((s) => s.t))),
  ].sort((a, b) => a - b);
  const electrical = ["current", "power", "efficiency"].includes(metric);
  const z = rows.map(({ run }) => {
    const samples = run.samples;
    const efficiency =
      metric === "efficiency"
        ? efficiencySeries(
            samples.map((s) =>
              lostBattery(s) ? { ...s, power: undefined } : s,
            ),
          )
        : undefined;
    const values = samples.map((s, i) =>
      electrical && lostBattery(s)
        ? undefined
        : efficiency
          ? efficiency[i]
          : measurementValue(s, metric, motor, unit),
    );
    let i = 0;
    return times.map((t) => {
      while (i < samples.length && samples[i].t < t) i++;
      if (samples[i]?.t === t) return values[i] ?? null;
      const a = values[i - 1],
        b = values[i];
      if (a === undefined || b === undefined) return null;
      return (
        a +
        ((b - a) * (t - samples[i - 1].t)) / (samples[i].t - samples[i - 1].t)
      );
    });
  });
  return { x: times.map((t) => t / 1000), y: rows.map((r) => r.voltage), z };
}

export type SurfaceGrid = ReturnType<typeof surface>;

export function hasSurface(grid: SurfaceGrid) {
  return grid.z.some(
    (row, i) =>
      i > 0 &&
      row.some(
        (v, j) =>
          j > 0 &&
          v !== null &&
          row[j - 1] !== null &&
          grid.z[i - 1][j] !== null &&
          grid.z[i - 1][j - 1] !== null,
      ),
  );
}

export function surfacePeak(grid: SurfaceGrid) {
  let peak = 0;
  for (const row of grid.z)
    for (const v of row) if (v !== null) peak = Math.max(peak, Math.abs(v));
  return peak;
}
export function relativeSurface(grid: SurfaceGrid, peak = surfacePeak(grid)) {
  return {
    ...grid,
    z: grid.z.map((row) =>
      row.map((v) => (v === null ? null : peak ? (100 * v) / peak : 0)),
    ),
  };
}

// Keep every measured row, but space cross wires so the net stays legible.
// Null separators prevent Plotly from joining unrelated lines or sensor gaps.
export function wireGrid(grid: SurfaceGrid) {
  const x: (number | null)[] = [],
    y: (number | null)[] = [],
    z: (number | null)[] = [];
  function point(i: number, j: number) {
    x.push(grid.x[j]);
    y.push(grid.y[i]);
    z.push(grid.z[i][j]);
  }
  function end() {
    x.push(null);
    y.push(null);
    z.push(null);
  }
  grid.y.forEach((_, i) => {
    grid.x.forEach((_, j) => point(i, j));
    end();
  });
  const stride = Math.max(1, Math.ceil(grid.x.length / 48));
  grid.x.forEach((_, j) => {
    if (j % stride !== 0 && j !== grid.x.length - 1) return;
    grid.y.forEach((_, i) => point(i, j));
    end();
  });
  return { x, y, z };
}
