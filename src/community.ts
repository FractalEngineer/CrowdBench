import { chartKind, chartLog } from "./charts";
import { setupFields, fields, readSetup } from "./Setup";
import { normalize, type Entry } from "./types";
export const repo = "https://github.com/FractalEngineer/CrowdBench";
export function recordFor(e: Entry) {
  const setup = Object.fromEntries(
    [...Object.keys(setupFields), "propUnit", "pitchUnit"].map((key) => [
      key,
      e[key as keyof Entry],
    ]),
  );
  if (e.layers)
    return {
      id: e.id.replace(/^public-/, ""),
      name: e.name,
      ...setup,
      kind: chartKind,
      layers: e.layers.map(({ selected, timing, profile, samples }) => ({
        selected,
        timing,
        profile,
        samples,
      })),
    };
  return {
    id: e.id,
    name: e.name,
    ...setup,
    selected: e.motors,
    timing: e.timing,
    profile: e.profile,
    samples: e.samples,
  };
}
export function validateRecord(
  text: string,
  file: string,
  published = false,
): Entry {
  const e = JSON.parse(text);
  if (
    !/^[a-f0-9-]{36}$/.test(e.id) ||
    file !== e.id + ".json" ||
    typeof e.name !== "string" ||
    !e.name.trim()
  )
    throw Error("Invalid run name or file ID.");
  if (published && (typeof e.submittedBy !== "string" || !e.submittedBy.trim()))
    throw Error("Missing GitHub issue author.");
  if (
    published &&
    (typeof e.submittedAt !== "string" ||
      Number.isNaN(Date.parse(e.submittedAt)))
  )
    throw Error("Missing submission date.");
  if (e.kind === chartKind) {
    const { kind, layers, ...header } = e;
    if (
      !Array.isArray(layers) ||
      layers.length < 2 ||
      ["samples", "selected", "timing", "profile"].some((k) => k in header)
    )
      throw Error("Invalid chart layers.");
    const checked = layers.map((layer) => {
      if (
        !layer ||
        Object.keys(layer).some(
          (k) => !["selected", "timing", "profile", "samples"].includes(k),
        ) ||
        !layer.profile ||
        Object.keys(layer.profile).some((k) => k !== "points") ||
        !Array.isArray(layer.profile.points) ||
        layer.profile.points.some(
          (p: any) =>
            !p ||
            Object.keys(p).some((k) => !["timeMs", "throttle"].includes(k)),
        )
      )
        throw Error("Unexpected chart layer fields.");
      return validateRecord(
        JSON.stringify({ ...header, ...layer }),
        file,
        published,
      );
    });
    const chart = chartLog(e);
    return { ...checked[0], ...chart, id: "public-" + e.id };
  }
  const allowed = new Set([
    "id",
    "name",
    "submittedAt",
    ...Object.keys(fields),
    "propUnit",
    "pitchUnit",
    "selected",
    "timing",
    "profile",
    "samples",
  ]);
  if (Object.keys(e).some((k) => !allowed.has(k)))
    throw Error("Unexpected record fields.");
  const form = new FormData();
  for (const k of Object.keys(setupFields)) {
    if (k === "linked") {
      if (!["Yes", "No"].includes(e[k]))
        throw Error("Specify " + fields[k] + ".");
      if (e[k] === "No") continue;
    }
    form.set(k, e[k] ?? "");
  }
  for (const k of ["propUnit", "pitchUnit"]) {
    if (!["in", "mm"].includes(e[k])) throw Error("Check prop units.");
    form.set(k, e[k]);
  }
  const setup = readSetup(form);
  for (const [key, value] of Object.entries(setup))
    if (e[key] !== value) throw Error("Check " + key + " in Edit setup.");
  if (e.linked === "Yes" && (e.fc !== e.esc || e.fcBrand !== e.escBrand))
    throw Error("Check AIO details.");
  if (
    !Array.isArray(e.selected) ||
    !e.selected.every((i: number) => Number.isInteger(i) && i >= 0 && i < 8)
  )
    throw Error("Invalid motor selection.");
  const log = normalize(e, e.name);
  const channels = new Set([
    "t",
    "throttle",
    "commandTimeMs",
    "latencyMs",
    "batteryTimeMs",
    "motorTelemetryTimeMs",
    "hxTimeMs",
    "voltage",
    "current",
    "power",
    "rpm",
    "escTemperature",
    "escTelemetryInvalidPct",
    "escTelemetryRejected",
    "thrustG",
  ]);
  for (const sample of e.samples)
    if (Object.keys(sample).some((k) => !channels.has(k)))
      throw Error("Unexpected measurement fields.");
  if (log.samples.at(-1)!.t <= log.samples[0].t)
    throw Error("Invalid run duration.");
  return {
    ...log,
    ...setup,
    submittedBy: published ? e.submittedBy : undefined,
    submittedAt: published ? e.submittedAt : undefined,
    id: "public-" + e.id,
    info: "Community run",
  };
}
const files = import.meta.glob("../runs/*.json", {
  eager: true,
  query: "?raw",
  import: "default",
});
const records = Object.entries(files).map(([file, text]) =>
  validateRecord(String(text), file.split("/").pop()!, true),
);

export const community = records.filter((e) => !e.layers);
export const communityCharts = records.filter((e) => e.layers);
