import { parseImport } from "./import";
import { ChartLibrary, ChartPlot, MAX_CHART_COMPARISON } from "./ChartLibrary";
import type { SavedView } from "./SweepViewer";
import type { SweepPoint } from "./SweepCursor";
import {
  ChartFullscreenButton,
  ChartShareButton,
  useChartFullscreen,
} from "./ChartControls";
import { parseShareState, shareUrl } from "./share";
import {
  findCharts,
  readChart,
  type LocalChart,
  measurementCount,
} from "./charts";
import { communityCharts } from "./community";
import { libraryRows, isCommunity, type LibraryRow } from "./library";
import { community, repo } from "./community";
import { Review } from "./Review";
import {
  useEffect,
  useState,
  useMemo,
  useRef,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
  type PointerEvent as ReactPointerEvent,
} from "react";
import {
  Activity,
  Box,
  Upload,
  PanelLeftOpen,
  PanelLeftClose,
  Sun,
  Moon,
  Github,
  Database,
  Download,
  Pencil,
  Trash2,
  ArrowUpDown,
  Check,
  HardDrive,
  Globe,
  FileUp,
  X,
  Columns3,
  Filter,
  GripHorizontal,
} from "lucide-react";
import {
  DEFAULT_CURVE_RADIUS,
  MAX_CURVE_RADIUS,
  MeasurementsChart,
  MetricSelector,
  chartPattern,
  ChartSweepButton,
  type Metric,
  type PinnedPoint,
  type TimeRange,
} from "./MeasurementsChart";
import {
  library,
  browserRuns,
  readRun,
  examples,
  type Entry,
  type Log,
} from "./types";
import { summarizeRun } from "./summary";

import {
  SetupFields,
  FilterPanel,
  fields,
  restore,
  readSetup,
  display,
  comparisonValue,
  matches,
  type Filters,
} from "./Setup";
// 0802, 25,000 KV, GF-1610. The first run is the solid baseline.
const defaultComparison = [
  "public-20a0d6ab-0614-457d-95e9-b8078cd1ca99", // Wonky Nips
  "public-a57c7659-9ee8-4cae-9d8f-247db09d27a6", // Stout
];
const defaultChartComparison = [
  "public-184cf282-c3d6-4fb4-89e1-4ae78e12ee4d", // TEBS Lucid, HQ 3522
  "public-f90dd58c-868a-4c54-a522-db35315df2d5", // FREN G-Wing, HQ 3522
];
const columns = {
  source: "Source",
  status: "Status",
  name: "Run",
  ...fields,
  peak: "Sustained thrust (g)",
  amps: "Current @ hold (A)",
  watts: "Power @ hold (W)",
  eff: "Efficiency @ hold (g/W)",
  submittedAt: "Submitted date",
};
type Key = keyof typeof columns;
const keys = Object.keys(columns) as Key[];
const COMPARISON_HEIGHT_KEY = "crowdbench-comparison-height";
const COLUMNS_KEY = "crowdbench-visible-columns-v3";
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
  return keys.filter((key) => key !== "name");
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
function download(entry: Entry) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify({ ...entry, selected: entry.motors })], {
      type: "application/json",
    }),
  );
  a.download = entry.name + ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
export default function App() {
  const [sharedView] = useState(() => parseShareState(window.location.hash));
  const [chartsTab, setChartsTab] = useState(sharedView?.view === "charts");
  const [charts, setCharts] = useState<Entry[]>([]);
  const [chartIds, selectCharts] = useState<string[]>([]);
  const chartView = useRef<SavedView>(
    sharedView?.view === "charts"
      ? {
          camera: sharedView.chart.camera,
          aspectratio: sharedView.chart.aspectratio,
          metrics: sharedView.metrics,
          motor: sharedView.chart.motor,
          voltageResolution: sharedView.chart.voltageResolution,
        }
      : {},
  );
  const [chartPoint, setChartPoint] = useState<SweepPoint | undefined>(
    sharedView?.view === "charts" ? sharedView.chart.point : undefined,
  );
  const [chartSweepOnly, setChartSweepOnly] = useState(
    sharedView?.view === "charts" ? sharedView.sweepOnly : false,
  );

  const [review, submit] = useState<Entry | null>(null);
  const [light, theme] = useState(localStorage.theme === "light"),
    [mini, collapse] = useState(
      () => localStorage.getItem("sidebar-collapsed") === "true",
    );
  const [entries, setEntries] = useState<Entry[]>([]),
    [ids, select] = useState<string[]>([]),
    [ready, loaded] = useState(false);
  const setups = useMemo(() => [...entries, ...charts], [entries, charts]);
  const [adding, add] = useState(false),
    [draft, edit] = useState<(Log & Partial<Entry>) | null>(null),
    [queue, setQueue] = useState<Log[]>([]);
  const [localCharts, setLocalCharts] = useState<LocalChart[]>([]);
  const [runs, list] = useState<any[] | null>(null),
    [error, warn] = useState(""),
    [busy, setBusy] = useState(false);
  const [filters, change] = useState<Filters>({}),
    [expanded, expand] = useState(false);
  const activeCount = Object.values(filters).filter(Boolean).length;
  const [filter, search] = useState(""),
    [sort, order] = useState<Key | null>("submittedAt"),
    [direction, reverse] = useState(-1);
  const [metrics, show] = useState<Metric[]>(
    sharedView?.view === "runs"
      ? sharedView.metrics
      : ["throttle", "current", "power", "thrustG", "efficiency"],
  );
  const [smooth, setSmooth] = useState(() => {
    if (sharedView) return sharedView.smooth;
    try {
      const saved = localStorage.getItem("crowdbench-curve-radius");
      if (saved !== null) {
        const value = Number(saved);
        if (Number.isInteger(value) && value >= 0 && value <= MAX_CURVE_RADIUS)
          return value;
      }
      const legacy = localStorage.getItem("crowdbench-smooth");
      if (legacy === "true") return DEFAULT_CURVE_RADIUS;
      if (legacy === "false") return 0;
    } catch {
      /* The chart filter still works when storage is unavailable. */
    }
    return DEFAULT_CURVE_RADIUS;
  });
  function changeSmoothing(next: number) {
    setSmooth(next);
    try {
      localStorage.setItem("crowdbench-curve-radius", String(next));
    } catch {
      /* The chart filter still works when storage is unavailable. */
    }
  }
  const [zoom, setZoom] = useState<TimeRange | undefined>(
    sharedView?.view === "runs" ? sharedView.zoom : undefined,
  );
  const [sweepOnly, setSweepOnly] = useState(
    sharedView?.view === "runs" ? sharedView.sweepOnly : false,
  );
  const [pinnedRunPoint, setPinnedRunPoint] = useState<PinnedPoint | undefined>(
    sharedView?.view === "runs" ? sharedView.point : undefined,
  );
  const [fullscreen, setFullscreen] = useChartFullscreen();
  function toggleSweepOnly(active: boolean) {
    setSweepOnly(active);
    setZoom(undefined);
  }

  const [visibleColumns, setVisibleColumns] = useState<Key[]>(initialColumns);
  const [fieldMenu, setFieldMenu] = useState(false);
  const [comparisonHeight, setComparisonHeight] = useState(
    initialComparisonHeight,
  );
  const [workspaceHeight, setWorkspaceHeight] = useState(0);
  const fieldMenuRef = useRef<HTMLDivElement>(null);
  const workspaceRef = useRef<HTMLDivElement>(null);
  const clearSelectionRef = useRef<HTMLInputElement>(null);
  const previousRunIdsRef = useRef<string | undefined>(undefined);
  const demo = ready && !entries.length;
  const data = demo ? examples : entries;

  const rows = useMemo(
    () =>
      libraryRows(data, demo).map((e) => {
        const summary = summarizeRun(e);
        return {
          ...e,
          peak: summary.thrustG?.toFixed(1),
          amps: summary.current?.toFixed(1),
          watts: summary.power?.toFixed(1),
          eff: summary.efficiency?.toFixed(1),
        };
      }),
    [data, demo],
  );
  const selected = ids.flatMap((id) => rows.filter((e) => e.id === id));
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
  const visible = rows.filter(
    (e) =>
      matches(e, filters) &&
      keys
        .map((k) => (k in fields ? display(e, k as keyof typeof fields) : e[k]))
        .join(" ")
        .toLowerCase()
        .includes(filter.toLowerCase()),
  );
  if (sort)
    visible.sort(
      (a, b) =>
        (sort === "prop" || sort === "pitch"
          ? comparisonValue(a, sort)! - comparisonValue(b, sort)!
          : !isNaN(Number(a[sort])) && !isNaN(Number(b[sort]))
            ? Number(a[sort]) - Number(b[sort])
            : String(a[sort] ?? "").localeCompare(
                String(b[sort] ?? ""),
                undefined,
                { numeric: true, sensitivity: "base" },
              )) * direction,
    );
  async function perform(fn: () => Promise<void>) {
    warn("");
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      warn((e as Error).message);
      window.scrollTo(0, 0);
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void perform(async () => {
      const db = await library();
      const local: Entry[] = (await db.getAll("entries")).map(restore);
      const items = local.filter((e) => !e.layers);
      const chartList = [...local.filter((e) => e.layers), ...communityCharts];
      setCharts(chartList);
      const preferredCharts = defaultChartComparison.filter((id) =>
        chartList.some((e) => e.id === id),
      );
      const fallbackCharts = [...chartList]
        .sort(
          (a, b) =>
            Date.parse(b.submittedAt ?? "") - Date.parse(a.submittedAt ?? ""),
        )
        .map((e) => e.id)
        .filter((id) => !preferredCharts.includes(id));
      const nextCharts =
        sharedView?.view === "charts"
          ? sharedView.ids
              .filter((id) => chartList.some((entry) => entry.id === id))
              .slice(0, MAX_CHART_COMPARISON)
          : [...preferredCharts, ...fallbackCharts].slice(
              0,
              MAX_CHART_COMPARISON,
            );
      selectCharts(nextCharts);
      if (!nextCharts.length) setChartPoint(undefined);
      db.close();
      items.push(...community);
      setEntries(items);
      const available = (items.length ? items : examples).map((e) => e.id);
      const preferred = defaultComparison.filter((id) =>
        available.includes(id),
      );
      const nextRuns =
        sharedView?.view === "runs"
          ? sharedView.ids.filter((id) => available.includes(id)).slice(0, 3)
          : [...new Set([...preferred, ...available])].slice(0, 2);
      select(nextRuns);
      if (!nextRuns.length) setPinnedRunPoint(undefined);
      loaded(true);
    });
  }, []);
  useEffect(() => {
    if (!fieldMenu) return;
    const close = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (
        !fieldMenuRef.current?.contains(target) &&
        !target?.closest?.("#run-fields")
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
  }, [ids.length, chartsTab, adding]);
  useEffect(() => {
    if (!ready) return;
    const key = ids.join("\u0000");
    if (previousRunIdsRef.current === undefined) {
      previousRunIdsRef.current = key;
      return;
    }
    if (previousRunIdsRef.current !== key) {
      previousRunIdsRef.current = key;
      setPinnedRunPoint(undefined);
    }
  }, [ids, ready]);
  useEffect(() => {
    if (adding) return;
    const node = workspaceRef.current;
    if (!node) return;
    const update = () =>
      setWorkspaceHeight(Math.round(node.getBoundingClientRect().height));
    update();
    const observer = new ResizeObserver(update);
    observer.observe(node);
    return () => observer.disconnect();
  }, [adding, ready, chartsTab]);
  function setColumns(next: Key[]) {
    const ordered = keys.filter((key) => next.includes(key));
    setVisibleColumns(ordered);
    try {
      localStorage.setItem(COLUMNS_KEY, JSON.stringify(ordered));
    } catch {
      /* The chooser still works when storage is unavailable. */
    }
  }
  function toggleColumn(key: Key) {
    setColumns(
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
  function createRunShareLink() {
    return shareUrl(
      {
        view: "runs",
        ids,
        metrics,
        sweepOnly,
        smooth,
        zoom,
        point: pinnedRunPoint,
      },
      window.location.href,
    );
  }
  function navigate(
    next: boolean,
    item: Entry | null = null,
    chartsMode = chartsTab,
  ) {
    setChartsTab(chartsMode);
    add(next);
    edit(item);
    setQueue([]);
    warn("");
    list(null);
    setLocalCharts([]);
    window.scrollTo(0, 0);
  }
  async function findLocal() {
    const [recordings, sweeps] = await Promise.all([
      browserRuns(entries),
      findCharts(),
    ]);
    list(recordings);
    setLocalCharts(sweeps);
  }
  async function files(input: File[]) {
    const logs = [];
    for (const file of input) {
      try {
        logs.push(parseImport(await file.text(), file.name));
      } catch (e) {
        throw Error(file.name + " · " + (e as Error).message);
      }
    }
    if (logs.length) {
      edit(logs[0]);
      setQueue(logs.slice(1));
    }
  }
  useEffect(() => {
    if (draft) window.scrollTo(0, 0);
  }, [draft]);
  async function save(form: FormData) {
    if (!draft) return;
    const setup = readSetup(form, setups);
    const entry = {
      ...draft,
      ...setup,
      id: draft.id ?? crypto.randomUUID(),
      name: String(form.get("name")).trim(),
      esc: setup.esc.trim(),
      submittedAt:
        typeof draft.submittedAt === "string" &&
        !Number.isNaN(Date.parse(draft.submittedAt))
          ? draft.submittedAt
          : new Date().toISOString(),
    };
    if (!entry.name || !entry.esc) throw Error("Enter a run name and ESC.");
    const db = await library();
    await db.put("entries", entry);
    db.close();
    if (entry.layers) {
      setCharts([entry, ...charts.filter((e) => e.id !== entry.id)]);
      if (!draft.id) selectCharts([entry.id]);
    } else {
      setEntries([entry, ...entries.filter((e) => e.id !== entry.id)]);
      if (!draft.id) {
        select([entry.id, ...(demo ? [] : ids)].slice(0, 3));
        search("");
        change({});
      }
    }
    if (queue.length) {
      edit({ ...setup, notes: "", ...queue[0] });
      setQueue(queue.slice(1));
    } else navigate(false, null, !!entry.layers);
  }
  async function renameChart(entry: Entry) {
    const db = await library();
    try {
      await db.put("entries", entry);
    } finally {
      db.close();
    }
    setCharts((current) => current.map((e) => (e.id === entry.id ? entry : e)));
  }
  async function deleteChart(row: LibraryRow) {
    if (isCommunity(row.entry)) return;
    const message = row.publishedCopy
      ? "Delete the local copy of “" +
        row.entry.name +
        "”? The community chart will remain available." +
        (row.edited ? " Local edits will be lost." : "")
      : "Delete “" + row.entry.name + "” from CrowdBench on this device?";
    if (!confirm(message)) return;
    const db = await library();
    try {
      await db.delete("entries", row.id);
    } finally {
      db.close();
    }
    setCharts((current) => current.filter((e) => e.id !== row.id));
    selectCharts((ids) => ids.filter((id) => id !== row.id));
  }
  async function remove(row: LibraryRow) {
    const e = row.entry;
    if (isCommunity(e) || demo) return;
    const message = row.publishedCopy
      ? "Delete the local copy of “" +
        e.name +
        "”? The community run will remain available." +
        (row.edited ? " Local edits will be lost." : "")
      : "Delete “" + e.name + "” from CrowdBench on this device?";
    if (!confirm(message)) return;
    const db = await library();
    await db.delete("entries", e.id);
    db.close();
    setEntries(entries.filter((x) => x !== e));
    select(
      entries.length === 1
        ? ["0", "1"]
        : [
            ...new Set(
              ids.flatMap((id) =>
                id !== e.id
                  ? [id]
                  : row.publishedCopy
                    ? [row.publishedCopy.id]
                    : [],
              ),
            ),
          ],
    );
  }
  return (
    <div className="app-shell" data-theme={light ? "light" : "dark"}>
      {review && <Review entry={review} close={() => submit(null)} />}
      <aside className={"sidebar" + (mini ? " collapsed" : "")}>
        <div className="sidebar-head">
          <a className="brand" href="./">
            <img
              className="brand-wordmark"
              alt="CrowdBench"
              src={
                "brand/crowdbench-" +
                (mini ? "icon" : "wordmark" + (light ? "-light" : "")) +
                ".svg"
              }
            />
          </a>
          <button
            className="icon sidebar-toggle"
            aria-label="Toggle sidebar"
            onClick={() => {
              localStorage.setItem("sidebar-collapsed", String(!mini));
              collapse(!mini);
            }}
          >
            {mini ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
        <nav>
          <button
            title="Run library"
            className={!chartsTab && !adding ? "nav-active" : ""}
            disabled={busy}
            onClick={() => navigate(false, null, false)}
          >
            <Activity size={17} />
            <span className="nav-label">Run library</span>
            <span className="count">{entries.length}</span>
          </button>
          <button
            title="3D charts"
            className={chartsTab && !adding ? "nav-active" : ""}
            disabled={busy}
            onClick={() => navigate(false, null, true)}
          >
            <Box size={17} />
            <span className="nav-label">3D charts</span>
            <span className="count">{charts.length}</span>
          </button>
          <button
            title="Import runs"
            className={adding ? "nav-active" : ""}
            disabled={busy}
            onClick={() => navigate(true)}
          >
            <Upload size={17} />
            <span className="nav-label">Import runs</span>
          </button>
        </nav>
        <footer className="sidebar-footer">
          <a
            className="companion-link"
            href="https://fractalengineer.github.io/Betabench/"
            target="_blank"
            rel="noreferrer"
            aria-label="Make your own runs on BetaBench (opens in a new tab)"
            title="Make your own runs on BetaBench (opens in a new tab)"
          >
            <span>Make your own runs on</span>
            <img
              src={`${import.meta.env.BASE_URL}brand/betabench-${mini ? "icon" : light ? "wordmark-light" : "wordmark"}.svg`}
              alt="BetaBench"
            />
          </a>
          <div className="sidebar-footer-actions">
            <a
              className="source-link"
              title="View source on GitHub"
              href="https://github.com/FractalEngineer/CrowdBench"
            >
              <Github size={19} />
            </a>
            <button
              type="button"
              className="icon theme-toggle"
              aria-label="Switch theme"
              title="Switch theme"
              onClick={() => {
                localStorage.theme = light ? "dark" : "light";
                theme(!light);
              }}
            >
              {light ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </footer>
      </aside>
      <main>
        <div className="content">
          {error && <div role="alert">{error}</div>}
          {adding ? (
            draft ? (
              <form
                className="panel"
                key={queue.length}
                onSubmit={(e) => {
                  e.preventDefault();
                  const form = new FormData(e.currentTarget);
                  void perform(() => save(form));
                }}
              >
                <div className="section-heading">
                  <h2>Test setup</h2>
                  <span>
                    {measurementCount(draft)} samples ·{" "}
                    {(draft.samples.at(-1)!.t / 1000).toFixed(2)} s
                  </span>
                </div>
                <p>{draft.info}</p>
                {draft.layers && (
                  <ChartPlot
                    entries={[draft]}
                    theme={light ? "light" : "dark"}
                    smooth={smooth}
                    onSmoothChange={changeSmoothing}
                  />
                )}
                <SetupFields draft={draft} entries={setups} />
                <div className="actions">
                  <button disabled={busy} className="primary">
                    {queue.length
                      ? "Save and continue (" + queue.length + " left)"
                      : draft.layers
                        ? "Save chart"
                        : "Save run"}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => navigate(false)}
                  >
                    Cancel
                  </button>
                </div>
              </form>
            ) : (
              <>
                <section
                  className="panel drop"
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault();
                    const input = Array.from(e.dataTransfer.files);
                    if (!busy) void perform(() => files(input));
                  }}
                >
                  <FileUp size={32} />
                  <h2>Drop runs or 3D charts here</h2>
                  <p>
                    Choose CSV or JSON runs and 3D chart JSON files together.
                    Review each setup before saving.
                  </p>
                  <button
                    disabled={busy}
                    className="primary"
                    onClick={() => document.getElementById("files")?.click()}
                  >
                    Choose files
                  </button>
                  <input
                    hidden
                    id="files"
                    type="file"
                    multiple
                    accept=".csv,.json"
                    onChange={(e) => {
                      const input = Array.from(e.target.files ?? []);
                      e.target.value = "";
                      if (input.length) void perform(() => files(input));
                    }}
                  />
                </section>
                <section className="panel">
                  <div className="section-heading">
                    <Database size={17} />
                    <h2>BetaBench history</h2>
                    <button disabled={busy} onClick={() => perform(findLocal)}>
                      Find local runs and charts
                    </button>
                  </div>
                  <p>
                    Copy runs and 3D charts from{" "}
                    <a href="/Betabench/" target="_blank">
                      BetaBench
                    </a>{" "}
                    in this browser profile. Originals stay unchanged.
                  </p>
                  {runs?.length === 0 && !localCharts.length && (
                    <p>
                      No saved runs or charts found. Open this site in the
                      Chrome profile you recorded with or upload an export.
                    </p>
                  )}
                  {localCharts.length > 0 && <h3>3D charts</h3>}
                  {localCharts.map((c) => (
                    <div className="local" key={c.id}>
                      <div>
                        <strong>{c.name}</strong>
                        {c.description && <p>{c.description}</p>}
                      </div>
                      <button
                        disabled={busy}
                        onClick={() =>
                          void perform(async () => edit(await readChart(c)))
                        }
                      >
                        Use chart
                      </button>
                    </div>
                  ))}
                  {!!runs?.length && <h3>Runs</h3>}
                  {runs?.map((r) => (
                    <div className="local" key={r.id}>
                      <div>
                        {r.notes || r.profile.name}{" "}
                        {r.inLibrary && (
                          <strong className="marker">In library</strong>
                        )}
                        <p>
                          {new Date(r.startedAt).toLocaleString()} · {r.state} ·{" "}
                          {r.sampleCount ?? r.samples.length} samples
                        </p>
                      </div>
                      <button
                        disabled={busy}
                        onClick={() =>
                          perform(async () => edit(await readRun(r.id)))
                        }
                      >
                        {r.inLibrary ? "Import again" : "Use run"}
                      </button>
                    </div>
                  ))}
                </section>
              </>
            )
          ) : chartsTab ? (
            <ChartLibrary
              entries={charts}
              ids={chartIds}
              select={selectCharts}
              theme={light ? "light" : "dark"}
              view={chartView.current}
              sweepOnly={chartSweepOnly}
              onSweepOnlyChange={setChartSweepOnly}
              smooth={smooth}
              onSmoothChange={changeSmoothing}
              selectedPoint={chartPoint}
              onSelectedPointChange={setChartPoint}
              busy={busy}
              perform={perform}
              rename={renameChart}
              remove={deleteChart}
              edit={(item) => navigate(true, item, true)}
              publish={submit}
            />
          ) : (
            <>
              {demo && (
                <div className="panel connection">
                  <Database size={18} />
                  <div className="connection-details">
                    <strong>Example runs</strong>
                    <span>
                      These simulated traces will disappear when you save your
                      first run.
                    </span>
                  </div>
                  <button
                    onClick={() => {
                      navigate(true);
                      void perform(findLocal);
                    }}
                  >
                    Find local runs and charts
                  </button>
                </div>
              )}
              <div
                className="workspace"
                ref={workspaceRef}
                style={workspaceStyle}
              >
                <section
                  className={
                    "panel comparison-panel" +
                    (fullscreen ? " chart-fullscreen" : "")
                  }
                >
                  <div className="section-heading">
                    <h2>Run review and comparison</h2>
                    <ChartSweepButton
                      active={sweepOnly}
                      onChange={toggleSweepOnly}
                    />
                    <ChartFullscreenButton
                      active={fullscreen}
                      disabled={selected.length === 0}
                      onChange={setFullscreen}
                    />
                    <ChartShareButton createLink={createRunShareLink} />
                  </div>
                  {selected.length ? (
                    <>
                      <MetricSelector
                        selected={metrics}
                        onChange={show}
                        unit="g"
                        showMotorTelemetry={selected.some(
                          (e) => e.motors.length > 0,
                        )}
                        smooth={smooth}
                        onSmoothChange={changeSmoothing}
                        zoomed={!!zoom || sweepOnly}
                        onResetZoom={() => {
                          setZoom(undefined);
                          setSweepOnly(false);
                        }}
                      />
                      {metrics.some((k) =>
                        selected.some((e) =>
                          e.samples.some((s) =>
                            k === "efficiency"
                              ? s.thrustG != null && !!s.power
                              : k === "escTemp"
                                ? s.escTemperature?.length
                                : s[k] != null,
                          ),
                        ),
                      ) ? (
                        <MeasurementsChart
                          series={selected.map((e) => ({
                            ...e,
                            notes: undefined,
                            name: e.source + " · " + e.name,
                          }))}
                          selected={metrics}
                          unit="g"
                          smooth={smooth}
                          zoom={zoom}
                          onZoomChange={setZoom}
                          sweepOnly={sweepOnly}
                          initialPinnedPoint={pinnedRunPoint}
                          onPinnedPointChange={setPinnedRunPoint}
                        />
                      ) : (
                        <p className="comparison-message">
                          Choose a measurement recorded in these runs.
                        </p>
                      )}
                      <div className="actions legend">
                        {selected.map((e, i) => (
                          <button
                            key={e.id}
                            title="Remove from comparison"
                            onClick={() =>
                              select(ids.filter((x) => x !== e.id))
                            }
                          >
                            <svg width="25" height="8">
                              <path
                                d="M0 4H25"
                                stroke="currentColor"
                                strokeWidth="2"
                                strokeDasharray={chartPattern(i).dash}
                              />
                            </svg>
                            #{i + 1} {e.source} · {e.name}
                            <X size={13} />
                          </button>
                        ))}
                      </div>
                    </>
                  ) : (
                    <p className="comparison-message">
                      Select up to three runs below to compare their
                      measurements.
                    </p>
                  )}
                </section>
                <div
                  className="pane-resizer"
                  role="separator"
                  aria-label="Resize run comparison and test runs"
                  aria-orientation="horizontal"
                  aria-valuemin={MIN_COMPARISON_HEIGHT}
                  aria-valuemax={maxComparisonHeight}
                  aria-valuenow={shownComparisonHeight}
                  tabIndex={0}
                  title="Drag to resize. Double-click to reset."
                  onPointerDown={startComparisonResize}
                  onKeyDown={comparisonResizeKey}
                  onDoubleClick={() =>
                    resizeComparison(DEFAULT_COMPARISON_HEIGHT)
                  }
                >
                  <GripHorizontal size={12} />
                </div>
                <section className="panel runs-panel">
                  <div className="section-heading runs-heading">
                    <h2>Test runs</h2>
                    <span className="selection-count">
                      {selected.length} of 3 selected
                    </span>
                    <div className="table-tools">
                      <div className="field-picker" ref={fieldMenuRef}>
                        <button
                          className="table-tool-button"
                          aria-expanded={fieldMenu}
                          aria-controls="run-fields"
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
                      {(activeCount > 0 || filter) && (
                        <>
                          <small>
                            {visible.length} of {data.length} runs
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
                        placeholder="Search runs or hardware"
                        value={filter}
                        onChange={(e) => search(e.target.value)}
                      />
                    </div>
                  </div>
                  {fieldMenu && (
                    <div
                      className="field-menu"
                      id="run-fields"
                      role="group"
                      aria-label="Visible fields"
                    >
                      <div className="field-menu-head">
                        <strong>Visible fields</strong>
                        <button type="button" onClick={() => setColumns(keys)}>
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
                    <FilterPanel
                      data={rows}
                      filters={filters}
                      change={change}
                    />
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
                              aria-label="Clear selected runs"
                              title="Clear the run selection"
                              disabled={!ids.length}
                              checked={ids.length > 0}
                              onChange={() => select([])}
                            />
                          </th>
                          {visibleColumns.map((k) => (
                            <th key={k}>
                              <button
                                onClick={() => {
                                  reverse(sort === k ? -direction : 1);
                                  order(k);
                                }}
                              >
                                {columns[k]}
                                {sort === k ? (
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
                        {visible.map((e) => (
                          <tr
                            key={e.id}
                            className={ids.includes(e.id) ? "picked" : ""}
                          >
                            <td>
                              <input
                                type="checkbox"
                                aria-label={
                                  "Compare " + e.source + " " + e.name
                                }
                                checked={ids.includes(e.id)}
                                disabled={
                                  ids.length === 3 && !ids.includes(e.id)
                                }
                                onChange={() =>
                                  select(
                                    ids.includes(e.id)
                                      ? ids.filter((x) => x !== e.id)
                                      : [...ids, e.id],
                                  )
                                }
                              />
                            </td>
                            {visibleColumns.map((k) => (
                              <td key={k}>
                                {k === "source" ? (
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
                                      title="Open the published recording on GitHub"
                                    >
                                      <Globe size={14} />
                                      Community ↗
                                    </a>
                                  ) : (
                                    <span className="origin">
                                      <HardDrive size={14} />
                                      {e.source}
                                    </span>
                                  )
                                ) : k === "status" ? (
                                  demo ? (
                                    "—"
                                  ) : isCommunity(e) ? (
                                    <span className="public-status">
                                      <Check size={14} />
                                      Published
                                    </span>
                                  ) : (
                                    <button
                                      className={
                                        "publication " +
                                        (e.publishedCopy
                                          ? "published"
                                          : "unpublished")
                                      }
                                      disabled={busy}
                                      title={
                                        e.publishedCopy
                                          ? "Delete local copy only"
                                          : "Review and submit this run"
                                      }
                                      aria-label={
                                        e.publishedCopy
                                          ? "Published · Delete local copy"
                                          : "Unpublished · Submit for review"
                                      }
                                      onClick={() =>
                                        e.publishedCopy
                                          ? perform(() => remove(e))
                                          : submit(e.entry)
                                      }
                                    >
                                      <span className="state">{e.status}</span>
                                      <span className="action">
                                        {e.publishedCopy ? (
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
                                ) : k === "name" ? (
                                  <div className="actions" title={e.info}>
                                    <span className="run-title" title={e.name}>
                                      {e.name}
                                    </span>
                                    {e.edited && (
                                      <small
                                        className="marker"
                                        title="This local setup differs from the published run"
                                      >
                                        Local edits
                                      </small>
                                    )}
                                    {e.source === "Local" && (
                                      <>
                                        <button
                                          title="Edit setup"
                                          onClick={() =>
                                            navigate(true, e.entry)
                                          }
                                        >
                                          <Pencil size={14} />
                                        </button>
                                        <button
                                          title="Download JSON"
                                          onClick={() => download(e.entry)}
                                        >
                                          <Download size={14} />
                                        </button>
                                        {!e.publishedCopy && (
                                          <button
                                            title="Delete local run"
                                            onClick={() =>
                                              perform(() => remove(e))
                                            }
                                          >
                                            <Trash2 size={14} />
                                          </button>
                                        )}
                                      </>
                                    )}
                                  </div>
                                ) : k === "submittedAt" ? (
                                  e.submittedAt ? (
                                    new Date(e.submittedAt).toLocaleDateString()
                                  ) : (
                                    "—"
                                  )
                                ) : k in fields ? (
                                  display(e, k as keyof typeof fields)
                                ) : (
                                  e[k] || "—"
                                )}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                  {!visible.length && <p>No matching runs.</p>}
                </section>
              </div>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
