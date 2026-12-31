import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  ArrowUpDown,
  Check,
  CircleHelp,
  Columns3,
  Download,
  Filter,
  GripHorizontal,
  HardDrive,
  Globe,
  Pencil,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { Viewer, type SavedView } from "./SweepViewer";
import type { SweepPoint } from "./SweepCursor";
import {
  ChartFullscreenButton,
  ChartShareButton,
  useChartFullscreen,
} from "./ChartControls";
import { shareUrl } from "./share";
import { prepareSweep, lostBattery, startVoltage } from "./sweep";
import { ChartTitle } from "./ChartTitle";
import { isCommunity, libraryRows, type LibraryRow } from "./library";
import type { Entry, Log } from "./types";
import { repo, recordFor } from "./community";
import {
  fields,
  FilterPanel,
  comparisonValue,
  display,
  matches,
  type Filters,
} from "./Setup";
import { measurementCount } from "./charts";
import {
  chartPattern,
  ChartSweepButton,
  metrics,
  type Metric,
} from "./MeasurementsChart";

type ChartLog = Log & { id?: string };
export const MAX_CHART_COMPARISON = 2;
export function ChartPlot({
  entries,
  theme,
  view,
  compact = false,
  onMetricsChange,
  sweepOnly = false,
  smooth,
  onSmoothChange,
  selectedPoint,
  onSelectedPointChange,
}: {
  entries: ChartLog[];
  theme: string;
  view?: SavedView;
  compact?: boolean;
  onMetricsChange?: (metrics: Metric[]) => void;
  sweepOnly?: boolean;
  smooth?: number;
  onSmoothChange?: (value: number) => void;
  selectedPoint?: SweepPoint;
  onSelectedPointChange?: (point: SweepPoint | undefined) => void;
}) {
  const local = useRef<SavedView>({});
  const charts = useMemo(
    () =>
      entries.map((entry, i) => ({
        id: entry.id ?? String(i),
        name: entry.name,
        rows: prepareSweep(entry.layers!),
      })),
    [entries],
  );
  return (
    <div className="sweep-library">
      <Viewer
        charts={charts}
        entries={charts}
        theme={theme}
        unit="g"
        savedView={view ?? local.current}
        compact={compact}
        onMetricsChange={onMetricsChange}
        sweepOnly={sweepOnly}
        smooth={smooth}
        onSmoothChange={onSmoothChange}
        selectedPoint={selectedPoint}
        onSelectedPointChange={onSelectedPointChange}
      />
    </div>
  );
}

type Actions = {
  busy: boolean;
  perform: (task: () => Promise<void>) => Promise<void>;
};
function download(entry: Entry) {
  const a = document.createElement("a");
  const data = entry.info.startsWith("Simulator")
    ? { ...recordFor(entry), simulated: true }
    : recordFor(entry);
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(data)], { type: "application/json" }),
  );
  a.download = entry.name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}

const columns = {
  source: "Source",
  status: "Status",
  name: "Chart",
  ...fields,
  layers: "Voltage layers",
  samples: "Samples",
  submittedAt: "Submitted date",
};
type Key = keyof typeof columns;
const keys = Object.keys(columns) as Key[];
const COLUMNS_KEY = "crowdbench-chart-columns-v1";
const COMPARISON_HEIGHT_KEY = "crowdbench-chart-comparison-height";
const DEFAULT_COMPARISON_HEIGHT = 464;
const MIN_COMPARISON_HEIGHT = 360;
const MIN_RUNS_HEIGHT = 220;
const RESIZER_HEIGHT = 16;

function initialColumns() {
  try {
    const stored = JSON.parse(localStorage.getItem(COLUMNS_KEY) ?? "null");
    if (Array.isArray(stored))
      return keys.filter((key) => stored.includes(key));
  } catch {
    /* Ignore unavailable or malformed saved preferences. */
  }
  return keys.filter((key) => key !== "notes");
}

function initialComparisonHeight() {
  try {
    const stored = Number(localStorage.getItem(COMPARISON_HEIGHT_KEY));
    if (Number.isFinite(stored) && stored >= MIN_COMPARISON_HEIGHT)
      return stored;
  } catch {
    /* Ignore unavailable or malformed saved preferences. */
  }
  return DEFAULT_COMPARISON_HEIGHT;
}

type ChartRow = LibraryRow & {
  layerCount: number;
  sampleCount: number;
  lowVoltage?: number;
  highVoltage?: number;
};

function chartRows(entries: Entry[]): ChartRow[] {
  return libraryRows(entries).map((row) => {
    const layers = row.entry.layers ?? [];
    const voltages = layers.flatMap((layer) => {
      const value = startVoltage(layer);
      return value === undefined ? [] : [value];
    });
    return {
      ...row,
      layerCount: layers.length,
      sampleCount: measurementCount(row.entry),
      lowVoltage: voltages.length ? Math.min(...voltages) : undefined,
      highVoltage: voltages.length ? Math.max(...voltages) : undefined,
    };
  });
}

function sortValue(row: ChartRow, key: Key) {
  if (key === "source") return row.source;
  if (key === "status") return row.status;
  if (key === "layers") return row.layerCount;
  if (key === "samples") return row.sampleCount;
  if (key === "submittedAt") return row.entry.submittedAt ?? "";
  if (key === "prop" || key === "pitch") return comparisonValue(row.entry, key);
  return row.entry[key] ?? "";
}

export function ChartLibrary({
  entries,
  ids,
  select,
  theme,
  view,
  busy,
  perform,
  rename,
  remove,
  edit,
  publish,
  sweepOnly,
  onSweepOnlyChange,
  smooth,
  onSmoothChange,
  selectedPoint,
  onSelectedPointChange,
}: Actions & {
  entries: Entry[];
  ids: string[];
  select: (ids: string[]) => void;
  theme: string;
  view: SavedView;
  rename: (entry: Entry) => Promise<void>;
  remove: (row: LibraryRow) => Promise<void>;
  edit: (entry: Entry) => void;
  publish: (entry: Entry) => void;
  sweepOnly: boolean;
  onSweepOnlyChange: (active: boolean) => void;
  smooth: number;
  onSmoothChange: (value: number) => void;
  selectedPoint?: SweepPoint;
  onSelectedPointChange?: (point: SweepPoint | undefined) => void;
}) {
  const [query, search] = useState("");
  const [filters, change] = useState<Filters>({});
  const [expanded, expand] = useState(false);
  const [fieldMenu, setFieldMenu] = useState(false);
  const [sort, order] = useState<Key | null>("submittedAt");
  const [direction, reverse] = useState(-1);
  const [visibleColumns, setColumns] = useState<Key[]>(initialColumns);
  const [comparisonHeight, setComparisonHeight] = useState(
    initialComparisonHeight,
  );
  const [activeMetrics, setActiveMetrics] = useState<Metric[]>([]);
  const [workspaceHeight, setWorkspaceHeight] = useState(0);
  const [fullscreen, setFullscreen] = useChartFullscreen();
  const fieldMenuRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const clearSelectionRef = useRef<HTMLInputElement>(null);
  const activeCount = Object.values(filters).filter(Boolean).length;
  const rows = useMemo(() => chartRows(entries), [entries]);
  const selected = useMemo(
    () => ids.flatMap((id) => rows.filter((row) => row.id === id)),
    [ids, rows],
  );
  const visible = rows.filter(
    (row) =>
      matches(row, filters) &&
      [
        row.name,
        row.source,
        row.status,
        row.entry.info,
        row.submittedBy,
        row.layerCount,
        row.sampleCount,
        ...(Object.keys(fields) as (keyof typeof fields)[]).map((key) =>
          display(row.entry, key),
        ),
      ]
        .join(" ")
        .toLowerCase()
        .includes(query.trim().toLowerCase()),
  );
  if (sort)
    visible.sort((a, b) => {
      const left = sortValue(a, sort);
      const right = sortValue(b, sort);
      const numeric =
        left !== "" &&
        right !== "" &&
        !Number.isNaN(Number(left)) &&
        !Number.isNaN(Number(right));
      return (
        (numeric
          ? Number(left) - Number(right)
          : String(left ?? "").localeCompare(String(right ?? ""), undefined, {
              numeric: true,
              sensitivity: "base",
            })) * direction
      );
    });
  const maxComparisonHeight = workspaceHeight
    ? Math.max(
        MIN_COMPARISON_HEIGHT,
        workspaceHeight - RESIZER_HEIGHT - MIN_RUNS_HEIGHT,
      )
    : Math.max(MIN_COMPARISON_HEIGHT, comparisonHeight);
  const shownComparisonHeight = Math.min(
    Math.max(comparisonHeight, MIN_COMPARISON_HEIGHT),
    maxComparisonHeight,
  );
  const workspaceStyle = {
    "--comparison-height": `${shownComparisonHeight}px`,
  } as CSSProperties;

  function setVisibleColumns(next: Key[]) {
    const ordered = keys.filter((key) => next.includes(key));
    setColumns(ordered);
    try {
      localStorage.setItem(COLUMNS_KEY, JSON.stringify(ordered));
    } catch {
      /* The chooser still works when storage is unavailable. */
    }
  }
  function toggleColumn(key: Key) {
    setVisibleColumns(
      visibleColumns.includes(key)
        ? visibleColumns.filter((item) => item !== key)
        : [...visibleColumns, key],
    );
  }
  function comparisonLimit() {
    return workspaceHeight
      ? Math.max(
          MIN_COMPARISON_HEIGHT,
          workspaceHeight - RESIZER_HEIGHT - MIN_RUNS_HEIGHT,
        )
      : Math.max(MIN_COMPARISON_HEIGHT, comparisonHeight);
  }
  function resizeComparison(value: number, persist = true) {
    const height = Math.min(
      comparisonLimit(),
      Math.max(MIN_COMPARISON_HEIGHT, Math.round(value)),
    );
    setComparisonHeight(height);
    if (persist)
      try {
        localStorage.setItem(COMPARISON_HEIGHT_KEY, String(height));
      } catch {
        /* The split still works when storage is unavailable. */
      }
  }
  function startComparisonResize(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    e.preventDefault();
    const startY = e.clientY;
    const startHeight = shownComparisonHeight;
    const limit = comparisonLimit();
    let height = startHeight;
    const move = (event: PointerEvent) => {
      height = Math.min(
        limit,
        Math.max(MIN_COMPARISON_HEIGHT, startHeight + event.clientY - startY),
      );
      setComparisonHeight(Math.round(height));
    };
    const stop = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", stop);
      window.removeEventListener("pointercancel", stop);
      document.body.classList.remove("resizing-rows");
      resizeComparison(height);
    };
    document.body.classList.add("resizing-rows");
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", stop);
    window.addEventListener("pointercancel", stop);
  }
  function comparisonResizeKey(e: ReactKeyboardEvent<HTMLDivElement>) {
    let next: number;
    if (e.key === "ArrowUp") next = shownComparisonHeight - 32;
    else if (e.key === "ArrowDown") next = shownComparisonHeight + 32;
    else if (e.key === "Home") next = MIN_COMPARISON_HEIGHT;
    else if (e.key === "End") next = comparisonLimit();
    else return;
    e.preventDefault();
    resizeComparison(next);
  }

  useEffect(() => {
    if (!fieldMenu) return;
    const close = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (
        !fieldMenuRef.current?.contains(target) &&
        !target?.closest?.("#chart-fields")
      )
        setFieldMenu(false);
    };
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFieldMenu(false);
    };
    document.addEventListener("pointerdown", close);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", close);
      document.removeEventListener("keydown", key);
    };
  }, [fieldMenu]);
  useEffect(() => {
    if (clearSelectionRef.current)
      clearSelectionRef.current.indeterminate = ids.length > 1;
  }, [ids.length]);
  useEffect(() => {
    const node = workspaceRef.current;
    if (!node) return;
    const update = () =>
      setWorkspaceHeight(Math.round(node.getBoundingClientRect().height));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return (
    <div className="workspace" ref={workspaceRef} style={workspaceStyle}>
      <section
        className={
          "panel comparison-panel" + (fullscreen ? " chart-fullscreen" : "")
        }
      >
        <div className="section-heading">
          <h2>Chart review and comparison</h2>
          <button
            type="button"
            className="chart-controls-help"
            title="Drag to rotate · Scroll to zoom · Shift-drag to pan · Click a point to lock the cursor"
          >
            <CircleHelp size={14} aria-hidden="true" />
          </button>
          <ChartSweepButton active={sweepOnly} onChange={onSweepOnlyChange} />
          <ChartFullscreenButton
            active={fullscreen}
            disabled={selected.length === 0}
            onChange={setFullscreen}
          />
          <ChartShareButton
            createLink={() =>
              shareUrl(
                {
                  view: "charts",
                  ids,
                  metrics: view.metrics ?? activeMetrics,
                  sweepOnly,
                  smooth,
                  chart: {
                    camera: view.camera,
                    aspectratio: view.aspectratio,
                    motor: view.motor,
                    voltageResolution: view.voltageResolution,
                    point: selectedPoint,
                  },
                },
                window.location.href,
              )
            }
          />
        </div>
        {selected.length ? (
          <>
            <ChartPlot
              entries={selected.map((row) => row.entry)}
              theme={theme}
              view={view}
              compact
              onMetricsChange={setActiveMetrics}
              sweepOnly={sweepOnly}
              smooth={smooth}
              onSmoothChange={onSmoothChange}
              selectedPoint={selectedPoint}
              onSelectedPointChange={onSelectedPointChange}
            />
            <div className="actions legend">
              {selected.map((row, index) => (
                <button
                  key={row.id}
                  title="Remove from comparison"
                  onClick={() => select(ids.filter((id) => id !== row.id))}
                >
                  <svg width="25" height="8" aria-hidden="true">
                    <path
                      d="M0 4H25"
                      stroke={
                        activeMetrics.length === 1
                          ? metrics[activeMetrics[0]].color
                          : "currentColor"
                      }
                      strokeOpacity={
                        selected.length > 1 && index === 0 ? 0.9 : 1
                      }
                      strokeWidth="2"
                      strokeDasharray={chartPattern(index).dash}
                    />
                  </svg>
                  #{index + 1} {row.source} · {row.name}
                  <X size={13} />
                </button>
              ))}
            </div>
          </>
        ) : (
          <div className="chart-placeholder">
            {entries.length
              ? "Select up to two charts below to compare them."
              : "Import a 3D chart to get started."}
          </div>
        )}
      </section>
      <div
        className="pane-resizer"
        role="separator"
        aria-label="Resize chart comparison and chart library"
        aria-orientation="horizontal"
        aria-valuemin={MIN_COMPARISON_HEIGHT}
        aria-valuemax={maxComparisonHeight}
        aria-valuenow={shownComparisonHeight}
        tabIndex={0}
        title="Drag to resize. Double-click to reset."
        onPointerDown={startComparisonResize}
        onKeyDown={comparisonResizeKey}
        onDoubleClick={() => resizeComparison(DEFAULT_COMPARISON_HEIGHT)}
      >
        <GripHorizontal size={12} />
      </div>
      <section className="panel runs-panel">
        <div className="section-heading runs-heading">
          <h2>3D charts</h2>
          <span className="selection-count">
            {selected.length} of {MAX_CHART_COMPARISON} selected
          </span>
          <div className="table-tools">
            <div className="field-picker" ref={fieldMenuRef}>
              <button
                className="table-tool-button"
                aria-expanded={fieldMenu}
                aria-controls="chart-fields"
                onClick={() => setFieldMenu(!fieldMenu)}
              >
                <Columns3 size={13} aria-hidden="true" />
                Fields
              </button>
            </div>
            <button
              className="table-tool-button"
              aria-expanded={expanded}
              onClick={() => expand(!expanded)}
            >
              <Filter size={13} aria-hidden="true" />
              Filters{activeCount ? " (" + activeCount + ")" : ""}
            </button>
            {(activeCount > 0 || query) && (
              <>
                <small>
                  {visible.length} of {rows.length} charts
                </small>
                <button
                  onClick={() => {
                    change({});
                    search("");
                  }}
                >
                  Clear filters
                </button>
              </>
            )}
            <input
              type="search"
              placeholder="Search charts or hardware"
              aria-label="Search charts"
              value={query}
              onChange={(e) => search(e.target.value)}
            />
          </div>
        </div>
        {fieldMenu && (
          <div
            className="field-menu"
            id="chart-fields"
            role="group"
            aria-label="Visible fields"
          >
            <div className="field-menu-head">
              <strong>Visible fields</strong>
              <button type="button" onClick={() => setVisibleColumns(keys)}>
                Show all
              </button>
            </div>
            <div className="field-menu-grid">
              {keys.map((key) => (
                <label key={key} className="field-option">
                  <input
                    type="checkbox"
                    aria-label={`Show ${columns[key]} field`}
                    checked={visibleColumns.includes(key)}
                    onChange={() => toggleColumn(key)}
                  />
                  <span>{columns[key]}</span>
                </label>
              ))}
            </div>
          </div>
        )}
        {expanded && (
          <FilterPanel data={rows} filters={filters} change={change} />
        )}
        <div className="scroll runs-scroll">
          <table className="runs">
            <thead>
              <tr>
                <th>
                  <input
                    ref={clearSelectionRef}
                    className="selection-toggle"
                    type="checkbox"
                    aria-label="Clear selected charts"
                    title="Clear the chart selection"
                    disabled={!ids.length}
                    checked={ids.length > 0}
                    onChange={() => select([])}
                  />
                </th>
                {visibleColumns.map((key) => (
                  <th key={key}>
                    <button
                      onClick={() => {
                        reverse(sort === key ? -direction : 1);
                        order(key);
                      }}
                    >
                      {columns[key]}
                      {sort === key ? (
                        direction === 1 ? (
                          "↑"
                        ) : (
                          "↓"
                        )
                      ) : (
                        <ArrowUpDown size={11} />
                      )}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const e = row.entry;
                const checked = ids.includes(e.id);
                return (
                  <tr key={e.id} className={checked ? "picked" : ""}>
                    <td>
                      <input
                        type="checkbox"
                        aria-label={"Compare " + row.source + " " + row.name}
                        checked={checked}
                        disabled={
                          ids.length >= MAX_CHART_COMPARISON && !checked
                        }
                        onChange={() => {
                          if (checked) select(ids.filter((id) => id !== e.id));
                          else if (ids.length < MAX_CHART_COMPARISON)
                            select([...ids, e.id]);
                        }}
                      />
                    </td>
                    {visibleColumns.map((key) => (
                      <td key={key}>
                        {key === "source" ? (
                          isCommunity(e) ? (
                            <a
                              className="origin public"
                              href={
                                repo +
                                "/blob/main/runs/" +
                                e.id.slice(7) +
                                ".json"
                              }
                              target="_blank"
                              rel="noreferrer"
                              title="Open the published chart on GitHub"
                            >
                              <Globe size={14} />
                              Community ↗
                            </a>
                          ) : (
                            <span className="origin">
                              <HardDrive size={14} />
                              {row.source}
                            </span>
                          )
                        ) : key === "status" ? (
                          isCommunity(e) ? (
                            <span className="public-status">
                              <Check size={14} />
                              Published
                            </span>
                          ) : (
                            <button
                              className={
                                "publication " +
                                (row.publishedCopy
                                  ? "published"
                                  : "unpublished")
                              }
                              disabled={busy}
                              title={
                                row.publishedCopy
                                  ? "Delete local copy only"
                                  : "Review and submit this chart"
                              }
                              aria-label={
                                row.publishedCopy
                                  ? "Published · Delete local copy"
                                  : "Unpublished · Submit for review"
                              }
                              onClick={() =>
                                row.publishedCopy
                                  ? void perform(() => remove(row))
                                  : publish(e)
                              }
                            >
                              <span className="state">{row.status}</span>
                              <span className="action">
                                {row.publishedCopy ? (
                                  <>
                                    <Trash2 size={13} />
                                    Delete
                                  </>
                                ) : (
                                  <>
                                    <Upload size={13} />
                                    Submit
                                  </>
                                )}
                              </span>
                            </button>
                          )
                        ) : key === "name" ? (
                          <div className="actions" title={e.info}>
                            <ChartTitle
                              name={e.name}
                              disabled={busy}
                              onSave={
                                isCommunity(e)
                                  ? undefined
                                  : (name) =>
                                      void perform(() => rename({ ...e, name }))
                              }
                            />
                            {row.edited && (
                              <small
                                className="marker"
                                title="This local setup differs from the published chart"
                              >
                                Local edits
                              </small>
                            )}
                            {!isCommunity(e) && (
                              <>
                                <button
                                  title="Edit setup"
                                  disabled={busy}
                                  onClick={() => edit(e)}
                                >
                                  <Pencil size={14} />
                                </button>
                                <button
                                  title="Download JSON"
                                  onClick={() => download(e)}
                                >
                                  <Download size={14} />
                                </button>
                                {!row.publishedCopy && (
                                  <button
                                    title="Delete local chart"
                                    disabled={busy}
                                    onClick={() =>
                                      void perform(() => remove(row))
                                    }
                                  >
                                    <Trash2 size={14} />
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        ) : key === "submittedAt" ? (
                          e.submittedAt ? (
                            new Date(e.submittedAt).toLocaleDateString()
                          ) : (
                            "—"
                          )
                        ) : key === "layers" ? (
                          row.layerCount ? (
                            <details className="chart-layer-details">
                              <summary>
                                {row.layerCount} layers
                                {row.lowVoltage !== undefined &&
                                  row.highVoltage !== undefined &&
                                  ` · ${row.lowVoltage.toFixed(2)}–${row.highVoltage.toFixed(2)} V`}
                              </summary>
                              {e.layers!.map((layer, index) => {
                                const voltage = startVoltage(layer);
                                const lost = layer.samples.filter(lostBattery);
                                return (
                                  <p key={voltage ?? index}>
                                    <strong>
                                      {voltage === undefined
                                        ? "—"
                                        : voltage.toFixed(2) + " V"}
                                    </strong>{" "}
                                    · {layer.samples.length} samples
                                    {lost.length > 0 && (
                                      <span className="rate-hint">
                                        {" "}
                                        · current unavailable for {lost.length}/
                                        {layer.samples.length}
                                      </span>
                                    )}
                                  </p>
                                );
                              })}
                            </details>
                          ) : (
                            "—"
                          )
                        ) : key === "samples" ? (
                          row.sampleCount.toLocaleString()
                        ) : key in fields ? (
                          display(e, key as keyof typeof fields)
                        ) : (
                          e[key] || "—"
                        )}
                      </td>
                    ))}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {!visible.length && <p>No matching 3D charts.</p>}
      </section>
    </div>
  );
}
