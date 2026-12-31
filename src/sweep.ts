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
import { motorChannelSource, sameMotorSelection } from "./motors";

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
  const profile = JSON.stringify(runs[0].profile.points);
  const selection = runs[0].selected;
  const rows = runs
    .map((run) => {
      if (
        JSON.stringify(run.profile.points) !== profile ||
        !sameMotorSelection(run.selected, selection)
      )
        throw Error(
          "Use one profile and compatible motor channels throughout the chart.",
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
// Motor telemetry channels follow each run's selected-channel order, so a
// single-motor recording is comparable regardless of its physical motor index.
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
    const sourceMotor = motorChannelSource(run.selected, motor);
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
          : measurementValue(s, metric, sourceMotor, unit),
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

// Smooth each voltage layer across profile time. Zero stays raw, while 1
// through 10 apply a centered Gaussian average. Linear ramps survive
// irregular sampling, and missing cells split the row so gaps are never
// bridged.
export function smoothSurface(grid: SurfaceGrid, radius: number): SurfaceGrid {
  if (!(radius > 0)) return grid;
  const weights = Array.from({ length: radius + 1 }, (_, k) =>
    Math.exp(-2 * (k / radius) ** 2),
  );
  const z = grid.z.map((row) => {
    const result = row.slice();
    let start = 0;
    while (start < row.length) {
      while (start < row.length && row[start] === null) start++;
      if (start >= row.length) break;
      let end = start;
      while (end + 1 < row.length && row[end + 1] !== null) end++;
      for (let j = start + 1; j < end; j++) {
        const center = row[j]!;
        let correction = 0,
          total = 1;
        for (let k = 1; k <= radius && j - k >= start && j + k <= end; k++) {
          const left = row[j - k]!,
            right = row[j + k]!;
          const leftDt = grid.x[j] - grid.x[j - k];
          const rightDt = grid.x[j + k] - grid.x[j];
          if (leftDt < 0 || rightDt < 0) break;
          const span = leftDt + rightDt;
          const fraction = span ? leftDt / span : 0.5;
          const pair = left * (1 - fraction) + right * fraction;
          correction += 2 * weights[k] * (pair - center);
          total += 2 * weights[k];
        }
        result[j] = center + correction / total;
      }
      start = end + 1;
    }
    return result;
  });
  return { ...grid, z };
}

// Trim time columns before Plotly builds the surface mesh and wire overlays.
export function clipSurface(
  grid: SurfaceGrid,
  start: number,
  end: number,
): SurfaceGrid {
  const columns = grid.x.flatMap((value, index) =>
    value >= start && value <= end ? [index] : [],
  );
  return {
    x: columns.map((index) => grid.x[index]),
    y: grid.y,
    z: grid.z.map((row) => columns.map((index) => row[index])),
  };
}

// Build one shared voltage axis for every visible surface. Grid points land on
// exact multiples of the requested resolution so slight differences in
// measured starting voltages converge onto the same rows. The union endpoints
// remain in place so extrapolation only bridges the small edge differences.
export function sharedVoltageAxis(voltages: number[], resolution: number) {
  if (!Number.isFinite(resolution) || resolution <= 0)
    throw Error("Voltage resolution must be positive.");
  const measured = voltages.filter(Number.isFinite);
  if (!measured.length) return [];
  const low = Math.min(...measured);
  const high = Math.max(...measured);
  if (high - low < 1e-9) return [Number(low.toFixed(6))];

  const axis = [Number(low.toFixed(6))];
  const first = Math.ceil((low - 1e-9) / resolution);
  const last = Math.floor((high + 1e-9) / resolution);
  for (let i = first; i <= last; i++) {
    const value = Number((i * resolution).toFixed(6));
    if (value > axis.at(-1)! + 1e-9 && value < high - 1e-9) axis.push(value);
  }
  axis.push(Number(high.toFixed(6)));
  return axis;
}

function voltageRow(grid: SurfaceGrid, voltage: number) {
  const y = grid.y;
  let lo = 0;
  let hi = y.length;
  while (lo < hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (y[mid] < voltage) lo = mid + 1;
    else hi = mid;
  }
  if (lo < y.length && Math.abs(y[lo] - voltage) < 1e-9)
    return { from: lo, to: lo, fraction: 0 };
  if (lo === 0)
    return {
      from: 0,
      to: 1,
      fraction: (voltage - y[0]) / (y[1] - y[0]),
    };
  if (lo === y.length)
    return {
      from: y.length - 2,
      to: y.length - 1,
      fraction: (voltage - y[y.length - 2]) / (y.at(-1)! - y[y.length - 2]),
    };
  return {
    from: lo - 1,
    to: lo,
    fraction: (voltage - y[lo - 1]) / (y[lo] - y[lo - 1]),
  };
}

// Resample each time column to the shared voltage grid. Values between two
// measured layers are interpolated, while small differences outside a chart's
// own voltage range follow the nearest two rows linearly. Missing pairs stay
// missing so unavailable current data is never invented by extrapolation.
export function extrapolateSurface(
  grid: SurfaceGrid,
  voltages: number[],
): SurfaceGrid {
  if (grid.y.length < 2)
    throw Error("At least two voltage layers are needed to extrapolate.");
  const z = voltages.map((voltage) => {
    const { from, to, fraction } = voltageRow(grid, voltage);
    if (from === to) return grid.z[from].slice();
    return grid.z[from].map((a, column) => {
      const b = grid.z[to][column];
      return a === null || b === null ? null : a + (b - a) * fraction;
    });
  });
  return { x: grid.x, y: voltages, z };
}

// A resampled voltage grid can contain hundreds of rows. Plotly already
// interpolates linearly across voltage rows, so a smaller time sampling keeps
// the surface shape while limiting WebGL work during cursor interaction.
export function displaySurface(grid: SurfaceGrid, maxPoints = 60_000) {
  const stride = Math.max(
    1,
    Math.ceil((grid.x.length * grid.y.length) / maxPoints),
  );
  if (stride === 1) return grid;
  const columns: number[] = [];
  for (let j = 0; j < grid.x.length; j += stride) columns.push(j);
  if (columns.at(-1) !== grid.x.length - 1) columns.push(grid.x.length - 1);
  return {
    x: columns.map((j) => grid.x[j]),
    y: grid.y,
    z: grid.z.map((row) => columns.map((j) => row[j])),
  };
}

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

// Space cross wires and cap voltage wires so dense extrapolation stays legible.
// Null separators prevent Plotly from joining unrelated lines or sensor gaps.
export function wireGrid(grid: SurfaceGrid, maxRows = grid.y.length, lift = 0) {
  const x: (number | null)[] = [],
    y: (number | null)[] = [],
    z: (number | null)[] = [];
  function point(i: number, j: number) {
    x.push(grid.x[j]);
    y.push(grid.y[i]);
    const value = grid.z[i][j];
    z.push(value === null ? null : value + lift);
  }
  function end() {
    x.push(null);
    y.push(null);
    z.push(null);
  }
  function sampleIndexes(length: number, limit: number) {
    if (length <= 0) return [];
    if (length <= limit) return Array.from({ length }, (_, index) => index);
    if (limit <= 1) return [0];
    return Array.from({ length: limit }, (_, index) =>
      Math.round((index * (length - 1)) / (limit - 1)),
    );
  }
  const rowIndexes = sampleIndexes(grid.y.length, Math.max(1, maxRows));
  rowIndexes.forEach((i) => {
    grid.x.forEach((_, j) => point(i, j));
    end();
  });
  sampleIndexes(grid.x.length, 48).forEach((j) => {
    rowIndexes.forEach((i) => point(i, j));
    end();
  });
  return { x, y, z };
}
