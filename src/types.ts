import { openDB } from "idb";
export type ProfilePoint = {
  timeMs: number;
  throttle: number;
};
export type Sample = {
  t: number;
  throttle: number;
  commandTimeMs?: number;
  latencyMs?: number;
  batteryTimeMs?: number;
  motorTelemetryTimeMs?: number;
  hxTimeMs?: number;
  voltage?: number;
  current?: number;
  power?: number;
  thrustG?: number;
  rpm?: (number | undefined)[];
  escTemperature?: (number | undefined)[];
  escTelemetryInvalidPct?: (number | undefined)[];
  escTelemetryRejected?: (number | undefined)[];
};
export type SourceClock = "command" | "battery" | "motorTelemetry" | "hx";
export function sourceTimeMs(sample: Sample, clock: SourceClock) {
  if (clock === "battery") return sample.batteryTimeMs ?? sample.t;
  if (clock === "motorTelemetry")
    return sample.motorTelemetryTimeMs ?? sample.t;
  if (clock === "hx") return sample.hxTimeMs ?? sample.t;
  return sample.t;
}
export const LEGACY_HX_FALLBACK_OFFSET_MS = 50;
const LEGACY_HX_MAX_OFFSET_MS = 300;
const LEGACY_RISE_PRE_MS = 400;
const LEGACY_RISE_POST_MS = 1600;
const LEGACY_RISE_TAIL_MS = 400;
const MIN_THROTTLE_STEP = 10;
const MIN_CURRENT_RISE = 0.1;
const MIN_THRUST_RISE = 1;
type RiseKey = "current" | "thrustG";
type RiseProfile = {
  before: Sample[];
  after: Array<{ sample: Sample; value: number }>;
  baseline: number;
  plateau: number;
};
function finiteMeasurement(sample: Sample, key: RiseKey) {
  const value = sample[key];
  return typeof value === "number" && Number.isFinite(value)
    ? value
    : undefined;
}
function averageValues(values: number[]) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}
function riseProfile(
  samples: Sample[],
  key: RiseKey,
  startMs: number,
): RiseProfile | undefined {
  let first = 0;
  while (first < samples.length && samples[first].t < startMs) first++;
  if (!first || first >= samples.length) return undefined;
  const before: Sample[] = [];
  const beforeValues: number[] = [];
  for (
    let i = first - 1;
    i >= 0 && samples[i].t >= startMs - LEGACY_RISE_PRE_MS;
    i--
  ) {
    const value = finiteMeasurement(samples[i], key);
    if (value !== undefined) {
      before.push(samples[i]);
      beforeValues.push(value);
    }
  }
  const post: Array<{ sample: Sample; value: number }> = [];
  const tail: number[] = [];
  for (
    let i = first;
    i < samples.length && samples[i].t <= startMs + LEGACY_RISE_POST_MS;
    i++
  ) {
    const value = finiteMeasurement(samples[i], key);
    if (value === undefined) continue;
    post.push({ sample: samples[i], value });
    if (samples[i].t >= startMs + LEGACY_RISE_POST_MS - LEGACY_RISE_TAIL_MS)
      tail.push(value);
  }
  if (!beforeValues.length || !post.length || !tail.length) return undefined;
  const baseline = averageValues(beforeValues);
  const plateau = averageValues(tail);
  const minimumRise = key === "current" ? MIN_CURRENT_RISE : MIN_THRUST_RISE;
  if (plateau - baseline < minimumRise) return undefined;
  return { before, after: post, baseline, plateau };
}
function riseCrossingMs(profile: RiseProfile, key: RiseKey) {
  const target = profile.baseline + (profile.plateau - profile.baseline) / 2;
  let previous: { time: number; value: number } | undefined;
  for (let i = profile.before.length - 1; i >= 0; i--) {
    const value = finiteMeasurement(profile.before[i], key);
    if (value !== undefined) {
      previous = { time: profile.before[i].t, value };
      break;
    }
  }
  if (!previous) return undefined;
  for (const next of profile.after) {
    if (next.value >= target) {
      if (next.sample.t === previous.time || next.value === previous.value)
        return next.sample.t;
      return (
        next.sample.t -
        ((next.sample.t - previous.time) * (next.value - target)) /
          (next.value - previous.value)
      );
    }
    previous = { time: next.sample.t, value: next.value };
  }
  return profile.after.at(-1)!.sample.t;
}
function safeHxOffsetMs(profile: RiseProfile, startMs: number) {
  const noise = Math.max(
    ...profile.before.map((sample) => {
      const value = finiteMeasurement(sample, "thrustG") ?? profile.baseline;
      return Math.abs(value - profile.baseline);
    }),
  );
  const threshold =
    profile.baseline +
    Math.max(0.5, noise * 2, (profile.plateau - profile.baseline) * 0.05);
  const firstRise = profile.after.findIndex((entry) => entry.value > threshold);
  if (firstRise < 0) return LEGACY_HX_MAX_OFFSET_MS;
  if (firstRise === 0) return 0;
  return Math.max(0, profile.after[firstRise - 1].sample.t - startMs);
}
function legacyHxOffsetMs(samples: Sample[]) {
  const lags: number[] = [];
  let safeOffset = LEGACY_HX_MAX_OFFSET_MS;
  for (let i = 1; i < samples.length; i++) {
    if (samples[i].throttle - samples[i - 1].throttle <= MIN_THROTTLE_STEP)
      continue;
    const startMs = samples[i].t;
    const current = riseProfile(samples, "current", startMs);
    const thrust = riseProfile(samples, "thrustG", startMs);
    if (current && thrust) {
      const currentAt = riseCrossingMs(current, "current");
      const thrustAt = riseCrossingMs(thrust, "thrustG");
      if (currentAt !== undefined && thrustAt !== undefined)
        lags.push(thrustAt - currentAt);
    }
    if (thrust)
      safeOffset = Math.min(safeOffset, safeHxOffsetMs(thrust, startMs));
  }
  if (!lags.length) return LEGACY_HX_FALLBACK_OFFSET_MS;
  const meanLag = averageValues(lags);
  return Math.max(0, Math.min(LEGACY_HX_MAX_OFFSET_MS, meanLag, safeOffset));
}
export function backfillLegacyHxTimeline(samples: Sample[]) {
  if (
    !samples.some((sample) => sample.hxTimeMs !== undefined) &&
    samples.some((sample) => sample.thrustG !== undefined)
  ) {
    const offsetMs = legacyHxOffsetMs(samples);
    return samples.map((sample) => ({
      ...sample,
      hxTimeMs: Math.max(0, sample.t - offsetMs),
    }));
  }
  return samples;
}
export type Log = {
  layers?: import("./sweep").Run[];
  sourceId?: string;
  timing?: "profile-monotonic-v1" | "profile-synchronous-v1";
  profile?: { points: ProfilePoint[] };
  name: string;
  samples: Sample[];
  motors: number[];
  info: string;
};
export type Setup = {
  diameter: number;
  height: number;
  kv: number;
  prop: number;
  pitch: number;
  cells: number;
  esc: string;
  motorBrand: string;
  motorConnection: "Plugged" | "Soldered";
  propBrand: string;
  escBrand: string;
  escFirmware: string;
  fcBrand: string;
  fc: string;
  fcFirmware: string;
  linked: "Yes" | "No";
  loadCell: string;
  propUnit: "in" | "mm";
  pitchUnit: "in" | "mm";
  motor: string;
  propeller: string;
  notes: string;
};
export type Entry = Log &
  Setup & {
    id: string;
    submittedBy?: string;
    submittedAt?: string;
  };
export const library = () =>
  openDB("crowdbench", 1, {
    upgrade(db) {
      db.createObjectStore("entries", { keyPath: "id" });
    },
  });
function csv(text: string) {
  const [head, ...rows] = text.trim().split(/\r?\n/);
  const keys = head.replaceAll('"', "").split(",");
  if (!keys.includes("time_ms") || !keys.includes("throttle_pct"))
    throw Error("Choose a BetaBench CSV with time_ms and throttle_pct.");
  return {
    samples: rows.map((line) => {
      const values = line.replaceAll('"', "").split(",");
      const field = (name: string) => values[keys.indexOf(name)]?.trim();
      const num = (name: string) =>
        field(name) ? Number(field(name)) : undefined;
      const array = (name: string) => {
        const raw = field(name);
        return raw
          ? raw.split(";").map((v) => (v ? Number(v) : undefined))
          : undefined;
      };
      return {
        t: num("time_ms"),
        throttle: num("throttle_pct"),
        commandTimeMs: num("command_time_ms"),
        latencyMs: num("latency_ms"),
        batteryTimeMs: num("battery_time_ms"),
        motorTelemetryTimeMs: num("motor_telemetry_time_ms"),
        hxTimeMs: num("hx_time_ms"),
        voltage: num("voltage_V"),
        current: num("current_A"),
        power: num("power_W"),
        rpm: array("rpm"),
        escTemperature: array("esc_temperature_C"),
        escTelemetryInvalidPct: array("esc_telemetry_invalid_pct"),
        escTelemetryRejected: array("esc_telemetry_rejected"),
        thrustG: num("thrust_g"),
      };
    }),
  };
}
export function parse(text: string, name: string) {
  return normalize(
    text.trimStart().startsWith("{") ? JSON.parse(text) : csv(text),
    name.replace(/\.(csv|json)$/i, ""),
  );
}
function profileFor(run: any) {
  const points = run?.profile?.points;
  if (points === undefined) return undefined;
  if (!Array.isArray(points) || points.length < 2 || points.length > 500)
    throw Error("Invalid recording profile.");
  let last = 0;
  const normalized = points.map((point: any) => {
    if (
      !point ||
      !Number.isFinite(point.timeMs) ||
      point.timeMs < last ||
      point.timeMs > 3600000 ||
      !Number.isFinite(point.throttle) ||
      point.throttle < 0 ||
      point.throttle > 100
    )
      throw Error("Invalid recording profile.");
    last = point.timeMs;
    return { timeMs: point.timeMs, throttle: point.throttle };
  });
  if (normalized[0].timeMs !== 0 || last < 100)
    throw Error("Invalid recording profile.");
  return { points: normalized };
}
export function normalize(run: any, name: string): Log {
  if (
    !Array.isArray(run?.samples) ||
    run.samples.length < 2 ||
    run.samples.length > 200000
  )
    throw Error("A run needs 2–200,000 samples.");
  if (
    run.timing !== undefined &&
    !["profile-monotonic-v1", "profile-synchronous-v1"].includes(run.timing)
  )
    throw Error("Unknown recording clock.");
  let lastCommand = 0;
  let last = 0,
    count = 0;
  const samples = run.samples.map((s: Sample, i: number) => {
    if (
      !s ||
      !Number.isFinite(s.t) ||
      s.t < last ||
      (run.timing &&
        (s.commandTimeMs === undefined ||
          (i === 0 ? s.t !== 0 : s.t === last))) ||
      (s.commandTimeMs !== undefined &&
        (!Number.isFinite(s.commandTimeMs) ||
          s.commandTimeMs < lastCommand ||
          s.commandTimeMs > s.t)) ||
      (s.latencyMs !== undefined &&
        (!Number.isFinite(s.latencyMs) || s.latencyMs < 0)) ||
      [s.batteryTimeMs, s.motorTelemetryTimeMs, s.hxTimeMs].some(
        (v) => v != null && (!Number.isFinite(v) || v < 0),
      ) ||
      !Number.isFinite(s.throttle) ||
      s.throttle < 0 ||
      s.throttle > 100 ||
      [s.current, s.voltage, s.power, s.thrustG].some(
        (v) => v != null && !Number.isFinite(v),
      ) ||
      [s.rpm, s.escTemperature].some(
        (a) =>
          a != null &&
          (!Array.isArray(a) ||
            a.length > 8 ||
            !a.every((v) => v == null || Number.isFinite(v))),
      ) ||
      [s.escTelemetryInvalidPct, s.escTelemetryRejected].some(
        (a, index) =>
          a != null &&
          (!Array.isArray(a) ||
            a.length > 8 ||
            !a.every(
              (v) =>
                v == null ||
                (Number.isInteger(v) && v >= 0 && v <= (index ? 15 : 10000)),
            )),
      )
    )
      throw Error("Invalid measurement at sample " + (i + 1));
    last = s.t;
    if (s.commandTimeMs !== undefined) lastCommand = s.commandTimeMs;
    count = Math.max(count, s.rpm?.length ?? 0, s.escTemperature?.length ?? 0);
    return {
      t: s.t,
      throttle: s.throttle,
      commandTimeMs: s.commandTimeMs,
      latencyMs: s.latencyMs,
      batteryTimeMs: s.batteryTimeMs ?? undefined,
      motorTelemetryTimeMs: s.motorTelemetryTimeMs ?? undefined,
      hxTimeMs: s.hxTimeMs ?? undefined,
      voltage: s.voltage ?? undefined,
      current: s.current ?? undefined,
      power:
        s.power ??
        (s.current != null && s.voltage != null
          ? s.current * s.voltage
          : undefined),
      thrustG: s.thrustG ?? undefined,
      rpm: s.rpm?.map((v: number | undefined) => v ?? undefined),
      escTemperature: s.escTemperature?.map(
        (v: number | undefined) => v ?? undefined,
      ),
      escTelemetryInvalidPct: s.escTelemetryInvalidPct?.map(
        (v: number | undefined) => v ?? undefined,
      ),
      escTelemetryRejected: s.escTelemetryRejected?.map(
        (v: number | undefined) => v ?? undefined,
      ),
    };
  });
  const motors = Array.from({ length: count }, (_, i) => i).filter(
    (i) =>
      !Array.isArray(run.selected) ||
      !run.selected.length ||
      run.selected.includes(i),
  );
  return {
    timing: run.timing,
    profile: profileFor(run),
    sourceId:
      typeof run.sourceId === "string"
        ? run.sourceId
        : typeof run.id === "string" && !run.cells
          ? run.id
          : undefined,
    name: String(run.name || run.notes || name),
    samples: backfillLegacyHxTimeline(samples),
    motors,
    info: [
      run.identity?.simulated ? "Simulator" : "",
      run.profile?.name,
      run.state,
      run.startedAt ? new Date(run.startedAt).toLocaleString() : "",
    ]
      .filter(Boolean)
      .join(" · "),
  };
}
export function sameTrace(a: Sample[], b: Sample[]) {
  return (
    a.length === b.length &&
    a.every((s, i) => {
      const t = b[i];
      return (
        s.t === t.t &&
        s.throttle === t.throttle &&
        s.voltage === t.voltage &&
        s.current === t.current &&
        s.power === t.power &&
        s.thrustG === t.thrustG &&
        s.batteryTimeMs === t.batteryTimeMs &&
        s.motorTelemetryTimeMs === t.motorTelemetryTimeMs &&
        s.hxTimeMs === t.hxTimeMs &&
        String(s.rpm) === String(t.rpm) &&
        String(s.escTemperature) === String(t.escTemperature) &&
        String(s.escTelemetryInvalidPct) === String(t.escTelemetryInvalidPct) &&
        String(s.escTelemetryRejected) === String(t.escTelemetryRejected)
      );
    })
  );
}
export async function browserRuns(entries: Entry[] = []) {
  if (!(await indexedDB.databases()).some((d) => d.name === "betabench"))
    return [];
  const db = await openDB("betabench", undefined, {
    upgrade(_db, _old, _next, tx) {
      tx.abort();
    },
  });
  try {
    const runs = (await db.getAll("runs"))
      .filter((r) => r.state !== "running")
      .sort((a, b) => b.startedAt.localeCompare(a.startedAt));
    const ids = new Set(entries.map((e) => e.sourceId).filter(Boolean));
    const legacy = entries.filter((e) => !e.sourceId);
    for (const r of runs) {
      r.inLibrary = ids.has(r.id);
      const candidates = legacy.filter(
        (e) => e.samples.length === (r.sampleCount ?? r.samples.length),
      );
      if (!r.inLibrary && candidates.length) {
        try {
          const log = await readRun(r.id);
          r.inLibrary = candidates.some((e) =>
            sameTrace(e.samples, log.samples),
          );
        } catch {
          /* Leave damaged records selectable so the import can report the error. */
        }
      }
    }
    return runs;
  } finally {
    db.close();
  }
}
export async function readRun(id: string) {
  const db = await openDB("betabench", undefined, {
    upgrade(_db, _old, _next, tx) {
      tx.abort();
    },
  });
  try {
    const tx = db.transaction(
      db.objectStoreNames.contains("chunks") ? ["runs", "chunks"] : ["runs"],
      "readonly",
    );
    const r = await tx.objectStore("runs").get(id);
    if (!r || r.state === "running")
      throw Error("Run unavailable. Refresh the list.");
    if (r.sampleCount !== undefined)
      r.samples = (
        await tx
          .objectStore("chunks")
          .getAll(IDBKeyRange.bound([id, 0], [id, Number.MAX_SAFE_INTEGER]))
      ).flatMap((c) => c.samples);
    return normalize(r, r.profile.name);
  } finally {
    db.close();
  }
}
export const examples: Entry[] = ["Freestyle", "Race", "Long range"].map(
  (name, i) => {
    const cells = [6, 6, 4][i],
      prop = [5, 5.1, 7][i];
    return {
      id: String(i),
      name,
      info: "Synthetic example",
      submittedBy: "example",
      diameter: [22, 23, 28][i],
      height: [7, 6, 6.5][i],
      kv: [1850, 1950, 1300][i],
      prop,
      pitch: [4.3, 4.8, 3.5][i],
      cells,
      esc: ["BLHeli_32 50A", "AM32 60A", "Bluejay 45A"][i],
      linked: i === 2 ? ("Yes" as const) : ("No" as const),
      loadCell: "HX711",
      motorBrand: ["T-Motor", "iFlight", "EMAX"][i],
      motorConnection: "Soldered" as const,
      propBrand: ["Gemfan", "HQProp", "Gemfan"][i],
      submittedAt: [
        "2026-12-22T12:00:00Z",
        "2026-12-21T12:00:00Z",
        "2026-12-20T12:00:00Z",
      ][i],
      escBrand: "SpeedyBee",
      escFirmware: "AM32 2.22",
      fcBrand: "SpeedyBee",
      fc: i === 2 ? "Bluejay 45A" : "F405",
      fcFirmware: "Betaflight 4.5",
      propUnit: "in" as const,
      pitchUnit: "in" as const,
      motor: "",
      propeller: "",
      notes: "",
      motors: [0],
      samples: Array.from({ length: 561 }, (_, j) => {
        const t = j / 20,
          u =
            Math.max(0, Math.min(1, (t - 1) / 12, (20 - t) / 4)) +
            (t > 21 && t < 26 ? 0.7 * Math.sin(((t - 21) * Math.PI) / 5) : 0);
        const f = u * (1 + 0.009 * Math.sin(j * 7 + i)),
          voltage = cells * (4.16 - 0.45 * f),
          current = 0.3 + [36, 45, 29][i] * f ** 2;
        return {
          t: t * 1000,
          throttle: u * 100,
          voltage,
          current,
          power: voltage * current,
          thrustG: [1580, 1830, 1270][i] * f ** 1.75,
          rpm: [f * [35000, 38000, 18000][i]],
          escTemperature: [22 + t * (1 + i / 5)],
        };
      }),
    };
  },
);
