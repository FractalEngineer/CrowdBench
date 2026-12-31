import {
  MAX_CURVE_RADIUS,
  metricOrder,
  type Metric,
  type PinnedPoint,
  type TimeRange,
} from "./MeasurementsChart";
import type { SweepPoint } from "./SweepCursor";

export type SharedVector = { x: number; y: number; z: number };
export type PartialSharedVector = Partial<SharedVector>;
export type SharedCamera = {
  eye?: PartialSharedVector;
  up?: PartialSharedVector;
  center?: PartialSharedVector;
  projection?: { type: "perspective" | "orthographic" };
};
export type SharedChartView = {
  camera?: SharedCamera;
  aspectratio?: PartialSharedVector;
  motor?: number;
  voltageResolution?: number;
  point?: SweepPoint;
};
export type RunShareState = {
  view: "runs";
  ids: string[];
  metrics: Metric[];
  sweepOnly: boolean;
  smooth: number;
  zoom?: TimeRange;
  point?: PinnedPoint;
};
export type ChartShareState = {
  view: "charts";
  ids: string[];
  metrics: Metric[];
  sweepOnly: boolean;
  smooth: number;
  chart: SharedChartView;
};
export type ShareState = RunShareState | ChartShareState;

const legacyShareKeys = [
  "view",
  "ids",
  "metrics",
  "sweep",
  "smooth",
  "zoom",
  "pin",
  "motor",
  "extrap",
  "camera",
  "aspect",
  "point",
] as const;
const voltageResolutions = [0.2, 0.1, 0.01] as const;
const defaultCameraEye = { x: 1.35, y: -1.7, z: 1.1 };
const defaultCameraUp = { x: 0, y: 0, z: 1 };
const defaultCameraCenter = { x: 0, y: 0, z: 0 };
const defaultAspectRatio = { x: 1.33, y: 0.89, z: 0.72 };
const idPattern = /^[A-Za-z0-9_-]{1,80}$/;

function vector(value: unknown): SharedVector | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const raw = value as Record<string, unknown>;
  const x = Number(raw.x);
  const y = Number(raw.y);
  const z = Number(raw.z);
  if (![x, y, z].every(Number.isFinite)) return undefined;
  return { x, y, z };
}

function readCamera(value: unknown): SharedCamera | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value))
    return undefined;
  const raw = value as Record<string, unknown>;
  const result: SharedCamera = {};
  for (const key of ["eye", "up", "center"] as const) {
    const parsed = vector(raw[key]);
    if (parsed) result[key] = parsed;
  }
  const projection = raw.projection;
  if (projection && typeof projection === "object") {
    const type = (projection as Record<string, unknown>).type;
    if (type === "perspective" || type === "orthographic")
      result.projection = { type };
  }
  return Object.keys(result).length ? result : undefined;
}

function formatNumber(value: number, digits = 4) {
  return String(Number(value.toFixed(digits)));
}

function similar(left: SharedVector, right: SharedVector, epsilon = 0.0005) {
  return (
    Math.abs(left.x - right.x) <= epsilon &&
    Math.abs(left.y - right.y) <= epsilon &&
    Math.abs(left.z - right.z) <= epsilon
  );
}

function encodeId(id: string) {
  return id.startsWith("public-") ? id.slice(7) : "~" + id;
}

function decodeIds(raw: string, limit: number) {
  const ids: string[] = [];
  for (const token of raw.split(",")) {
    const value = token.trim();
    if (!value) continue;
    const id = value.startsWith("~") ? value.slice(1) : "public-" + value;
    if (idPattern.test(id) && !ids.includes(id)) ids.push(id);
    if (ids.length === limit) break;
  }
  return ids;
}

function encodeMetrics(metrics: Metric[]) {
  const selected = new Set(metrics);
  let mask = 0;
  metricOrder.forEach((metric, index) => {
    if (selected.has(metric)) mask |= 1 << index;
  });
  return mask.toString(16);
}

function decodeMetrics(raw: string) {
  if (!/^[0-9a-f]{1,2}$/i.test(raw)) return undefined;
  const mask = Number.parseInt(raw, 16);
  return metricOrder.filter((_, index) => mask & (1 << index));
}

function parseZoom(raw: string | undefined): TimeRange | undefined {
  if (!raw) return undefined;
  const parts = raw.split(",");
  if (parts.length !== 2) return undefined;
  const start = Number(parts[0]);
  const end = Number(parts[1]);
  if (![start, end].every(Number.isFinite) || end <= start) return undefined;
  return [start, end];
}

function parsePinned(raw: string | undefined): PinnedPoint | undefined {
  if (!raw) return undefined;
  const parts = raw.split(",");
  const seconds = Number(parts[0]);
  if (!Number.isFinite(seconds) || seconds < 0) return undefined;
  const point: PinnedPoint = { seconds };
  if (parts.length > 1) {
    const yRatio = Number(parts[1]);
    if (Number.isFinite(yRatio) && yRatio >= 0 && yRatio <= 1)
      point.yRatio = yRatio;
  }
  return point;
}

function parseSweepPoint(raw: string | undefined): SweepPoint | undefined {
  if (!raw) return undefined;
  const parts = raw.split(",");
  if (parts.length < 2 || parts.length > 3) return undefined;
  const seconds = Number(parts[0]);
  const voltage = Number(parts[1]);
  if (![seconds, voltage].every(Number.isFinite) || seconds < 0)
    return undefined;
  const point: SweepPoint = { seconds, voltage };
  if (parts.length === 3) {
    const layer = Number(parts[2]);
    if (Number.isInteger(layer) && layer >= 0) point.layer = layer;
  }
  return point;
}

function encodeCamera(value: SharedCamera | undefined) {
  const saved = readCamera(value);
  if (!saved) return undefined;
  const eye = vector(saved.eye);
  if (!eye) return undefined;
  const up = vector(saved.up) ?? defaultCameraUp;
  const center = vector(saved.center) ?? defaultCameraCenter;
  const simple =
    similar(up, defaultCameraUp) && similar(center, defaultCameraCenter);
  const eyeText = [eye.x, eye.y, eye.z]
    .map((value) => formatNumber(value, 5))
    .join(",");
  if (simple && eyeText === "1.35,-1.7,1.1") return undefined;
  if (simple) return eyeText;
  return [eye, up, center]
    .flatMap(({ x, y, z }) => [x, y, z])
    .map((value) => formatNumber(value, 5))
    .join(",");
}

function decodeCamera(raw: string | undefined): SharedCamera | undefined {
  if (!raw) return undefined;
  const parts = raw.split(",").map(Number);
  if (!parts.every(Number.isFinite)) return undefined;
  if (parts.length === 3)
    return {
      eye: { x: parts[0], y: parts[1], z: parts[2] },
      up: { ...defaultCameraUp },
      center: { ...defaultCameraCenter },
      projection: { type: "orthographic" },
    };
  if (parts.length === 9)
    return {
      eye: { x: parts[0], y: parts[1], z: parts[2] },
      up: { x: parts[3], y: parts[4], z: parts[5] },
      center: { x: parts[6], y: parts[7], z: parts[8] },
      projection: { type: "orthographic" },
    };
  return undefined;
}

function encodeAspect(value: PartialSharedVector | undefined) {
  const aspect = vector(value);
  if (!aspect) return undefined;
  const text = [aspect.x, aspect.y, aspect.z]
    .map((entry) => formatNumber(entry, 5))
    .join(",");
  return text === "1.33,0.89,0.72" ? undefined : text;
}

function decodeAspect(raw: string | undefined): SharedVector | undefined {
  if (!raw) return undefined;
  const parts = raw.split(",").map(Number);
  if (parts.length !== 3 || !parts.every((value) => value > 0))
    return undefined;
  return { x: parts[0], y: parts[1], z: parts[2] };
}

function parseFields(segments: string[]) {
  const fields = new Map<string, string>();
  for (const segment of segments) {
    const index = segment.indexOf("=");
    if (index <= 0) return undefined;
    fields.set(segment.slice(0, index), segment.slice(index + 1));
  }
  return fields;
}

export function parseShareState(hash: string): ShareState | undefined {
  const raw = hash.startsWith("#") ? hash.slice(1) : hash;
  const view = raw.startsWith("r=")
    ? "runs"
    : raw.startsWith("c=")
      ? "charts"
      : undefined;
  if (!view) return undefined;
  const chunks = raw.slice(2).split(";");
  const ids = decodeIds(chunks[0] ?? "", view === "runs" ? 3 : 2);
  const fields = parseFields(chunks.slice(1));
  if (!fields) return undefined;
  const metrics = decodeMetrics(fields.get("m") ?? "");
  if (!metrics) return undefined;
  const flags = Number(fields.get("f") ?? "0");
  if (!Number.isInteger(flags) || flags < 0 || flags > 1 + MAX_CURVE_RADIUS * 2)
    return undefined;
  const sweepOnly = Boolean(flags & 1);
  const smooth = flags >> 1;
  if (view === "runs") {
    const zoom = parseZoom(fields.get("z"));
    const point = parsePinned(fields.get("p"));
    return {
      view,
      ids,
      metrics,
      sweepOnly,
      smooth,
      ...(zoom ? { zoom } : {}),
      ...(point ? { point } : {}),
    };
  }
  const motorRaw = fields.get("mo");
  const motor =
    motorRaw !== undefined && /^\d+$/.test(motorRaw) ? Number(motorRaw) : 0;
  const resolutionRaw = fields.get("x");
  const resolution =
    resolutionRaw === undefined ? undefined : Number(resolutionRaw);
  const voltageResolution =
    resolution !== undefined &&
    voltageResolutions.includes(
      resolution as (typeof voltageResolutions)[number],
    )
      ? resolution
      : undefined;
  const chart: SharedChartView = {
    motor,
    ...(voltageResolution !== undefined ? { voltageResolution } : {}),
  };
  const savedCamera = decodeCamera(fields.get("c"));
  if (savedCamera) chart.camera = savedCamera;
  const aspectratio = decodeAspect(fields.get("a"));
  if (aspectratio) chart.aspectratio = aspectratio;
  const point = parseSweepPoint(fields.get("p"));
  if (point) chart.point = point;
  return {
    view,
    ids,
    metrics,
    sweepOnly,
    smooth,
    chart,
  };
}

export function shareUrl(state: ShareState, baseHref: string) {
  const url = new URL(baseHref);
  for (const key of legacyShareKeys) url.searchParams.delete(key);
  let prefix: string;
  const parts = [
    state.ids.map(encodeId).join(","),
    `m=${encodeMetrics(state.metrics)}`,
  ];
  if (state.view === "runs") {
    prefix = "r";
    parts.push(`f=${(state.sweepOnly ? 1 : 0) + state.smooth * 2}`);
    if (state.zoom)
      parts.push(
        `z=${state.zoom.map((value) => formatNumber(value)).join(",")}`,
      );
    if (state.point) {
      const point = [formatNumber(state.point.seconds)];
      if (state.point.yRatio !== undefined)
        point.push(formatNumber(state.point.yRatio));
      parts.push(`p=${point.join(",")}`);
    }
  } else {
    prefix = "c";
    const flags = (state.sweepOnly ? 1 : 0) + state.smooth * 2;
    if (flags) parts.push(`f=${flags}`);
    if (state.chart.voltageResolution !== undefined)
      parts.push(`x=${formatNumber(state.chart.voltageResolution, 2)}`);
    if ((state.chart.motor ?? 0) > 0) parts.push(`mo=${state.chart.motor}`);
    const savedCamera = encodeCamera(state.chart.camera);
    if (savedCamera) parts.push(`c=${savedCamera}`);
    const aspect = encodeAspect(state.chart.aspectratio);
    if (aspect) parts.push(`a=${aspect}`);
    if (state.chart.point) {
      const point = [
        formatNumber(state.chart.point.seconds),
        formatNumber(state.chart.point.voltage),
      ];
      if (state.chart.point.layer !== undefined)
        point.push(String(state.chart.point.layer));
      parts.push(`p=${point.join(",")}`);
    }
  }
  url.hash = `#${prefix}=${parts.join(";")}`;
  return url.toString();
}
