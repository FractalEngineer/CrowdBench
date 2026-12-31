import type { Data, Scene, PlotlyHTMLElement } from "plotly.js";
import { useEffect, useMemo, useRef, useState } from "react";
import { RotateCcw } from "lucide-react";

import { SweepCursor, type SweepPoint } from "./SweepCursor";
import type { LoadUnit } from "./calibration";
import {
  DEFAULT_CURVE_RADIUS,
  SWEEP_TIME_RANGE,
  metrics,
  MetricSelector,
  isMotorMetric,
  type Metric,
} from "./MeasurementsChart";
type SweepEntry = { id: string; name: string };
import {
  clipSurface,
  displaySurface,
  extrapolateSurface,
  lostBattery,
  surface,
  hasSurface,
  relativeSurface,
  sharedVoltageAxis,
  smoothSurface,
  surfacePeak,
  wireGrid,
  type Sweep,
} from "./sweep";

const defaultEye = { x: 1.35, y: -1.7, z: 1.1 };
const defaultAspectRatio = { x: 1.33, y: 0.89, z: 0.72 };
const voltageResolutions = [0.2, 0.1, 0.01] as const;
type VoltageResolution = (typeof voltageResolutions)[number];

type Chart = { id: string; rows: Sweep };
type PlotWithFullLayout = PlotlyHTMLElement & {
  _fullLayout?: { scene?: Pick<Scene, "camera" | "aspectratio"> };
};
function plotScene(current: PlotlyHTMLElement) {
  const live = (current as PlotWithFullLayout)._fullLayout?.scene;
  return live?.camera || live?.aspectratio ? live : current.layout.scene;
}
const patterns = ["solid", "dash", "dot"] as const;
function pattern(index: number) {
  return patterns[index % patterns.length];
}
function borderPattern(index: number): "solid" | "dashed" | "dotted" {
  const value = pattern(index);
  return value === "dash" ? "dashed" : value === "dot" ? "dotted" : "solid";
}
function surfaceOpacity(index: number, comparing: boolean, nets: boolean) {
  if (!nets) return 1;
  return comparing ? (index === 0 ? 0.34 : 0.01) : 0.24;
}
function wireOpacity(index: number, comparing: boolean) {
  return comparing ? (index === 0 ? 0.9 : 1) : 0.78;
}
function wireLift(grid: { z: Array<Array<number | null>> }) {
  let minimum = Infinity;
  let maximum = -Infinity;
  for (const row of grid.z)
    for (const value of row) {
      if (value === null) continue;
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
    }
  if (!Number.isFinite(minimum)) return 0;
  const span = maximum - minimum;
  return span > 0 ? span * 0.005 : 0.005;
}
function normalizeVoltageResolution(value: number | undefined) {
  return voltageResolutions.find((resolution) => resolution === value);
}
function defaultMetrics(charts: Chart[]): Metric[] {
  const samples = charts.flatMap((chart) =>
    chart.rows.flatMap(({ run }) => run.samples),
  );
  const selected: Metric[] = [];
  if (samples.some((sample) => sample.thrustG !== undefined))
    selected.push("thrustG");
  if (
    samples.some(
      (sample) => sample.thrustG !== undefined && sample.power !== undefined,
    )
  )
    selected.push("efficiency");
  return selected.length ? selected : ["voltage"];
}

export type SavedView = {
  camera?: Scene["camera"];
  aspectratio?: Scene["aspectratio"];
  metrics?: Metric[];
  motor?: number;
  voltageResolution?: number;
};
export function Viewer({
  savedView,
  entries,
  charts,
  unit,
  theme,
  compact = false,
  onMetricsChange,
  sweepOnly = false,
  smooth,
  onSmoothChange,
  selectedPoint,
  onSelectedPointChange,
}: {
  savedView: SavedView;
  entries: SweepEntry[];
  charts: Chart[];
  unit: LoadUnit;
  theme: string;
  compact?: boolean;
  onMetricsChange?: (metrics: Metric[]) => void;
  sweepOnly?: boolean;
  smooth?: number;
  onSmoothChange?: (value: number) => void;
  selectedPoint?: SweepPoint;
  onSelectedPointChange?: (point: SweepPoint | undefined) => void;
}) {
  const motorCount = Math.max(
    0,
    ...charts.flatMap((c) => c.rows.map(({ run }) => run.selected.length)),
  );
  const motors = Array.from({ length: motorCount }, (_, index) => index);
  const [preferredMotor, setMotor] = useState(savedView.motor ?? 0);
  const motor = motors.includes(preferredMotor) ? preferredMotor : 0;
  const [voltageResolution, setVoltageResolution] = useState<
    VoltageResolution | undefined
  >(() => normalizeVoltageResolution(savedView.voltageResolution));
  const resolutionStep = voltageResolution
    ? voltageResolutions.indexOf(voltageResolution) + 1
    : 0;
  const [selected, setSelected] = useState<Metric[]>(
    () => savedView.metrics ?? defaultMetrics(charts),
  );
  const [localSmooth, setLocalSmooth] = useState(DEFAULT_CURVE_RADIUS);
  const smoothValue = smooth ?? localSmooth;
  const setSmoothValue = onSmoothChange ?? setLocalSmooth;
  const [revision, setRevision] = useState(1);
  const [error, setError] = useState("");
  const graph = useRef<HTMLDivElement>(null);
  const [plot, setPlot] = useState<PlotlyHTMLElement>();
  const multi = selected.length > 1;
  const comparing = charts.length > 1;
  const nets = multi || comparing;
  const sharedVoltages = useMemo(
    () =>
      voltageResolution === undefined
        ? undefined
        : sharedVoltageAxis(
            charts.flatMap(({ rows }) => rows.map(({ voltage }) => voltage)),
            voltageResolution,
          ),
    [charts, voltageResolution],
  );
  const layers = useMemo(
    () =>
      selected.flatMap((metric) => {
        const grids = charts.map(({ rows }) => {
          const unsmoothed = surface(rows, metric, unit, motor);
          const smoothed = smoothSurface(unsmoothed, smoothValue);
          const clipped = sweepOnly
            ? clipSurface(smoothed, SWEEP_TIME_RANGE[0], SWEEP_TIME_RANGE[1])
            : smoothed;
          return sharedVoltages
            ? extrapolateSurface(clipped, sharedVoltages)
            : clipped;
        });
        const peak = multi ? Math.max(...grids.map(surfacePeak)) : 0;
        return grids.map((raw, index) => {
          const info = metrics[metric];
          const label =
            (comparing ? "#" + (index + 1) + " · " : "") +
            info.label +
            " (" +
            (metric === "thrustG" ? unit : info.unit) +
            ")";

          const grid = multi ? relativeSurface(raw, peak) : raw;
          const traces: Data[] = [];
          const visible = hasSurface(raw);
          // Measurement color is the stable identity. Compared charts keep
          // that hue and separate through fill and wire opacity.
          const color = info.color;
          if (visible) {
            const display = displaySurface(grid);
            const colorscale: [number, string][] = [
              [0, color],
              [1, color],
            ];
            traces.push({
              type: "surface",
              ...display,
              connectgaps: false,
              colorscale: nets ? colorscale : "Viridis",
              showscale: !nets,
              opacity: surfaceOpacity(index, comparing, nets),
              showlegend: false,
              colorbar: { thickness: 14, len: 0.8 },
              hoverinfo: "none",
            });
            if (nets)
              traces.push({
                type: "scatter3d",
                mode: "lines",
                ...wireGrid(display, comparing ? 26 : 24, wireLift(display)),
                connectgaps: false,
                line: {
                  color,
                  width: comparing ? Math.max(1.4, 2.4 - index * 0.4) : 2,
                  dash: "solid",
                },
                opacity: wireOpacity(index, comparing),
                showlegend: false,
                hoverinfo: "skip",
              });
          }
          return {
            raw,
            grid,
            metric,
            chartIndex: index,
            color,
            visible,
            label,
            traces,
            traceCount: traces.length,
          };
        });
      }),
    [
      selected,
      charts,
      unit,
      motor,
      multi,
      comparing,
      nets,
      sharedVoltages,
      sweepOnly,
      smoothValue,
    ],
  );
  const axes = useMemo(() => {
    const grids = layers.map((l) => l.grid);
    const times = grids.flatMap((g) => g.x);
    const voltages = [...new Set(grids.flatMap((g) => g.y))].sort(
      (a, b) => a - b,
    );
    return {
      voltages,
      start: sweepOnly
        ? SWEEP_TIME_RANGE[0]
        : times.length
          ? Math.min(...times)
          : 0,
      end: sweepOnly
        ? SWEEP_TIME_RANGE[1]
        : times.length
          ? Math.max(...times)
          : 0,
    };
  }, [layers, sweepOnly]);
  const hasFaces = layers.some((layer) => layer.traces.length);
  const label = multi
    ? "% of measurement peak"
    : layers[0]?.label.replace(/^#\d+ · /, "");
  const rendered = useRef<
    | {
        plot: PlotlyHTMLElement;
        purge: () => void;
        resize: () => void;
      }
    | undefined
  >(undefined);
  const rememberScene = (current: PlotlyHTMLElement) => {
    const scene = plotScene(current);
    if (scene?.camera) savedView.camera = structuredClone(scene.camera);
    if (scene?.aspectratio)
      savedView.aspectratio = structuredClone(scene.aspectratio);
  };
  // Plotly stores orthographic zoom in aspectratio and pan/rotation in camera.
  // Keep both in savedView; only user relayout events update them, and only
  // Reset view clears them.
  useEffect(
    () => () => {
      const current = rendered.current;
      if (!current) return;
      current.purge();
      rendered.current = undefined;
    },
    [hasFaces],
  );
  useEffect(() => {
    savedView.metrics = selected;
    savedView.motor = preferredMotor;
    savedView.voltageResolution = voltageResolution;
  }, [selected, preferredMotor, voltageResolution, savedView]);
  useEffect(() => {
    onMetricsChange?.(selected);
  }, [onMetricsChange, selected]);
  useEffect(() => {
    const el = graph.current;
    if (!el || !hasFaces) return;
    let active = true;

    setError("");
    import("plotly.js-gl3d-dist-min")
      .then(async ({ default: P }) => {
        if (!active) return;
        const styles = getComputedStyle(el);
        const gridcolor = styles.getPropertyValue("--border");
        const axis = { gridcolor, zerolinecolor: gridcolor, showspikes: false };
        const camera = savedView.camera ?? {
          eye: { ...defaultEye },
          up: { x: 0, y: 0, z: 1 },
          projection: { type: "orthographic" },
        };
        const plot = await P.react(
          el,
          [...layers.flatMap((l) => l.traces)].sort(
            (left, right) =>
              Number(left.type !== "surface") -
              Number(right.type !== "surface"),
          ),
          {
            uirevision: revision,
            margin: { l: 4, r: 4, t: 8, b: 4 },
            paper_bgcolor: "transparent",
            font: { color: styles.color },
            scene: {
              dragmode: "turntable",
              aspectmode: "manual",
              aspectratio: savedView.aspectratio ?? { ...defaultAspectRatio },
              xaxis: {
                ...axis,
                range: [axes.start, axes.end],
                title: { text: "Profile time (s)" },
              },
              yaxis: {
                ...axis,
                title: { text: "Start VBat (V)" },
                range: [axes.voltages[0], axes.voltages.at(-1)!],
                tickvals:
                  comparing || sharedVoltages ? undefined : axes.voltages,
              },
              zaxis: {
                ...axis,
                title: { text: label },
              },
              camera,
              hovermode: false,
            },
          },
          {
            responsive: true,
            scrollZoom: true,
            displaylogo: false,
            displayModeBar: false,
          },
        );
        if (active) {
          if (savedView.camera) {
            const liveScene = plotScene(plot);
            const restored: Record<string, unknown> = {};
            if (
              JSON.stringify(liveScene?.camera) !==
              JSON.stringify(savedView.camera)
            )
              restored["scene.camera"] = savedView.camera;
            if (
              savedView.aspectratio &&
              JSON.stringify(liveScene?.aspectratio) !==
                JSON.stringify(savedView.aspectratio)
            )
              restored["scene.aspectratio"] = savedView.aspectratio;
            if (Object.keys(restored).length) await P.relayout(plot, restored);
          }
          plot.removeAllListeners("plotly_relayout");
          plot.removeAllListeners("plotly_relayouting");
          plot.on("plotly_relayout", () => rememberScene(plot));
          plot.on("plotly_relayouting", () => rememberScene(plot));
          rendered.current = {
            plot,
            purge: () => P.purge(el),
            resize: () => P.Plots.resize(el),
          };
          setPlot(plot);
        }
      })
      .catch(() => {
        if (active)
          setError(
            "Unable to draw the 3D chart. Check WebGL support and reload.",
          );
      });
    return () => {
      active = false;
    };
  }, [
    layers,
    axes,
    revision,
    label,
    theme,
    hasFaces,
    savedView,
    sharedVoltages,
  ]);
  useEffect(() => {
    const el = graph.current;
    if (!el || !hasFaces) return;
    let frame = 0;
    const observer = new ResizeObserver(() => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const current = rendered.current;
        if (current) current.resize();
      });
    });
    observer.observe(el);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
    };
  }, [hasFaces]);
  return (
    <>
      {!compact && (
        <div className="actions chart-legend">
          {charts.map(({ id }, index) => (
            <strong
              key={id}
              style={{
                borderLeftColor:
                  selected.length === 1
                    ? metrics[selected[0]].color
                    : "var(--border)",
                borderLeftStyle: borderPattern(index),
              }}
            >
              #{index + 1} {entries.find((e) => e.id === id)?.name}{" "}
              {charts.length > 1 && " · " + pattern(index)}
            </strong>
          ))}
        </div>
      )}
      <MetricSelector
        ariaPrefix="Surface"
        selected={selected}
        onChange={setSelected}
        unit={unit}
        showMotorTelemetry={motors.length > 0}
        smooth={smoothValue}
        onSmoothChange={setSmoothValue}
      >
        {selected.some(isMotorMetric) && motors.length > 1 && (
          <select
            className="chart-motor-select"
            aria-label="Surface motor"
            value={motor}
            onChange={(e) => setMotor(Number(e.target.value))}
          >
            {motors.map((m) => (
              <option key={m} value={m}>
                M{m + 1}
              </option>
            ))}
          </select>
        )}
        <label
          className="chart-extrapolation"
          title="Resample surfaces to a shared starting-voltage grid. Off keeps measured layers; 0.20 V, 0.10 V and 0.01 V interpolate between layers and extrapolate slightly at shared edges for smoother cursor readings."
        >
          <span>VBat Extrapolation</span>
          <input
            type="range"
            aria-label="VBat Extrapolation"
            aria-valuetext={
              voltageResolution === undefined
                ? "Off"
                : voltageResolution.toFixed(2) + " volts"
            }
            min="0"
            max={voltageResolutions.length}
            step="1"
            value={resolutionStep}
            onChange={(event) => {
              const step = Number(event.target.value);
              setVoltageResolution(
                step ? voltageResolutions[step - 1] : undefined,
              );
            }}
          />
          <strong>
            {voltageResolution === undefined
              ? "Off"
              : voltageResolution.toFixed(2) + " V"}
          </strong>
        </label>
        <button
          type="button"
          className="chart-reset-view"
          onClick={() => {
            delete savedView.camera;
            delete savedView.aspectratio;
            setRevision((value) => value + 1);
          }}
          title="Reset the 3D view"
        >
          <RotateCcw size={13} aria-hidden="true" />
          Reset view
        </button>
      </MetricSelector>
      {!selected.length && <p>Select a measurement to draw its surface.</p>}
      {layers
        .filter((l) => !l.traces.length)
        .map((l) => (
          <p key={l.label}>
            No overlapping measurements at adjacent voltages for {l.label}.
          </p>
        ))}
      {hasFaces && (
        <div className="sweep-graph-shell">
          <div ref={graph} className="sweep-graph" />
          {plot && (
            <SweepCursor
              plot={plot}
              layers={layers}
              names={charts.map(
                ({ id }, index) =>
                  entries.find((entry) => entry.id === id)?.name ??
                  `Chart ${index + 1}`,
              )}
              unit={unit}
              selectedPoint={selectedPoint}
              onSelectedPointChange={onSelectedPointChange}
            />
          )}
        </div>
      )}
      {error && <p role="alert">{error}</p>}
      {!compact && (
        <>
          <p>
            Drag to rotate · Scroll to zoom · Shift-drag to pan · Click a point
            to lock the cursor
          </p>
          {charts.map(({ id, rows }, index) => (
            <details key={id}>
              <summary>
                #{index + 1} · {rows.length} runs · First positive VBat reading
                per run · Missing current leaves gaps in current, power and
                efficiency
              </summary>
              {rows.map(({ run, voltage }) => {
                const lost = run.samples.filter(lostBattery);
                return (
                  <p key={voltage}>
                    <strong>{voltage.toFixed(2)} V</strong> ·{" "}
                    {run.samples.length} samples ·{" "}
                    {lost.length > 0 && (
                      <span className="rate-hint">
                        Current unavailable for {lost.length}/
                        {run.samples.length} samples, first at{" "}
                        {(lost[0].t / 1000).toFixed(2)} s (
                        {lost[0].voltage?.toFixed(2)} V)
                      </span>
                    )}
                  </p>
                );
              })}
            </details>
          ))}
        </>
      )}
    </>
  );
}
