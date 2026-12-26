import { openDB } from "idb";
import { normalize, type Log, type Sample } from "./types";
import { prepareSweep, type Run } from "./sweep";

export const chartKind = "vbat-3d-v1";
export function chartLog(raw: any): Log {
  if (
    raw?.kind !== chartKind ||
    typeof raw.name !== "string" ||
    !raw.name.trim() ||
    !Array.isArray(raw.layers)
  )
    throw Error("Choose a BetaBench or CrowdBench 3D chart JSON file.");
  let simulated = raw.simulated === true;
  const layers: Run[] = raw.layers.map((r: any) => {
    if (
      !r?.profile?.points ||
      !Array.isArray(r.selected) ||
      !r.selected.every(
        (n: number) => Number.isInteger(n) && n >= 0 && n < 8,
      ) ||
      new Set(r.selected).size !== r.selected.length
    )
      throw Error("Invalid chart profile or motor selection.");
    if (r.state !== undefined && r.state !== "complete")
      throw Error("Use completed runs only.");
    simulated ||= !!(r.simulated || r.identity?.simulated);
    const log = normalize(r, raw.name);
    if (!log.profile || log.samples.at(-1)!.t <= log.samples[0].t)
      throw Error("Invalid chart layer duration.");
    log.samples.forEach((sample: Sample, index: number) => {
      const source = r.samples[index];
      if (
        source.cellCount === 0 ||
        source.batteryState === 3 ||
        source.batteryState === 4
      ) {
        sample.current = undefined;
        sample.power = undefined;
      }
    });
    return {
      name: raw.name,
      info: "",
      samples: log.samples,
      timing: log.timing,
      profile: log.profile,
      selected: r.selected,
      motors: r.selected,
    };
  });
  const rows = prepareSweep(layers);
  const description =
    rows.length +
    " runs · " +
    rows[0].voltage.toFixed(2) +
    "–" +
    rows.at(-1)!.voltage.toFixed(2) +
    " V";
  return {
    ...rows[0].run,
    layers: rows.map((r) => r.run),
    info: (simulated ? "Simulator · " : "") + description,
  };
}
export function measurementCount(log: Log) {
  return (
    log.layers?.reduce((n, r) => n + r.samples.length, 0) ?? log.samples.length
  );
}
export type LocalChart = { id: string; name: string; description?: string };
async function betaCharts() {
  return openDB("betabench-sweeps", undefined, {
    upgrade(_db, _old, _next, tx) {
      tx.abort();
    },
  });
}
export async function findCharts(): Promise<LocalChart[]> {
  if (!(await indexedDB.databases()).some((d) => d.name === "betabench-sweeps"))
    return [];
  const db = await betaCharts();
  try {
    return await db.getAll("directory");
  } finally {
    db.close();
  }
}
export async function readChart(chart: LocalChart) {
  const db = await betaCharts();
  try {
    return chartLog({
      kind: chartKind,
      name: chart.name,
      layers: await db.get("snapshots", chart.id),
    });
  } finally {
    db.close();
  }
}
