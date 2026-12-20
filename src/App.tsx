import { useEffect, useState, useMemo } from "react";
import {
  Activity,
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
  FileUp,
  X,
} from "lucide-react";
import {
  MeasurementsChart,
  MetricSelector,
  chartPattern,
  type Metric,
} from "./MeasurementsChart";
import {
  library,
  browserRuns,
  readRun,
  parse,
  examples,
  type Entry,
  type Setup,
  type Log,
} from "./types";

const fields = {
  diameter: "Stator Ø (mm)",
  height: "Height (mm)",
  kv: "KV",
  prop: "Prop Ø (in)",
  pitch: "Pitch (in)",
  cells: "Voltage",
  esc: "ESC",
  aio: "AIO FC",
  motor: "Motor model",
  propeller: "Prop model",
  notes: "Notes",
};
const columns = {
  name: "Run",
  ...fields,
  peak: "Peak thrust (g)",
  amps: "Peak (A)",
  watts: "Peak (W)",
};
type Key = keyof typeof columns;
const keys = Object.keys(columns) as Key[];
function peak(log: Log, key: "thrustG" | "current" | "power") {
  return log.samples
    .reduce<number | undefined>(
      (v, s) => (s[key] == null ? v : Math.max(v ?? -Infinity, s[key])),
      undefined,
    )
    ?.toFixed(1);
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
  const [light, theme] = useState(localStorage.theme === "light"),
    [mini, collapse] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]),
    [ids, select] = useState<string[]>([]),
    [ready, loaded] = useState(false);
  const [adding, add] = useState(false),
    [draft, edit] = useState<(Log & Partial<Entry>) | null>(null),
    [queue, setQueue] = useState<Log[]>([]);
  const [runs, list] = useState<any[] | null>(null),
    [error, warn] = useState(""),
    [busy, setBusy] = useState(false);
  const [filter, search] = useState(""),
    [sort, order] = useState<Key | null>(null),
    [direction, reverse] = useState(1);
  const [metrics, show] = useState<Metric[]>(["throttle", "thrustG"]);
  const demo = ready && !entries.length;
  const data = demo ? examples : entries;
  const selected = ids.flatMap((id) => data.filter((e) => e.id === id));
  const rows = useMemo(
    () =>
      data.map((e) => ({
        ...e,
        peak: peak(e, "thrustG"),
        amps: peak(e, "current"),
        watts: peak(e, "power"),
      })),
    [data],
  );
  const visible = rows.filter((e) =>
    keys
      .map((k) => (k === "cells" ? e.cells + "S" : e[k]))
      .join(" ")
      .toLowerCase()
      .includes(filter.toLowerCase()),
  );
  if (sort)
    visible.sort(
      (a, b) =>
        (!isNaN(Number(a[sort])) && !isNaN(Number(b[sort]))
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
    } finally {
      setBusy(false);
    }
  }
  useEffect(() => {
    void perform(async () => {
      const db = await library();
      const items: Entry[] = await db.getAll("entries");
      db.close();
      setEntries(items);
      const saved = localStorage
        .getItem("crowdbench-selection")
        ?.split(",")
        .filter((id) => items.some((e) => e.id === id));
      select(
        items.length
          ? (saved?.slice(0, 3) ?? items.slice(0, 2).map((e) => e.id))
          : ["0", "1"],
      );
      loaded(true);
    });
  }, []);
  useEffect(() => {
    if (ready && !demo)
      localStorage.setItem("crowdbench-selection", ids.join(","));
  }, [ready, demo, ids]);
  function navigate(next: boolean, item: Entry | null = null) {
    add(next);
    edit(item);
    setQueue([]);
    warn("");
    list(null);
    window.scrollTo(0, 0);
  }
  async function files(input: FileList | File[]) {
    const logs = [];
    for (const file of input) {
      try {
        const text = await file.text(),
          log = parse(text, file.name);
        if (text.trimStart().startsWith("{")) {
          const raw = JSON.parse(text);
          if (raw.id && raw.cells && raw.esc)
            Object.assign(
              log,
              Object.fromEntries(
                Object.keys(fields).map((k) => [k, String(raw[k] ?? "")]),
              ),
              { info: String(raw.info ?? "") },
            );
        }
        logs.push(log);
      } catch (e) {
        throw Error(file.name + " · " + (e as Error).message);
      }
    }
    if (logs.length) {
      edit(logs[0]);
      setQueue(logs.slice(1));
    }
  }
  async function save(form: FormData) {
    if (!draft) return;
    const setup = Object.fromEntries(form) as unknown as Setup;
    for (const k of [
      "diameter",
      "height",
      "kv",
      "prop",
      "pitch",
      "cells",
    ] as const)
      setup[k] = Number(setup[k]);
    const entry = {
      ...draft,
      ...setup,
      id: draft.id ?? crypto.randomUUID(),
      name: String(form.get("name")).trim(),
      esc: setup.esc.trim(),
    };
    if (!entry.name || !entry.esc) throw Error("Enter a run name and ESC.");
    const db = await library();
    await db.put("entries", entry);
    db.close();
    setEntries([entry, ...entries.filter((e) => e.id !== entry.id)]);
    if (!draft.id) {
      select([entry.id, ...(demo ? [] : ids)].slice(0, 3));
      search("");
    }
    if (queue.length) {
      edit({ ...setup, ...queue[0] });
      setQueue(queue.slice(1));
    } else navigate(false);
  }
  async function remove(e: Entry) {
    if (!confirm("Delete “" + e.name + "” from CrowdBench on this device?"))
      return;
    const db = await library();
    await db.delete("entries", e.id);
    db.close();
    setEntries(entries.filter((x) => x !== e));
    select(entries.length === 1 ? ["0", "1"] : ids.filter((id) => id !== e.id));
  }
  return (
    <div className="app-shell" data-theme={light ? "light" : "dark"}>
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
            onClick={() => collapse(!mini)}
          >
            {mini ? <PanelLeftOpen size={17} /> : <PanelLeftClose size={17} />}
          </button>
        </div>
        <nav>
          <button
            title="Run library"
            className={!adding ? "nav-active" : ""}
            disabled={busy}
            onClick={() => navigate(false)}
          >
            <Activity size={17} />
            <span className="nav-label">Run library</span>
            <span className="count">{entries.length}</span>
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
        <a
          className="source-link"
          title="View source on GitHub"
          href="https://github.com/FractalEngineer/CrowdBench"
        >
          <Github size={19} />
        </a>
      </aside>
      <main>
        <header className="topbar">
          <h1>
            {adding
              ? draft?.id
                ? "Edit setup"
                : "Import runs"
              : "Run library"}
          </h1>
          <div className="actions">
            {!adding && (
              <button
                disabled={busy}
                className="primary"
                onClick={() => navigate(true)}
              >
                <Upload size={16} />
                Import runs
              </button>
            )}
            <button
              className="icon"
              aria-label="Switch theme"
              onClick={() => {
                localStorage.theme = light ? "dark" : "light";
                theme(!light);
              }}
            >
              {light ? <Moon size={17} /> : <Sun size={17} />}
            </button>
          </div>
        </header>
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
                    {draft.samples.length} samples ·{" "}
                    {(draft.samples.at(-1)!.t / 1000).toFixed(2)} s
                  </span>
                </div>
                <p>{draft.info}</p>
                {!draft.id && entries.length > 0 && (
                  <label className="reuse">
                    Reuse setup
                    <select
                      defaultValue=""
                      onChange={(e) => {
                        const source = entries.find(
                          (item) => item.id === e.target.value,
                        );
                        const form = e.target.form;
                        if (!source || !form) return;
                        for (const key of Object.keys(
                          fields,
                        ) as (keyof Setup)[]) {
                          const control = form.elements.namedItem(key);
                          if (
                            key !== "notes" &&
                            (control instanceof HTMLInputElement ||
                              control instanceof HTMLSelectElement)
                          )
                            control.value = String(source[key]);
                        }
                      }}
                    >
                      <option value="" disabled>
                        Choose a saved run
                      </option>
                      {entries.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.name} · {item.kv} KV · {item.cells}S
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                <div className="fields">
                  <label>
                    Run name
                    <input required name="name" defaultValue={draft.name} />
                  </label>
                  {(Object.keys(fields) as (keyof Setup)[]).map((k) => (
                    <label key={k}>
                      {fields[k]}
                      {["aio", "motor", "propeller", "notes"].includes(k)
                        ? " (optional)"
                        : ""}
                      {k === "cells" ? (
                        <select
                          name={k}
                          required
                          defaultValue={draft.cells ?? ""}
                        >
                          <option value="">Select pack</option>
                          {Array.from({ length: 12 }, (_, i) => (
                            <option key={i} value={i + 1}>
                              {i + 1}S
                            </option>
                          ))}
                        </select>
                      ) : [
                          "esc",
                          "aio",
                          "motor",
                          "propeller",
                          "notes",
                        ].includes(k) ? (
                        <input
                          required={k === "esc"}
                          name={k}
                          defaultValue={draft[k]}
                        />
                      ) : (
                        <input
                          required
                          type="number"
                          min="0.001"
                          step="any"
                          name={k}
                          defaultValue={draft[k]}
                        />
                      )}
                    </label>
                  ))}
                </div>
                <div className="actions">
                  <button disabled={busy} className="primary">
                    {queue.length
                      ? "Save and continue (" + queue.length + " left)"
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
                    void perform(() => files(input));
                  }}
                >
                  <FileUp size={32} />
                  <h2>Drop BetaBench logs here</h2>
                  <p>
                    Choose one or more CSV or JSON files. Runs stay in this
                    browser.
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
                      const input = e.target.files;
                      if (input) void perform(() => files(input));
                    }}
                  />
                </section>
                <section className="panel">
                  <div className="section-heading">
                    <Database size={17} />
                    <h2>BetaBench history</h2>
                    <button
                      disabled={busy}
                      onClick={() =>
                        perform(async () => list(await browserRuns()))
                      }
                    >
                      Find local runs
                    </button>
                  </div>
                  <p>
                    Copy runs from{" "}
                    <a href="/Betabench/" target="_blank">
                      BetaBench
                    </a>{" "}
                    in this browser profile. Originals stay unchanged.
                  </p>
                  {runs?.length === 0 && (
                    <p>
                      No saved runs found. Open this site in the Chrome profile
                      you recorded with or upload an export.
                    </p>
                  )}
                  {runs?.map((r) => (
                    <div className="local" key={r.id}>
                      <div>
                        {r.notes || r.profile.name}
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
                        Use run
                      </button>
                    </div>
                  ))}
                </section>
              </>
            )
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
                      void perform(async () => list(await browserRuns()));
                    }}
                  >
                    Find local runs
                  </button>
                </div>
              )}
              <section className="panel">
                <div className="section-heading">
                  <h2>Run comparison</h2>
                  <span>{selected.length} of 3 selected</span>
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
                        }))}
                        selected={metrics}
                        unit="g"
                      />
                    ) : (
                      <p>Choose a measurement recorded in these runs.</p>
                    )}
                    <div className="actions legend">
                      {selected.map((e, i) => (
                        <button
                          key={e.id}
                          title="Remove from comparison"
                          onClick={() => select(ids.filter((x) => x !== e.id))}
                        >
                          <svg width="25" height="8">
                            <path
                              d="M0 4H25"
                              stroke="currentColor"
                              strokeWidth="2"
                              strokeDasharray={chartPattern(i).dash}
                            />
                          </svg>
                          #{i + 1} {e.name}
                          <X size={13} />
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <p>
                    Select up to three runs below to compare their measurements.
                  </p>
                )}
              </section>
              <section className="panel">
                <div className="section-heading">
                  <h2>Test runs</h2>
                  <input
                    type="search"
                    placeholder="Search runs or hardware"
                    value={filter}
                    onChange={(e) => search(e.target.value)}
                  />
                </div>
                <div className="scroll">
                  <table className="runs">
                    <thead>
                      <tr>
                        <th></th>
                        {keys.map((k) => (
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
                              aria-label={"Compare " + e.name}
                              checked={ids.includes(e.id)}
                              disabled={ids.length === 3 && !ids.includes(e.id)}
                              onChange={() =>
                                select(
                                  ids.includes(e.id)
                                    ? ids.filter((x) => x !== e.id)
                                    : [...ids, e.id],
                                )
                              }
                            />
                          </td>
                          {keys.map((k) => (
                            <td key={k}>
                              {k === "name" ? (
                                <div className="actions" title={e.info}>
                                  {e.name}
                                  {!demo && (
                                    <>
                                      <button
                                        title="Edit setup"
                                        onClick={() =>
                                          navigate(
                                            true,
                                            data.find(
                                              (item) => item.id === e.id,
                                            ),
                                          )
                                        }
                                      >
                                        <Pencil size={14} />
                                      </button>
                                      <button
                                        title="Download JSON"
                                        onClick={() => download(e)}
                                      >
                                        <Download size={14} />
                                      </button>
                                      <button
                                        title="Delete run"
                                        onClick={() =>
                                          perform(() =>
                                            remove(
                                              data.find((x) => x.id === e.id)!,
                                            ),
                                          )
                                        }
                                      >
                                        <Trash2 size={14} />
                                      </button>
                                    </>
                                  )}
                                </div>
                              ) : k === "cells" ? (
                                e.cells + "S"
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
            </>
          )}
        </div>
      </main>
    </div>
  );
}
