import { useMemo, useRef, useState, useEffect } from "react";
import { Download, Globe } from "lucide-react";
import { Viewer, type SavedView } from "./SweepViewer";
import { prepareSweep } from "./sweep";
import { ChartTitle } from "./ChartTitle";
import { isCommunity, libraryRows, type LibraryRow } from "./library";
import type { Entry, Log } from "./types";
import { repo, recordFor } from "./community";
import { stator } from "./Setup";

type ChartLog = Log & { id?: string };
export function ChartPlot({
  entries,
  theme,
  view,
}: {
  entries: ChartLog[];
  theme: string;
  view?: SavedView;
}) {
  const local = useRef<SavedView>({ name: "Orbit" });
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
}) {
  const [query, search] = useState("");
  const [deleting, setDeleting] = useState<string>();
  const rows = useMemo(() => libraryRows(entries), [entries]);
  const selected = useMemo(
    () => ids.flatMap((id) => entries.filter((e) => e.id === id)),
    [ids, entries],
  );
  const visible = rows.filter((row) =>
    [
      row.name,
      row.source,
      row.status,
      row.motorBrand,
      row.motor,
      row.propBrand,
      row.propeller,
      row.esc,
      row.notes,
      row.submittedBy,
    ]
      .join(" ")
      .toLowerCase()
      .includes(query.trim().toLowerCase()),
  );
  const all = visible.length > 0 && visible.every((r) => ids.includes(r.id));
  const master = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (master.current)
      master.current.indeterminate =
        !all && visible.some((r) => ids.includes(r.id));
  }, [visible, ids, all]);
  return (
    <section className="panel charts-panel">
      <div className="section-heading">
        <h2>Chart comparison</h2>
        <span>{selected.length} selected</span>
      </div>
      {selected.length ? (
        <ChartPlot entries={selected} theme={theme} view={view} />
      ) : (
        <div className="chart-placeholder">
          {entries.length
            ? "Select charts below to compare them."
            : "Import a 3D chart to get started."}
        </div>
      )}
      <div className="section-heading chart-tools">
        <label className="check">
          <input
            type="checkbox"
            ref={master}
            aria-label="Select all visible charts"
            checked={all}
            disabled={!visible.length}
            onChange={() =>
              select(
                all
                  ? ids.filter((id) => !visible.some((r) => r.id === id))
                  : [...new Set([...ids, ...visible.map((r) => r.id)])],
              )
            }
          />
          {all ? "Unselect all" : "Select all"} ({visible.length})
        </label>
        <input
          type="search"
          aria-label="Search charts"
          placeholder="Search charts and hardware"
          value={query}
          onChange={(e) => search(e.target.value)}
        />
      </div>
      {visible.map((row) => {
        const e = row.entry;
        const index = ids.indexOf(e.id);
        const selected = index >= 0;
        const remote = isCommunity(e);
        return (
          <article
            className={"chart-row" + (selected ? " selected" : "")}
            key={e.id}
          >
            <input
              type="checkbox"
              aria-label={"Compare " + e.name}
              checked={selected}
              onChange={() =>
                select(
                  selected ? ids.filter((id) => id !== e.id) : [...ids, e.id],
                )
              }
            />
            <div>
              <strong>
                {selected && "#" + (index + 1) + " "}
                <ChartTitle
                  name={e.name}
                  disabled={busy}
                  onSave={
                    remote
                      ? undefined
                      : (name) => void perform(() => rename({ ...e, name }))
                  }
                />
              </strong>
              <p>
                {row.source} · {row.status}
                {row.edited ? " · Edited locally" : ""} · {e.info}{" "}
                {row.submittedBy && " · @" + row.submittedBy}
              </p>
              <details>
                <summary>
                  {e.motorBrand} {e.motor} {stator(e)} · {e.kv} KV ·{" "}
                  {e.propBrand} {e.propeller} · {e.cells}S
                </summary>
                <p>
                  {e.prop} {e.propUnit} × {e.pitch} {e.pitchUnit} ·{" "}
                  {e.motorConnection} · ESC {e.escBrand} {e.esc} {e.escFirmware}{" "}
                  · FC {e.fcBrand} {e.fc} {e.fcFirmware} · {e.loadCell}
                </p>
                <p>{e.notes}</p>
              </details>
            </div>
            <div className="actions">
              <button onClick={() => download(e)}>
                <Download size={14} /> JSON
              </button>
              {row.publishedCopy ? (
                <a
                  href={
                    repo +
                    "/blob/main/runs/" +
                    row.publishedCopy.id.slice(7) +
                    ".json"
                  }
                  target="_blank"
                  rel="noreferrer"
                >
                  GitHub ↗
                </a>
              ) : (
                <button disabled={busy} onClick={() => publish(e)}>
                  <Globe size={14} /> Publish
                </button>
              )}
              {!remote && (
                <>
                  <button disabled={busy} onClick={() => edit(e)}>
                    Edit setup
                  </button>
                  {deleting === e.id ? (
                    <>
                      <button
                        disabled={busy}
                        onClick={() => void perform(() => remove(row))}
                      >
                        Confirm delete chart
                      </button>
                      <button onClick={() => setDeleting(undefined)}>
                        Cancel
                      </button>
                    </>
                  ) : (
                    <button disabled={busy} onClick={() => setDeleting(e.id)}>
                      Delete chart
                    </button>
                  )}
                </>
              )}
            </div>
          </article>
        );
      })}
    </section>
  );
}
