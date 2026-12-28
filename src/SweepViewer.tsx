import type { Data, Scene, PlotlyHTMLElement } from "plotly.js";
import { useEffect, useMemo, useRef, useState } from "react";

import { SweepCursor } from "./SweepCursor";
import type { LoadUnit } from "./calibration";
import {
  metrics,
  MetricSelector,
  isMotorMetric,
  type Metric,
} from "./MeasurementsChart";
type SweepEntry = { id: string; name: string };
import {
  displaySurface,
  extrapolateSurface,
  lostBattery,
  surface,
  hasSurface,
  relativeSurface,
  sharedVoltageAxis,
  surfacePeak,
  wireGrid,
  type Sweep,
} from "./sweep";

const views = {
  Orbit: { x: 1.35, y: -1.7, z: 1.1 },
  Front: { x: 0, y: -2.2, z: 0 },
  Side: { x: 2.2, y: 0, z: 0 },
  Top: { x: 0, y: 0, z: 2.2 },
};

type Chart = { id: string; rows: Sweep };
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
  return comparing ? Math.max(0.06, 0.34 / (index + 1) ** 1.7) : 0.24;
}
function wireOpacity(index: number, comparing: boolean) {
  return comparing ? Math.max(0.5, 0.9 - index * 0.16) : 0.78;
}

export type SavedView = {
  name: keyof typeof views;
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
}: {
  savedView: SavedView;
  entries: SweepEntry[];
  charts: Chart[];
  unit: LoadUnit;
  theme: string;
  compact?: boolean;
  onMetricsChange?: (metrics: Metric[]) => void;
}) {
  const rows = charts[0].rows;
  const motors = [
    ...new Set(charts.flatMap((c) => c.rows[0].run.selected)),
  ].sort();
  const [preferredMotor, setMotor] = useState(savedView.motor ?? motors[0]);
  const motor = motors.includes(preferredMotor) ? preferredMotor : motors[0];
  const [voltageResolution, setVoltageResolution] = useState<
    number | undefined
  >(savedView.voltageResolution);
  const resolutionStep =
    voltageResolution === undefined
      ? 0
      : Math.max(1, Math.min(20, Math.round((0.21 - voltageResolution) * 100)));
  const [selected, setSelected] = useState<Metric[]>(
    () =>
      savedView.metrics ?? [
        rows.some((r) => r.run.samples.some((s) => s.thrustG !== undefined))
          ? "thrustG"
          : "voltage",
      ],
  );
  const [view, setView] = useState({
    name: savedView.name,
    revision: 1,
  });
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
          const raw = surface(rows, metric, unit, motor);
          if (isMotorMetric(metric) && !rows[0].run.selected.includes(motor))
            raw.z.forEach((row) => row.fill(null));
          return sharedVoltages
            ? extrapolateSurface(raw, sharedVoltages)
            : raw;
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
          // Measurement color is the stable identity. Compared charts share
          // that hue and separate through fill opacity, wire density and the
          // same solid/dashed/dotted pattern used in the Run Library.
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
                ...wireGrid(
                  display,
                  comparing ? Math.max(10, 26 - index * 8) : 24,
                ),
                connectgaps: false,
                line: {
                  color,
                  width: comparing ? Math.max(1.4, 2.4 - index * 0.4) : 2,
                  dash: pattern(index),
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
    [selected, charts, unit, motor, multi, comparing, nets, sharedVoltages],
  );
  const axes = useMemo(() => {
    const grids = layers.map((l) => l.grid);
    const voltages = [...new Set(grids.flatMap((g) => g.y))].sort(
      (a, b) => a - b,
    );
    return {
      voltages,
      start: Math.min(...grids.map((g) => g.x[0])),
      end: Math.max(...grids.map((g) => g.x.at(-1)!)),
    };
  }, [layers]);
  const hasFaces = layers.some((layer) => layer.traces.length);
  const label = multi
    ? "% of measurement peak"
    : layers[0]?.label.replace(/^#\d+ · /, "");
  const rendered = useRef<
    | {
        plot: PlotlyHTMLElement;
        purge: () => void;
        resize: () => void;
        revision: number;
      }
    | undefined
  >(undefined);
  // Plotly stores orthographic zoom in aspectratio and pan/rotation in camera.
  // Keep both even when the last trace is hidden and its canvas is removed.
  useEffect(
    () => () => {
      const current = rendered.current;
      if (!current) return;
      const scene = current.plot.layout.scene;
      savedView.camera = scene?.camera;
      savedView.aspectratio = scene?.aspectratio;
      current.purge();
      rendered.current = undefined;
    },
    [hasFaces, savedView],
  );
  useEffect(() => {
    savedView.metrics = selected;
    savedView.motor = preferredMotor;
    savedView.voltageResolution = voltageResolution;
    savedView.name = view.name;
  }, [selected, preferredMotor, voltageResolution, view, savedView]);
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
        const previous = rendered.current;
        const preserved = previous
          ? previous.revision === view.revision
            ? previous.plot.layout.scene
            : undefined
          : savedView;
        const camera = preserved?.camera ?? {
          eye: { ...views[view.name] },
          up: view.name === "Top" ? { x: 0, y: 1, z: 0 } : { x: 0, y: 0, z: 1 },
          projection: { type: "orthographic" },
        };
        const plot = await P.react(
          el,
          layers.flatMap((l) => l.traces),
          {
            uirevision: view.revision,
            margin: { l: 4, r: 4, t: 8, b: 4 },
            paper_bgcolor: "transparent",
            font: { color: styles.color },
            scene: {
              aspectmode: "manual",
              aspectratio:
                preserved?.aspectratio ??
                (view.name === "Orbit"
                  ? { x: 1.33, y: 0.89, z: 0.72 }
                  : { x: 1.7, y: 1.1, z: 0.9 }),
              xaxis: {
                ...axis,
                visible: view.name !== "Side",
                range: [axes.start, axes.end],
                title: { text: "Profile time (s)" },
              },
              yaxis: {
                ...axis,
                title: { text: "Start VBat (V)" },
                visible: view.name !== "Front",
                range: [axes.voltages[0], axes.voltages.at(-1)!],
                tickvals:
                  comparing || sharedVoltages ? undefined : axes.voltages,
              },
              zaxis: {
                ...axis,
                visible: view.name !== "Top",
                title: { text: label },
              },
              camera,
              hovermode: false,
            },
          },
          { responsive: true, scrollZoom: true, displaylogo: false },
        );
        if (active) {
          rendered.current = {
            plot,
            purge: () => P.purge(el),
            resize: () => P.Plots.resize(el),
            revision: view.revision,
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
    view,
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
      <div className="section-heading">
        <div className="actions">
          <MetricSelector
            ariaPrefix="Surface"
            selected={selected}
            onChange={setSelected}
            unit={unit}
            showMotorTelemetry={motors.length > 0}
          />
          {selected.some(isMotorMetric) && (
            <select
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
            className="voltage-resolution"
            title="Resample surfaces to a shared starting-voltage grid. Off keeps measured layers; 0.20 V through 0.01 V interpolate between layers and extrapolate slightly at shared edges for smoother cursor readings."
          >
            <span>
              VBat resolution{" "}
              <strong>
                {voltageResolution === undefined
                  ? "Off"
                  : voltageResolution.toFixed(2) + " V"}
              </strong>
            </span>
            <input
              type="range"
              aria-label="VBat resolution"
              aria-valuetext={
                voltageResolution === undefined
                  ? "Off"
                  : voltageResolution.toFixed(2) + " volts"
              }
              min="0"
              max="20"
              step="1"
              value={resolutionStep}
              onChange={(event) => {
                const step = Number(event.target.value);
                setVoltageResolution(
                  step ? Number((0.21 - step * 0.01).toFixed(2)) : undefined,
                );
              }}
            />
          </label>
        </div>
        <div className="actions">
          {(Object.keys(views) as (keyof typeof views)[]).map((name) => (
            <button
              type="button"
              key={name}
              onClick={() => setView({ name, revision: view.revision + 1 })}
            >
              {name}
            </button>
          ))}
        </div>
      </div>
      {!selected.length && <p>Select a measurement to draw its surface.</p>}
      {multi && (
        <p>
          Each measurement uses its highest absolute value across selected
          charts as 100%. Hover for measured values.
        </p>
      )}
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
