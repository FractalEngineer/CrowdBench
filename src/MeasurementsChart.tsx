import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type RefObject,
} from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  useActiveTooltipLabel,
  usePlotArea,
  useXAxisScale,
  useYAxisScale,
  ZIndexLayer,
} from "recharts";
import type { MouseHandlerDataParam } from "recharts";
import { RotateCcw, ZoomIn } from "lucide-react";
import { sourceTimeMs, type Sample } from "./types";
import { loadUnits, type LoadUnit } from "./calibration";
import { remapSampleMotorChannels } from "./motors";
export const metrics = {
  throttle: { label: "Throttle", unit: "%", color: "#ffbb00" },
  voltage: { label: "Voltage", unit: "V", color: "#ff5757" },
  current: { label: "Current", unit: "A", color: "#3b82f6" },
  power: { label: "Power", unit: "W", color: "#a855f7" },
  thrustG: { label: "Thrust", unit: "g", color: "#35c581" },
  efficiency: { label: "Efficiency", unit: "g/W", color: "#14b8a6" },
  rpm: { label: "RPM", unit: "rpm", color: "#84cc16" },
  escTemp: { label: "ESC temp", unit: "°C", color: "#f97316" },
} as const;
export type Metric = keyof typeof metrics;
export const metricOrder = Object.keys(metrics) as Metric[];
export const isMotorMetric = (key: Metric) =>
  key === "escTemp" || key === "rpm";
export const DEFAULT_CURVE_RADIUS = 1;
export const MAX_CURVE_RADIUS = 10;
export type TimeRange = [number, number];
export type PinnedPoint = { seconds: number; yRatio?: number };
export const SWEEP_TIME_RANGE: TimeRange = [15, 25];
const MIN_ZOOM_SPAN_SECONDS = 0.2;
const ZOOM_WHEEL_SENSITIVITY = 0.0015;
export function chartPattern(index: number) {
  const kind = ((index % 3) + 3) % 3;
  if (kind === 1) return { label: "dashed", dash: "7 4" } as const;
  if (kind === 2) return { label: "dotted", dash: "2 3" } as const;
  return { label: "solid", dash: undefined } as const;
}
export function ChartSweepButton({
  active,
  onChange,
}: {
  active: boolean;
  onChange: (active: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="chart-sweep-view"
      aria-pressed={active}
      onClick={() => onChange(!active)}
      title="Clip the chart to the 15–25 s sweep for higher horizontal resolution"
    >
      <ZoomIn size={13} aria-hidden="true" />
      Sweep only
    </button>
  );
}
export function MetricSelector({
  selected,
  onChange,
  unit,
  ariaPrefix = "Show",
  showMotorTelemetry = false,
  smooth = DEFAULT_CURVE_RADIUS,
  onSmoothChange,
  zoomed = false,
  onResetZoom,
  children,
}: {
  selected: Metric[];
  onChange: (m: Metric[]) => void;
  unit: LoadUnit;
  ariaPrefix?: string;
  showMotorTelemetry?: boolean;
  smooth?: number;
  onSmoothChange?: (value: number) => void;
  zoomed?: boolean;
  onResetZoom?: () => void;
  children?: ReactNode;
}) {
  return (
    <div className="metric-selector">
      {metricOrder
        .filter((key) => showMotorTelemetry || !isMotorMetric(key))
        .map((key) => (
          <label key={key} style={{ color: metrics[key].color }}>
            <input
              type="checkbox"
              aria-label={`${ariaPrefix} ${metrics[key].label}`}
              checked={selected.includes(key)}
              onChange={(e) =>
                onChange(
                  metricOrder.filter((k) =>
                    e.target.checked
                      ? selected.includes(k) || k === key
                      : selected.includes(k) && k !== key,
                  ),
                )
              }
            />
            {metrics[key].label} ({key === "thrustG" ? unit : metrics[key].unit}
            )
          </label>
        ))}
      {onSmoothChange && (
        <label
          className="chart-smoothing"
          title="0: straight lines. ±1: curves through raw data. ±2–10: centered smoothing on each side. Readouts follow the displayed curve."
        >
          Smoothing
          <input
            type="range"
            min={0}
            max={MAX_CURVE_RADIUS}
            step={1}
            aria-label="Smoothing"
            aria-valuetext={
              smooth
                ? `${smooth} ${smooth === 1 ? "sample" : "samples"} each side`
                : "Off"
            }
            value={smooth}
            onChange={(e) => onSmoothChange(e.target.valueAsNumber)}
          />
          <span>
            {smooth
              ? `±${smooth} ${smooth === 1 ? "sample" : "samples"}`
              : "Off"}
          </span>
        </label>
      )}
      {children}
      {zoomed && onResetZoom && (
        <button
          type="button"
          className="chart-reset-view"
          onClick={onResetZoom}
          title="Reset horizontal zoom"
        >
          <RotateCcw size={13} aria-hidden="true" />
          Reset view
        </button>
      )}
    </div>
  );
}
export type ChartSeries = {
  id: string;
  name: string;
  notes?: string;
  samples: Sample[];
  motors?: number[];
  _efficiency?: (number | undefined)[];
  _curves?: PlottedCurve[];
};
export function canonicalizeMotorSeries(series: ChartSeries): ChartSeries {
  if (!series.motors?.length) return series;
  const selected = [...series.motors].sort((a, b) => a - b);
  return {
    ...series,
    motors: selected.map((_, channel) => channel),
    samples: series.samples.map((sample) =>
      remapSampleMotorChannels(sample, selected),
    ),
  };
}
function inSweepWindow(sample: Sample, range = SWEEP_TIME_RANGE) {
  const seconds = sample.t / 1000;
  return seconds >= range[0] && seconds <= range[1];
}
export function clipSweepSamples(samples: Sample[], range = SWEEP_TIME_RANGE) {
  return samples.filter((sample) => inSweepWindow(sample, range));
}
const seriesLabel = (series: ChartSeries) =>
  series.notes?.trim() || series.name;
export const metricUnit = (key: Metric, unit: LoadUnit) =>
  key === "thrustG" ? unit : metrics[key].unit;
const EFFICIENCY_GATE_START_W = 0.5;
const EFFICIENCY_GATE_FULL_W = 2;
function smoothstep(start: number, end: number, value: number) {
  const t = Math.max(0, Math.min(1, (value - start) / (end - start)));
  return t * t * (3 - 2 * t);
}
export function clampTimeRange(
  range: TimeRange,
  full: TimeRange,
): TimeRange | undefined {
  const fullSpan = full[1] - full[0];
  if (!(fullSpan > 0)) return undefined;
  const start = Math.max(full[0], Math.min(range[0], full[1]));
  const end = Math.max(start, Math.min(range[1], full[1]));
  if (!(end > start) || end - start >= fullSpan - 1e-9) return undefined;
  return [start, end];
}
export function zoomTimeRange(
  current: TimeRange,
  full: TimeRange,
  anchor: number,
  factor: number,
): TimeRange | undefined {
  const fullSpan = full[1] - full[0];
  if (!(fullSpan > 0) || !(factor > 0) || !Number.isFinite(factor))
    return undefined;
  const domain = clampTimeRange(current, full) ?? full;
  const span = domain[1] - domain[0];
  const minSpan = Math.min(
    fullSpan,
    Math.max(MIN_ZOOM_SPAN_SECONDS, fullSpan / 200),
  );
  const nextSpan = Math.max(minSpan, Math.min(fullSpan, span * factor));
  if (nextSpan >= fullSpan - 1e-9) return undefined;
  const ratio = Math.max(0, Math.min(1, anchor));
  const anchorTime = domain[0] + span * ratio;
  let start = anchorTime - nextSpan * ratio;
  let end = start + nextSpan;
  if (start < full[0]) {
    end += full[0] - start;
    start = full[0];
  }
  if (end > full[1]) {
    start -= end - full[1];
    end = full[1];
  }
  if (start < full[0]) start = full[0];
  return [start, end];
}
function chartTimeRange(
  series: ChartSeries[],
  active: Metric[],
): TimeRange | undefined {
  let minimum = Infinity;
  let maximum = -Infinity;
  for (const item of series)
    for (const sample of item.samples)
      for (const key of active) {
        const seconds = metricTimeMs(sample, key) / 1000;
        if (!Number.isFinite(seconds)) continue;
        minimum = Math.min(minimum, seconds);
        maximum = Math.max(maximum, seconds);
      }
  return minimum < maximum ? [minimum, maximum] : undefined;
}
function HorizontalZoom({
  containerRef,
  fullRange,
  range,
  onChange,
  onInteract,
}: {
  containerRef: { current: HTMLDivElement | null };
  fullRange: TimeRange | undefined;
  range: TimeRange | undefined;
  onChange?: (range: TimeRange | undefined) => void;
  onInteract: () => void;
}) {
  const plotArea = usePlotArea();
  const stateRef = useRef({
    fullRange,
    range,
    onChange,
    onInteract,
  });
  stateRef.current = { fullRange, range, onChange, onInteract };
  const plotX = plotArea?.x;
  const plotWidth = plotArea?.width;
  useEffect(() => {
    const container = containerRef.current;
    if (!container || plotX === undefined || !plotWidth) return;
    const wheel = (event: WheelEvent) => {
      const state = stateRef.current;
      if (!state.fullRange || !state.onChange) return;
      const delta =
        Math.abs(event.deltaY) >= Math.abs(event.deltaX)
          ? event.deltaY
          : event.deltaX;
      if (!delta) return;
      const current = state.range ?? state.fullRange;
      const currentSpan = current[1] - current[0];
      const fullSpan = state.fullRange[1] - state.fullRange[0];
      const rect = container.getBoundingClientRect();
      const anchor = (event.clientX - rect.left - plotX) / plotWidth;
      const next = zoomTimeRange(
        current,
        state.fullRange,
        anchor,
        Math.exp(delta * ZOOM_WHEEL_SENSITIVITY),
      );
      if (!next && currentSpan >= fullSpan - 1e-9) return;
      event.preventDefault();
      state.onInteract();
      state.range = next ?? state.fullRange;
      state.onChange(next);
    };
    container.addEventListener("wheel", wheel, { passive: false });
    return () => container.removeEventListener("wheel", wheel);
  }, [containerRef, plotX, plotWidth]);
  return null;
}
function upperBound(values: number[], target: number) {
  let low = 0;
  let high = values.length;
  while (low < high) {
    const middle = (low + high) >> 1;
    if (values[middle] <= target) low = middle + 1;
    else high = middle;
  }
  return low;
}
// Start a new average when leaving a hold or reversing direction.
function throttleEdges(samples: Sample[]) {
  const edges: number[] = [];
  let previousDirection = 0;
  for (let i = 1; i < samples.length; i++) {
    const direction = Math.sign(samples[i].throttle - samples[i - 1].throttle);
    if (direction && direction !== previousDirection)
      edges.push(metricTimeMs(samples[i], "throttle"));
    previousDirection = direction;
  }
  return edges;
}

// Smooth only chart coordinates. Balance each pair by elapsed time so a
// linear ramp survives uneven sampling. Shrink symmetrically at boundaries.
export function smoothTrace(points: PlottedPoint[], radius: number, start = 0) {
  if (radius <= 1) return;
  const raw = (index: number) => points[index].rawValue ?? points[index].value;
  const weights = Array.from({ length: radius + 1 }, (_, k) =>
    Math.exp(-2 * (k / radius) ** 2),
  );
  for (let i = Math.max(1, start); i < points.length - 1; i++) {
    const center = points[i];
    center.rawValue ??= center.value;
    let correction = 0,
      total = 1;
    for (let k = 1; k <= radius && k <= i && i + k < points.length; k++) {
      const first = points[i - k + 1],
        right = points[i + k];
      if (first.gap || first.hold || right.gap || right.hold) break;
      const leftDt = center.seconds - points[i - k].seconds;
      const rightDt = right.seconds - center.seconds;
      if (leftDt < 0 || rightDt < 0) break;
      const span = leftDt + rightDt;
      const fraction = span ? leftDt / span : 0.5;
      const pair = raw(i - k) * (1 - fraction) + raw(i + k) * fraction;
      correction += 2 * weights[k] * (pair - center.rawValue);
      total += 2 * weights[k];
    }
    center.value = center.rawValue + correction / total;
  }
}

// Monotone Hermite segments cannot overshoot the displayed endpoints.
export function curveControls(points: readonly PlottedPoint[], i: number) {
  const a = points[i - 1],
    b = points[i];
  const dt = b.seconds - a.seconds;
  const slope = (b.value - a.value) / dt;
  function tangent(index: number) {
    const left = points[index - 1],
      center = points[index],
      right = points[index + 1];
    if (
      !left ||
      !right ||
      center.hold ||
      center.gap ||
      right.hold ||
      right.gap ||
      left.seconds >= center.seconds ||
      right.seconds <= center.seconds
    )
      return slope;
    const before =
      (center.value - left.value) / (center.seconds - left.seconds);
    const after =
      (right.value - center.value) / (right.seconds - center.seconds);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  }
  return [
    a.value + (tangent(i - 1) * dt) / 3,
    b.value - (tangent(i) * dt) / 3,
  ] as const;
}

export function curveValue(points: readonly PlottedPoint[], seconds: number) {
  if (!points.length || seconds < points[0].seconds) return undefined;
  let low = 0,
    high = points.length;
  while (low < high) {
    const mid = (low + high) >>> 1;
    if (points[mid].seconds <= seconds) low = mid + 1;
    else high = mid;
  }
  const a = points[low - 1],
    b = points[low];
  if (seconds === a.seconds || !b) return a.value;
  if (b.gap) return undefined;
  if (b.hold) return a.value;
  const t = (seconds - a.seconds) / (b.seconds - a.seconds);
  if (!b.controls) return a.value + (b.value - a.value) * t;
  const u = 1 - t;
  return (
    u * u * u * a.value +
    3 * u * u * t * b.controls[0] +
    3 * u * t * t * b.controls[1] +
    t * t * t * b.value
  );
}
export function chartEfficiency(
  sample: { thrustG?: number; power?: number } | undefined,
) {
  if (!sample || sample.thrustG === undefined || sample.power === undefined)
    return undefined;
  if (!(sample.power > 0)) return 0;
  // Fade low-power samples in instead of stepping at a hard cutoff. The
  // current meter quantizes in 0.01 A steps, so a hard threshold makes the
  // efficiency trace jump from zero to several g/W in one sample.
  const gate = smoothstep(
    EFFICIENCY_GATE_START_W,
    EFFICIENCY_GATE_FULL_W,
    sample.power,
  );
  return (Math.max(0, sample.thrustG) / sample.power) * gate;
}
export function efficiencySeries(samples: Sample[]) {
  // Pair raw readings before applying any graphical interpolation.
  const batteryTimes = samples.map((sample) => metricTimeMs(sample, "power"));
  return samples.map((sample) => {
    if (sample.power === undefined) return undefined;
    const index = upperBound(batteryTimes, metricTimeMs(sample, "thrustG")) - 1;
    return chartEfficiency({
      thrustG: sample.thrustG,
      power: samples[index]?.power,
    });
  });
}
export function measurementValue(
  sample: Sample | undefined,
  key: Metric,
  motor: number | undefined,
  unit: LoadUnit,
) {
  if (!sample) return undefined;
  let value: number | undefined;
  if (key === "throttle") value = sample.throttle;
  else if (key === "voltage") value = sample.voltage;
  else if (key === "current") value = sample.current;
  else if (key === "power") value = sample.power;
  else if (key === "thrustG")
    value =
      sample.thrustG === undefined
        ? undefined
        : sample.thrustG * loadUnits[unit].factor;
  else if (key === "efficiency") value = chartEfficiency(sample);
  else if (key === "rpm") value = sample.rpm?.[motor ?? -1];
  else value = sample.escTemperature?.[motor ?? -1];
  return value !== undefined && Number.isFinite(value) ? value : undefined;
}
export function metricTimeMs(sample: Sample, key: Metric) {
  if (key === "thrustG" || key === "efficiency")
    return sourceTimeMs(sample, "hx");
  if (key === "voltage" || key === "current" || key === "power")
    return sourceTimeMs(sample, "battery");
  if (isMotorMetric(key)) return sourceTimeMs(sample, "motorTelemetry");
  return sample.t;
}
export function plotSeries(
  item: ChartSeries,
  seriesIndex: number,
  active: Metric[],
  unit: LoadUnit,
  smooth: number,
) {
  const edges = throttleEdges(item.samples);
  const efficiency = active.includes("efficiency")
    ? efficiencySeries(item.samples)
    : item._efficiency;
  const curves: PlottedCurve[] = [];
  for (const metric of active) {
    for (const motor of isMotorMetric(metric)
      ? (item.motors ?? [])
      : [undefined]) {
      const points: PlottedPoint[] = [];
      let gap = true,
        endMs = 0;
      for (let i = 0; i < item.samples.length; i++) {
        const sample = item.samples[i];
        const value =
          metric === "efficiency"
            ? efficiency?.[i]
            : measurementValue(sample, metric, motor, unit);
        if (value === undefined || !Number.isFinite(value)) {
          gap = true;
          continue;
        }
        const ms = metricTimeMs(sample, metric);
        const prev = points.at(-1);
        const seconds = ms / 1000;
        if (!gap && prev?.seconds === seconds && prev.rawValue === value)
          continue;
        const hold =
          metric === "throttle"
            ? !smooth
            : edges[upperBound(edges, endMs)] <= ms;
        points.push({
          seconds,
          value,
          metric,
          motor,
          seriesIndex,
          rawValue: value,
          sampleIndex: i,
          gap,
          hold,
        });
        endMs = ms;
        gap = false;
      }
      if (!points.length) continue;
      if (smooth) {
        smoothTrace(points, smooth);
        for (let i = 1; i < points.length; i++) {
          const point = points[i],
            prev = points[i - 1];
          if (
            !point.gap &&
            !point.hold &&
            point.seconds > prev.seconds &&
            point.value !== prev.value
          )
            point.controls = curveControls(points, i);
        }
      }
      curves.push({
        key: `${item.id}-${metric}-${motor ?? ""}`,
        metric,
        motor,
        seriesIndex,
        points,
        endMs,
      });
    }
  }
  return { ...item, _efficiency: efficiency, _curves: curves };
}
function valueAtTime(
  series: ChartSeries,
  timeMs: number,
  key: Metric,
  motor: number | undefined,
) {
  const curve = series._curves?.find(
    (candidate) => candidate.metric === key && candidate.motor === motor,
  );
  if (!curve || timeMs > (curve.endMs ?? Infinity)) return undefined;
  return curveValue(curve.points, timeMs / 1000);
}
function lineDataForCurve(
  item: ChartSeries,
  curve: PlottedCurve,
  stride: number,
  unit: LoadUnit,
  sweepOnly: boolean,
) {
  const displayed = new Map<number, PlottedPoint>();
  for (const point of curve.points) displayed.set(point.sampleIndex, point);
  const data: Array<{ seconds: number; value: number | null }> = [];
  let previous: PlottedPoint | undefined;
  const lastIndex = item.samples.length - 1;
  for (let i = 0; i < item.samples.length; i++) {
    if (i % stride && i !== lastIndex) continue;
    const sample = item.samples[i];
    if (sweepOnly && !inSweepWindow(sample)) continue;
    const point = displayed.get(i);
    if (!point) {
      const raw =
        curve.metric === "efficiency"
          ? item._efficiency?.[i]
          : measurementValue(sample, curve.metric, curve.motor, unit);
      if (raw === undefined) {
        data.push({
          seconds: metricTimeMs(sample, curve.metric) / 1000,
          value: null,
        });
        previous = undefined;
      }
      continue;
    }
    if (point.gap && data.length && data.at(-1)!.value !== null) {
      data.push({ seconds: point.seconds, value: null });
    }
    if (point.gap) previous = undefined;
    if (
      curve.metric !== "throttle" &&
      point.hold &&
      !point.gap &&
      previous &&
      point.seconds > previous.seconds &&
      point.value !== previous.value
    ) {
      const epsilon = Math.max(1e-9, (point.seconds - previous.seconds) * 1e-6);
      data.push({ seconds: point.seconds - epsilon, value: previous.value });
    }
    data.push({ seconds: point.seconds, value: point.value });
    previous = point;
  }
  return data;
}
export function formatMeasurement(value: number | undefined, key: Metric) {
  if (value === undefined) return "—";
  const digits =
    key === "throttle" ? 1 : key === "rpm" || key === "escTemp" ? 0 : 2;
  return value.toLocaleString(undefined, {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  });
}
export function percentDifference(
  value: number | undefined,
  baseline: number | undefined,
) {
  if (
    value === undefined ||
    baseline === undefined ||
    baseline === 0 ||
    !Number.isFinite(value / baseline)
  )
    return undefined;
  return ((value - baseline) / Math.abs(baseline)) * 100;
}
export function deltaReadout(
  value: number | undefined,
  baseline: number | undefined,
) {
  const delta = percentDifference(value, baseline);
  const neutral = delta !== undefined && Math.abs(delta) < 0.05;
  return {
    delta,
    className:
      delta === undefined || neutral
        ? ""
        : delta > 0
          ? "delta-up"
          : delta < 0
            ? "delta-down"
            : "",
    label:
      delta === undefined
        ? "—"
        : neutral
          ? "0.0%"
          : `${delta > 0 ? "+" : ""}${delta.toFixed(1)}%`,
  };
}
type PixelScale = (value: number) => number | undefined;
type PlotAreaBox = {
  x: number;
  y: number;
  width: number;
  height: number;
};
type PlotScaleProbeState = {
  plotArea?: PlotAreaBox;
  xScale?: PixelScale;
  yScales: Partial<Record<Metric, PixelScale>>;
};
export type PlottedPoint = {
  rawValue?: number;
  hold?: boolean;
  gap?: boolean;
  controls?: readonly [number, number];
  seconds: number;
  value: number;
  seriesIndex: number;
  sampleIndex: number;
  metric: Metric;
  motor?: number;
};
export type PlottedCurve = {
  endMs?: number;
  key: string;
  metric: Metric;
  seriesIndex: number;
  motor?: number;
  points: readonly PlottedPoint[];
};
export type NearestPlotPoint = {
  curve: PlottedCurve;
  point: PlottedPoint;
  x: number;
  y: number;
};
export function nearestPlottedPoint(
  curves: readonly PlottedCurve[],
  pointerX: number,
  pointerY: number,
  xScale: PixelScale,
  yScale: (metric: Metric) => PixelScale | undefined,
  plotArea?: PlotAreaBox,
): NearestPlotPoint | undefined {
  let nearest: NearestPlotPoint | undefined;
  let nearestDistance = Infinity;
  for (const curve of curves) {
    const scaleY = yScale(curve.metric);
    if (!scaleY) continue;
    for (const point of curve.points) {
      const x = xScale(point.seconds);
      const y = scaleY(point.value);
      if (
        typeof x !== "number" ||
        typeof y !== "number" ||
        !Number.isFinite(x) ||
        !Number.isFinite(y) ||
        (plotArea &&
          (x < plotArea.x ||
            x > plotArea.x + plotArea.width ||
            y < plotArea.y ||
            y > plotArea.y + plotArea.height))
      )
        continue;
      const dx = x - pointerX;
      const dy = y - pointerY;
      const distance = dx * dx + dy * dy;
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearest = { curve, point, x, y };
      }
    }
  }
  return nearest;
}
function MetricScaleProbe({
  probeRef,
  metric,
}: {
  probeRef: RefObject<PlotScaleProbeState>;
  metric: Metric;
}) {
  const yScale = useYAxisScale(metric);
  useLayoutEffect(() => {
    if (yScale) probeRef.current.yScales[metric] = yScale;
    return () => {
      delete probeRef.current.yScales[metric];
    };
  }, [metric, probeRef, yScale]);
  return null;
}
function PlotScaleProbe({
  probeRef,
  active,
}: {
  probeRef: RefObject<PlotScaleProbeState>;
  active: Metric[];
}) {
  const plotArea = usePlotArea();
  const xScale = useXAxisScale();
  useLayoutEffect(() => {
    probeRef.current.plotArea = plotArea
      ? {
          x: plotArea.x,
          y: plotArea.y,
          width: plotArea.width,
          height: plotArea.height,
        }
      : undefined;
    probeRef.current.xScale = xScale;
  }, [plotArea, probeRef, xScale]);
  return active.map((metric) => (
    <MetricScaleProbe key={metric} metric={metric} probeRef={probeRef} />
  ));
}
type ChartCursorProps = {
  points?: Array<{ x: number; y: number }>;
  left?: number;
  width?: number;
  pointerYRef?: { current: number | undefined };
  series?: ChartSeries[];
  active?: Metric[];
};
function ActiveSampleDot({
  x,
  yAxisId,
  value,
  color,
}: {
  x: number;
  yAxisId: Metric;
  value: number | undefined;
  color: string;
}) {
  const yScale = useYAxisScale(yAxisId);
  if (value === undefined || !yScale) return null;
  const y = yScale(value);
  if (y === undefined) return null;
  return (
    <circle
      cx={x}
      cy={y}
      r={3}
      fill={color}
      stroke="#fff"
      strokeWidth={1.5}
      pointerEvents="none"
    />
  );
}
function ChartCursor({
  points,
  left,
  width,
  pointerYRef,
  series = [],
  active = [],
}: ChartCursorProps) {
  const pointerY = pointerYRef?.current;
  const activeLabel = useActiveTooltipLabel();
  const xScale = useXAxisScale();
  const activeSeconds = Number(activeLabel);
  const activeX =
    Number.isFinite(activeSeconds) && xScale
      ? xScale(activeSeconds)
      : undefined;
  if (!points?.length || left === undefined || width === undefined) return null;
  const start = points[0];
  const end = points[points.length - 1];
  const timeMs = activeSeconds * 1000;
  return (
    <g className="chart-crosshair" aria-hidden="true">
      <line
        x1={start.x}
        y1={start.y}
        x2={end.x}
        y2={end.y}
        stroke="var(--muted)"
        strokeWidth={1}
        strokeDasharray="3 3"
        pointerEvents="none"
      />
      {pointerY !== undefined && (
        <line
          x1={left}
          y1={pointerY}
          x2={left + width}
          y2={pointerY}
          stroke="var(--muted)"
          strokeWidth={1}
          strokeDasharray="3 3"
          pointerEvents="none"
        />
      )}
      {activeX !== undefined &&
        series.flatMap((s) =>
          active.flatMap((key) => {
            if (isMotorMetric(key)) {
              return (s.motors ?? []).flatMap((motor) => {
                const value = valueAtTime(s, timeMs, key, motor);
                return value === undefined
                  ? []
                  : [
                      <ActiveSampleDot
                        key={`${s.id}-${key}-${motor}`}
                        x={activeX}
                        yAxisId={key}
                        value={value}
                        color={metrics[key].color}
                      />,
                    ];
              });
            }
            const value = valueAtTime(s, timeMs, key, undefined);
            return value === undefined
              ? []
              : [
                  <ActiveSampleDot
                    key={`${s.id}-${key}`}
                    x={activeX}
                    yAxisId={key}
                    value={value}
                    color={metrics[key].color}
                  />,
                ];
          }),
        )}
    </g>
  );
}
function PinnedSampleDot({
  x,
  yAxisId,
  value,
  color,
}: {
  x: number;
  yAxisId: Metric;
  value: number | undefined;
  color: string;
}) {
  const yScale = useYAxisScale(yAxisId);
  if (value === undefined || !yScale) return null;
  const y = yScale(value);
  if (y === undefined) return null;
  return (
    <circle
      cx={x}
      cy={y}
      r={3}
      fill={color}
      stroke="#fff"
      strokeWidth={1.5}
      pointerEvents="none"
    />
  );
}
type PinnedPosition = { x: number; y: number };
function PinnedCursor({
  pinned,
  series,
  active,
  onPosition,
}: {
  pinned?: PinnedPoint;
  series: ChartSeries[];
  active: Metric[];
  onPosition: (position: PinnedPosition | undefined) => void;
}) {
  const plotArea = usePlotArea();
  const xScale = useXAxisScale();
  const x = pinned && xScale ? xScale(pinned.seconds) : undefined;
  const pointX = typeof x === "number" && Number.isFinite(x) ? x : undefined;
  const horizontalY =
    pinned?.yRatio !== undefined && plotArea
      ? plotArea.y + pinned.yRatio * plotArea.height
      : undefined;
  useEffect(() => {
    if (!pinned || !plotArea || pointX === undefined) {
      onPosition(undefined);
      return;
    }
    onPosition({
      x: pointX,
      y: horizontalY ?? plotArea.y + plotArea.height / 2,
    });
  }, [horizontalY, onPosition, pinned, plotArea, pointX]);
  if (!pinned || !plotArea || pointX === undefined) return null;
  const timeMs = pinned.seconds * 1000;
  return (
    <g className="chart-crosshair chart-pinned-crosshair" aria-hidden="true">
      <line
        x1={pointX}
        y1={plotArea.y}
        x2={pointX}
        y2={plotArea.y + plotArea.height}
        stroke="var(--muted)"
        strokeWidth={1}
        strokeDasharray="3 3"
        pointerEvents="none"
      />
      {horizontalY !== undefined && (
        <line
          x1={plotArea.x}
          y1={horizontalY}
          x2={plotArea.x + plotArea.width}
          y2={horizontalY}
          stroke="var(--muted)"
          strokeWidth={1}
          strokeDasharray="3 3"
          pointerEvents="none"
        />
      )}
      {series.flatMap((current) =>
        active.flatMap((key) => {
          if (isMotorMetric(key)) {
            return (current.motors ?? []).flatMap((motor) => {
              const value = valueAtTime(current, timeMs, key, motor);
              return value === undefined
                ? []
                : [
                    <PinnedSampleDot
                      key={`${current.id}-${key}-${motor}`}
                      x={pointX}
                      yAxisId={key}
                      value={value}
                      color={metrics[key].color}
                    />,
                  ];
            });
          }
          const value = valueAtTime(current, timeMs, key, undefined);
          return value === undefined
            ? []
            : [
                <PinnedSampleDot
                  key={`${current.id}-${key}`}
                  x={pointX}
                  yAxisId={key}
                  value={value}
                  color={metrics[key].color}
                />,
              ];
        }),
      )}
    </g>
  );
}
type TooltipProps = {
  active?: boolean;
  label?: string | number;
  payload?: ReadonlyArray<{ payload?: { seconds?: number } }>;
  series: ChartSeries[];
  activeMetrics: Metric[];
  unit: LoadUnit;
};
function ChartTooltip({
  active,
  label,
  payload,
  series,
  activeMetrics,
  unit,
}: TooltipProps) {
  const seconds = Number(label ?? payload?.[0]?.payload?.seconds);
  if (!active || !Number.isFinite(seconds)) return null;
  const timeMs = seconds * 1000;
  const motors = Array.from(
    new Set(series.flatMap((s) => s.motors ?? [])),
  ).sort((a, b) => a - b);
  const numberedMotors = motors.length > 1;
  const motorMetrics = activeMetrics.filter(isMotorMetric);
  const baseRows: Array<{ metric: Metric; motor?: number }> = [
    ...activeMetrics
      .filter((metric) => !isMotorMetric(metric))
      .map((metric) => ({ metric, motor: undefined })),
    ...motors.flatMap((motor) =>
      motorMetrics.map((metric) => ({ metric, motor })),
    ),
  ];
  const rows = baseRows
    .map((row) => ({
      ...row,
      values: series.map((s) => valueAtTime(s, timeMs, row.metric, row.motor)),
    }))
    .filter((row) => row.values.some((value) => value !== undefined));
  if (!rows.length) return null;
  return (
    <div className="chart-tooltip">
      <div className="tooltip-time">{seconds.toFixed(2)} s</div>
      <div className="tooltip-legend">
        {series.map((s, index) => {
          const pattern = chartPattern(index);
          return (
            <div className="tooltip-legend-row" key={s.id}>
              <svg
                className="tooltip-line-key"
                width="26"
                height="8"
                viewBox="0 0 26 8"
                aria-hidden="true"
              >
                <line
                  x1="0"
                  y1="4"
                  x2="26"
                  y2="4"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeDasharray={pattern.dash}
                />
              </svg>
              {series.length > 1 && (
                <span className="tooltip-order">#{index + 1}</span>
              )}
              <span className="tooltip-note">{seriesLabel(s)}</span>
            </div>
          );
        })}
      </div>
      <table className="tooltip-table">
        <thead>
          <tr>
            <th>Measurement</th>
            {series.map((s, index) => (
              <th key={s.id}>
                {series.length === 1
                  ? "Value"
                  : index === 0
                    ? "#1 base"
                    : `#${index + 1} Δ`}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map(({ metric, motor, values }) => {
            const motorLabel =
              motor === undefined ? "" : numberedMotors ? ` ${motor + 1}` : "";
            const baseline = values[0];
            return (
              <tr key={`${metric}-${motor ?? ""}`}>
                <th>
                  <span className="tooltip-metric-label">
                    <span
                      className="tooltip-metric-key"
                      style={{ backgroundColor: metrics[metric].color }}
                      aria-hidden="true"
                    />
                    <span>
                      {metrics[metric].label}
                      {motorLabel} ({metricUnit(metric, unit)})
                    </span>
                  </span>
                </th>
                {values.map((value, index) => {
                  const change = deltaReadout(value, baseline);
                  return (
                    <td key={series[index].id}>
                      <strong>{formatMeasurement(value, metric)}</strong>
                      {index > 0 && (
                        <small className={change.className}>
                          {change.label}
                        </small>
                      )}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
type FreePointerSample = {
  key: string;
  x: number;
  y: number;
  seriesIndex: number;
  metric: Metric;
  motor?: number;
  value: number;
  seconds: number;
  placeLeft: boolean;
  placeBelow: boolean;
};
function ChartPointerTip({
  pointer,
  seriesCount,
  numberedMotors,
  unit,
}: {
  pointer: FreePointerSample;
  seriesCount: number;
  numberedMotors: boolean;
  unit: LoadUnit;
}) {
  const color = metrics[pointer.metric].color;
  const motorLabel =
    pointer.motor === undefined
      ? ""
      : numberedMotors
        ? ` ${pointer.motor + 1}`
        : "";
  const transform = `translate(${
    pointer.placeLeft ? "calc(-100% - 10px)" : "10px"
  }, ${pointer.placeBelow ? "10px" : "calc(-100% - 10px)"})`;
  return (
    <>
      <span
        className="chart-pointer-marker"
        style={{ left: pointer.x, top: pointer.y, backgroundColor: color }}
        aria-hidden="true"
      />
      <div
        className="chart-pointer-tooltip"
        style={{ left: pointer.x, top: pointer.y, transform }}
        aria-hidden="true"
      >
        <span
          className="chart-pointer-key"
          style={{ backgroundColor: color }}
        />
        <strong>
          {formatMeasurement(pointer.value, pointer.metric)}
          <small>{metricUnit(pointer.metric, unit)}</small>
        </strong>
        <span className="chart-pointer-meta">
          {seriesCount > 1 ? `#${pointer.seriesIndex + 1} ` : ""}
          {metrics[pointer.metric].label}
          {motorLabel} · {pointer.seconds.toFixed(2)} s
        </span>
      </div>
    </>
  );
}
function PinnedTooltip({
  pinned,
  position,
  series,
  active,
  unit,
  chartRef,
}: {
  pinned?: PinnedPoint;
  position?: PinnedPosition;
  series: ChartSeries[];
  active: Metric[];
  unit: LoadUnit;
  chartRef: RefObject<HTMLDivElement | null>;
}) {
  const tooltipRef = useRef<HTMLDivElement>(null);
  const [style, setStyle] = useState<CSSProperties>({ left: 4, top: 4 });
  useLayoutEffect(() => {
    const tip = tooltipRef.current;
    const chart = chartRef.current;
    if (!pinned || !position || !tip || !chart) return;
    const width = chart.clientWidth;
    const height = chart.clientHeight;
    const tipWidth = tip.offsetWidth;
    const tipHeight = tip.offsetHeight;
    let left = position.x + 10;
    if (left + tipWidth > width - 4) left = position.x - tipWidth - 10;
    left = Math.max(4, Math.min(left, width - tipWidth - 4));
    let top = position.y + 10;
    if (top + tipHeight > height - 4) top = position.y - tipHeight - 10;
    top = Math.max(12, Math.min(top, height - tipHeight - 4));
    setStyle((current) =>
      current.left === left && current.top === top ? current : { left, top },
    );
  }, [active, chartRef, pinned, position, series, unit]);
  if (!pinned) return null;
  return (
    <div ref={tooltipRef} className="chart-pinned-tooltip" style={style}>
      <ChartTooltip
        active
        label={String(pinned.seconds)}
        series={series}
        activeMetrics={active}
        unit={unit}
      />
    </div>
  );
}
export function MeasurementsChart({
  series,
  selected,
  unit,
  smooth = DEFAULT_CURVE_RADIUS,
  zoom,
  onZoomChange,
  sweepOnly = false,
  initialPinnedPoint,
  onPinnedPointChange,
}: {
  series: ChartSeries[];
  selected: Metric[];
  unit: LoadUnit;
  smooth?: number;
  zoom?: TimeRange;
  onZoomChange?: (range: TimeRange | undefined) => void;
  sweepOnly?: boolean;
  initialPinnedPoint?: PinnedPoint;
  onPinnedPointChange?: (point: PinnedPoint | undefined) => void;
}) {
  const pointerYRef = useRef<number | undefined>(undefined);
  const chartRef = useRef<HTMLDivElement>(null);
  const scaleProbeRef = useRef<PlotScaleProbeState>({ yScales: {} });
  const [pinned, setPinned] = useState<PinnedPoint | undefined>(
    initialPinnedPoint,
  );
  const pinnedRef = useRef(initialPinnedPoint !== undefined);
  const [pinnedPosition, setPinnedPosition] = useState<PinnedPosition>();
  const [freePointer, setFreePointer] = useState<FreePointerSample>();
  const seriesKey = series.map((item) => item.id).join("\u0000");
  const resetKey = `${zoom?.[0] ?? ""}:${zoom?.[1] ?? ""}|${seriesKey}|${sweepOnly}`;
  const resetKeyRef = useRef(resetKey);
  const updatePinnedPosition = useCallback((next?: PinnedPosition) => {
    setPinnedPosition((current) => {
      if (!current && !next) return current;
      if (current && next && current.x === next.x && current.y === next.y)
        return current;
      return next;
    });
  }, []);
  const active = useMemo(
    () =>
      metricOrder.filter(
        (key) =>
          selected.includes(key) &&
          (!isMotorMetric(key) || series.some((s) => s.motors?.length)),
      ),
    [series, selected],
  );
  const preparedSeries = useMemo(
    () =>
      series.map((item, index) =>
        plotSeries(canonicalizeMotorSeries(item), index, active, unit, smooth),
      ),
    [series, active, unit, smooth],
  );
  // Smooth with the full recording first, then discard hidden coordinates so
  // Recharts does not lay out points that Sweep only will clip away.
  const renderedSeries = useMemo(
    () =>
      sweepOnly
        ? preparedSeries.map((item) => {
            const curves = item._curves?.map((curve) => {
              const points = curve.points.filter((point) =>
                inSweepWindow(item.samples[point.sampleIndex]),
              );
              const last = points.at(-1);
              return {
                ...curve,
                points,
                endMs: last
                  ? metricTimeMs(item.samples[last.sampleIndex], curve.metric)
                  : undefined,
              };
            });
            return {
              ...item,
              _curves: curves,
            };
          })
        : preparedSeries,
    [preparedSeries, sweepOnly],
  );
  const motorMetrics = active.filter(isMotorMetric);
  const motorNumbers = useMemo(
    () =>
      Array.from(new Set(renderedSeries.flatMap((s) => s.motors ?? []))).sort(
        (a, b) => a - b,
      ),
    [renderedSeries],
  );
  const numberedMotors = motorNumbers.length > 1;
  const plottedCurves = useMemo<PlottedCurve[]>(
    () => renderedSeries.flatMap((item) => item._curves ?? []),
    [renderedSeries],
  );
  const fullTimeRange = sweepOnly
    ? SWEEP_TIME_RANGE
    : chartTimeRange(renderedSeries, active);
  const effectiveZoom =
    zoom && fullTimeRange ? clampTimeRange(zoom, fullTimeRange) : undefined;
  const xDomain =
    effectiveZoom ?? (sweepOnly ? SWEEP_TIME_RANGE : ["dataMin", "dataMax"]);
  const visibleSpan = effectiveZoom
    ? effectiveZoom[1] - effectiveZoom[0]
    : undefined;
  const tickDigits =
    visibleSpan !== undefined
      ? visibleSpan < 1
        ? 3
        : visibleSpan < 10
          ? 2
          : 1
      : series.every((s) => s.samples.at(-1)!.t < 1000)
        ? 3
        : 1;
  const units = active.reduce<
    Array<{ kind: "metric"; key: Metric } | { kind: "motors" }>
  >((result, key) => {
    if (isMotorMetric(key)) {
      if (!result.some((unit) => unit.kind === "motors"))
        result.push({ kind: "motors" });
    } else result.push({ kind: "metric", key });
    return result;
  }, []);
  const trackPinnedPointer = (event: ReactPointerEvent<HTMLDivElement>) => {
    if (!pinnedRef.current) return;
    const chart = chartRef.current;
    const surface = chart?.querySelector<SVGSVGElement>("svg.recharts-surface");
    const probe = scaleProbeRef.current;
    const area = probe.plotArea;
    const xScale = probe.xScale;
    if (!chart || !surface || !area || !xScale) {
      setFreePointer(undefined);
      return;
    }
    const surfaceRect = surface.getBoundingClientRect();
    const pointerX = event.clientX - surfaceRect.left;
    const pointerY = event.clientY - surfaceRect.top;
    if (
      pointerX < area.x ||
      pointerX > area.x + area.width ||
      pointerY < area.y ||
      pointerY > area.y + area.height
    ) {
      setFreePointer(undefined);
      return;
    }
    const nearest = nearestPlottedPoint(
      plottedCurves,
      pointerX,
      pointerY,
      xScale,
      (metric) => probe.yScales[metric],
      area,
    );
    if (!nearest) {
      setFreePointer(undefined);
      return;
    }
    const chartRect = chart.getBoundingClientRect();
    const rightRoom = area.x + area.width - nearest.x;
    const leftRoom = nearest.x - area.x;
    const next: FreePointerSample = {
      key: `${nearest.curve.key}:${nearest.point.sampleIndex}`,
      x: surfaceRect.left - chartRect.left + nearest.x,
      y: surfaceRect.top - chartRect.top + nearest.y,
      seriesIndex: nearest.curve.seriesIndex,
      metric: nearest.curve.metric,
      motor: nearest.curve.motor,
      value: nearest.point.value,
      seconds: nearest.point.seconds,
      placeLeft: rightRoom < 146 && leftRoom > rightRoom,
      placeBelow: nearest.y - area.y < 60,
    };
    setFreePointer((current) =>
      current?.key === next.key &&
      current.x === next.x &&
      current.y === next.y &&
      current.placeLeft === next.placeLeft &&
      current.placeBelow === next.placeBelow
        ? current
        : next,
    );
  };
  const trackPointer = (state: MouseHandlerDataParam) => {
    if (pinnedRef.current) return;
    const y = state.isTooltipActive ? state.activeCoordinate?.y : undefined;
    pointerYRef.current =
      typeof y === "number" && Number.isFinite(y) ? y : undefined;
  };
  const pinSample = (
    state: MouseHandlerDataParam,
    event?: { stopPropagation: () => void },
  ) => {
    if (pinnedRef.current || !state.isTooltipActive) return;
    const y = state.activeCoordinate?.y;
    if (
      state.activeLabel == null ||
      !Number.isFinite(Number(state.activeLabel)) ||
      typeof y !== "number" ||
      !Number.isFinite(y)
    )
      return;
    event?.stopPropagation();
    pointerYRef.current = y;
    pinnedRef.current = true;
    setFreePointer(undefined);
    const area = scaleProbeRef.current.plotArea;
    const yRatio =
      area && area.height > 0
        ? Math.max(0, Math.min(1, (y - area.y) / area.height))
        : undefined;
    const next: PinnedPoint = {
      seconds: Number(state.activeLabel),
      ...(yRatio !== undefined ? { yRatio } : {}),
    };
    setPinned(next);
    onPinnedPointChange?.(next);
  };
  function clearChartHover() {
    chartRef.current?.querySelector(".recharts-wrapper")?.dispatchEvent(
      new MouseEvent("mouseout", {
        bubbles: true,
        relatedTarget: document.body,
      }),
    );
  }
  const releasePin = () => {
    if (!pinnedRef.current) return;
    clearChartHover();
    pinnedRef.current = false;
    pointerYRef.current = undefined;
    setFreePointer(undefined);
    setPinned(undefined);
    setPinnedPosition(undefined);
    onPinnedPointChange?.(undefined);
  };
  useEffect(() => {
    if (resetKeyRef.current === resetKey) return;
    resetKeyRef.current = resetKey;
    clearChartHover();
    pinnedRef.current = false;
    pointerYRef.current = undefined;
    setFreePointer(undefined);
    setPinned(undefined);
    setPinnedPosition(undefined);
    onPinnedPointChange?.(undefined);
  }, [onPinnedPointChange, resetKey]);
  useEffect(() => {
    setFreePointer(undefined);
  }, [active, renderedSeries, unit]);
  const hasSamples = renderedSeries.some((s) =>
    s._curves?.some((curve) => curve.points.length),
  );
  return (
    <div
      className="chart"
      ref={chartRef}
      data-pinned={pinned ? "true" : undefined}
      onClick={() => {
        if (pinnedRef.current) releasePin();
      }}
    >
      {hasSamples ? (
        <ResponsiveContainer width="100%" height="100%">
          <LineChart
            margin={{ top: 12, right: 8, bottom: 4, left: 8 }}
            onMouseMove={trackPointer}
            onMouseLeave={() => {
              if (!pinnedRef.current) pointerYRef.current = undefined;
            }}
            onClick={pinSample}
          >
            <HorizontalZoom
              containerRef={chartRef}
              fullRange={fullTimeRange}
              range={effectiveZoom}
              onChange={onZoomChange}
              onInteract={releasePin}
            />
            <PlotScaleProbe probeRef={scaleProbeRef} active={active} />
            <ZIndexLayer zIndex={1100}>
              <PinnedCursor
                pinned={pinned}
                series={renderedSeries}
                active={active}
                onPosition={updatePinnedPosition}
              />
            </ZIndexLayer>
            <CartesianGrid
              stroke="var(--border)"
              strokeDasharray="3 4"
              vertical={false}
            />
            <XAxis
              type="number"
              dataKey="seconds"
              domain={xDomain}
              allowDataOverflow={!!effectiveZoom || sweepOnly}
              stroke="var(--muted)"
              tickFormatter={(v) => `${Number(v).toFixed(tickDigits)}s`}
            />
            {active.map((key, i) => (
              <YAxis
                key={key}
                yAxisId={key}
                orientation={i % 2 ? "right" : "left"}
                stroke={metrics[key].color}
                width={active.length > 4 ? 32 : 46}
                tickCount={5}
                domain={key === "throttle" ? [0, 100] : ["auto", "auto"]}
                label={{
                  value: metricUnit(key, unit),
                  position: "insideTop",
                  fill: metrics[key].color,
                }}
                tickFormatter={(v) =>
                  Number(v).toLocaleString(undefined, {
                    maximumFractionDigits: 1,
                  })
                }
              />
            ))}
            <Tooltip
              content={
                <ChartTooltip
                  series={renderedSeries}
                  activeMetrics={active}
                  unit={unit}
                />
              }
              cursor={
                <ChartCursor
                  pointerYRef={pointerYRef}
                  series={renderedSeries}
                  active={active}
                />
              }
              wrapperStyle={{ zIndex: 5, pointerEvents: "none" }}
              isAnimationActive={false}
              active={pinned ? false : undefined}
            />
            {renderedSeries.flatMap((s, index) => {
              const stride = Math.max(1, Math.ceil(s.samples.length / 1000));
              const strokeDasharray = chartPattern(index).dash;
              const curveFor = (key: Metric, motor?: number) =>
                s._curves?.find(
                  (curve) => curve.metric === key && curve.motor === motor,
                );
              const curveType = (key: Metric) =>
                smooth > 0
                  ? ("monotone" as const)
                  : key === "throttle"
                    ? ("stepAfter" as const)
                    : ("linear" as const);
              return units.flatMap((axis) => {
                if (axis.kind === "metric") {
                  const key = axis.key;
                  const curve = curveFor(key);
                  if (!curve?.points.length) return [];
                  return [
                    <Line
                      key={`${s.id}-${key}`}
                      name={`${seriesLabel(s)} · ${metrics[key].label} (${metricUnit(key, unit)})`}
                      data={lineDataForCurve(s, curve, stride, unit, sweepOnly)}
                      dataKey="value"
                      yAxisId={key}
                      type={curveType(key)}
                      stroke={metrics[key].color}
                      strokeDasharray={strokeDasharray}
                      dot={false}
                      activeDot={false}
                      strokeWidth={1.8}
                      isAnimationActive={false}
                      connectNulls={false}
                    />,
                  ];
                }
                return (s.motors ?? []).flatMap((motor) =>
                  motorMetrics.map((key) => {
                    const curve = curveFor(key, motor);
                    if (!curve?.points.length) return [];
                    const label = `${metrics[key].label}${
                      s.motors!.length > 1 ? ` ${motor + 1}` : ""
                    }`;
                    return (
                      <Line
                        key={`${s.id}-${key}-${motor}`}
                        name={`${seriesLabel(s)} · ${label} (${metricUnit(key, unit)})`}
                        data={lineDataForCurve(
                          s,
                          curve,
                          stride,
                          unit,
                          sweepOnly,
                        )}
                        dataKey="value"
                        yAxisId={key}
                        type={curveType(key)}
                        stroke={metrics[key].color}
                        strokeDasharray={strokeDasharray}
                        dot={false}
                        activeDot={false}
                        strokeWidth={1.8}
                        isAnimationActive={false}
                        connectNulls={false}
                      />
                    );
                  }),
                );
              });
            })}
          </LineChart>
        </ResponsiveContainer>
      ) : (
        <div className="empty-chart">No samples.</div>
      )}
      {pinned && hasSamples && (
        <>
          {pinnedPosition && (
            <PinnedTooltip
              pinned={pinned}
              position={pinnedPosition}
              series={renderedSeries}
              active={active}
              unit={unit}
              chartRef={chartRef}
            />
          )}
          <div
            className="chart-pin-shield"
            aria-hidden="true"
            onPointerMove={trackPinnedPointer}
            onPointerLeave={() => setFreePointer(undefined)}
          />
          {freePointer && (
            <ChartPointerTip
              pointer={freePointer}
              seriesCount={renderedSeries.length}
              numberedMotors={numberedMotors}
              unit={unit}
            />
          )}
        </>
      )}
    </div>
  );
}
