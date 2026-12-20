import { useState } from "react";
import type { Entry, Setup, Log } from "./types";

export const fields = {
  diameter: "Stator diameter (mm)",
  height: "Stator height (mm)",
  kv: "KV",
  motorBrand: "Motor brand",
  motor: "Motor model",
  prop: "Prop diameter",
  pitch: "Prop pitch",
  propBrand: "Prop brand",
  propeller: "Prop model",
  escBrand: "ESC brand",
  esc: "ESC model",
  escFirmware: "ESC firmware",
  fcBrand: "FC brand",
  fc: "FC model",
  fcFirmware: "FC firmware",
  linked: "AIO",
  cells: "Test voltage",
  loadCell: "Load cell",
  notes: "Notes",
};
type Field = keyof typeof fields;
const groups = {
  Motor: ["diameter", "height", "kv", "motorBrand", "motor"],
  Propeller: ["prop", "pitch", "propBrand", "propeller"],
  ESC: ["escBrand", "esc", "escFirmware"],
  FC: ["fcBrand", "fc", "fcFirmware"],
  Test: ["linked", "cells", "loadCell", "notes"],
} as const;
const optional = ["motor", "propeller", "notes"];
const numeric = ["diameter", "height", "kv", "prop", "pitch", "cells"];
const setupKeys = [
  ...Object.keys(fields),
  "propUnit",
  "pitchUnit",
] as (keyof Setup)[];
type Values = Record<keyof Setup, string>;
export function setupValues(raw: Partial<Setup> & { aio?: string }) {
  const values = Object.fromEntries(
    setupKeys.map((k) => [k, String(raw[k] ?? "")]),
  ) as Values;
  values.fc ||= String(raw.aio ?? "");
  values.propUnit = raw.propUnit === "mm" ? "mm" : "in";
  values.pitchUnit = raw.pitchUnit === "mm" ? "mm" : "in";
  return values;
}
export function restore(entry: Entry) {
  const values = setupValues(entry);
  return {
    ...entry,
    fc: values.fc,
    propUnit: values.propUnit,
    pitchUnit: values.pitchUnit,
  } as Entry;
}
export function readSetup(form: FormData) {
  const values = Object.fromEntries(
    setupKeys.map((k) => [k, String(form.get(k) ?? "").trim()]),
  ) as Values;
  for (const k of ["linked", "loadCell"] as const)
    values[k] = form.has(k) ? "Yes" : "No";
  for (const k of Object.keys(fields) as Field[]) {
    if (!values[k] && !optional.includes(k))
      throw Error("Enter " + fields[k] + ".");
  }
  return Object.fromEntries(
    setupKeys.map((k) => [
      k,
      numeric.includes(k) ? Number(values[k]) : values[k],
    ]),
  ) as Setup;
}
export function SetupFields({
  draft,
  entries,
}: {
  draft: Log & Partial<Entry>;
  entries: Entry[];
}) {
  const [v, set] = useState(() => setupValues(draft));
  const linked = v.linked === "Yes";
  function update(k: keyof Setup, value: string) {
    set({ ...v, [k]: value });
  }
  function field(k: Field) {
    const source =
      linked && k === "fcBrand" ? "escBrand" : linked && k === "fc" ? "esc" : k;
    const label = fields[k] + (optional.includes(k) ? " (optional)" : "");
    if (k === "loadCell" || k === "linked")
      return (
        <label key={k} className="check">
          <input
            type="checkbox"
            name={k}
            checked={v[k] === "Yes"}
            onChange={(e) => update(k, e.target.checked ? "Yes" : "No")}
          />
          {k === "linked"
            ? "AIO · Link ESC and FC brand and model"
            : "Load cell used"}
        </label>
      );
    if (k === "cells")
      return (
        <label key={k}>
          {label}
          <select
            required
            name={k}
            value={v[k]}
            onChange={(e) => update(k, e.target.value)}
          >
            <option value="">Select pack</option>
            {Array.from({ length: 12 }, (_, i) => (
              <option key={i} value={i + 1}>
                {i + 1}S
              </option>
            ))}
          </select>
        </label>
      );
    const input = (
      <input
        id={k}
        name={k}
        required={!optional.includes(k)}
        readOnly={source !== k}
        value={v[source]}
        onChange={(e) => update(k, e.target.value)}
        {...(numeric.includes(k)
          ? { type: "number", min: 0.000001, step: "any" }
          : { pattern: optional.includes(k) ? undefined : ".*\\S.*" })}
      />
    );
    if (k === "prop" || k === "pitch") {
      const unit = k === "prop" ? "propUnit" : "pitchUnit";
      return (
        <div key={k}>
          <label htmlFor={k}>{label}</label>
          <div className="dimension">
            {input}
            <select
              aria-label={label + " unit"}
              name={unit}
              value={v[unit]}
              onChange={(e) => {
                const next = e.target.value;
                set({
                  ...v,
                  [unit]: next,
                  [k]: v[k]
                    ? String(
                        Number(
                          (
                            Number(v[k]) * (next === "in" ? 1 / 25.4 : 25.4)
                          ).toFixed(10),
                        ),
                      )
                    : "",
                });
              }}
            >
              <option>in</option>
              <option>mm</option>
            </select>
          </div>
        </div>
      );
    }
    return (
      <label key={k}>
        {label}
        {k === "notes" ? (
          <textarea
            name={k}
            rows={2}
            value={v[k]}
            onChange={(e) => update(k, e.target.value)}
          />
        ) : (
          input
        )}
      </label>
    );
  }
  return (
    <>
      <div className="setup-grid">
        <label>
          Run name
          <input required name="name" defaultValue={draft.name} />
        </label>
        {!draft.id && entries.length > 0 && (
          <label className="reuse">
            Reuse setup
            <select
              defaultValue=""
              onChange={(e) => {
                const source = entries.find(
                  (item) => item.id === e.target.value,
                );
                if (source) set({ ...setupValues(source), notes: v.notes });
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
      </div>
      {Object.entries(groups).map(([group, keys]) => (
        <section className="setup-section" key={group}>
          <div className="group-title">
            <h3>{group}</h3>
            {group === "FC" && field("linked")}
          </div>
          <div className="setup-grid">
            {keys.filter((k) => k !== "linked").map(field)}
          </div>
        </section>
      ))}
    </>
  );
}

export function comparisonValue(e: Entry, k: string) {
  if (k === "pitch" || k === "prop")
    return Number(
      (
        e[k] * (e[k === "prop" ? "propUnit" : "pitchUnit"] === "mm" ? 1 : 25.4)
      ).toFixed(6),
    );
}
export function display(e: Entry, k: Field) {
  if (k === "cells") return e.cells + "S";
  if (k === "pitch" || k === "prop")
    return e[k] + " " + e[k === "prop" ? "propUnit" : "pitchUnit"];
  return String(e[k] || "—");
}
export type Filters = Partial<Record<Field, string>>;
function choice(e: Entry, k: Field) {
  const mm = comparisonValue(e, k);
  return mm === undefined
    ? display(e, k)
    : Number((mm / 25.4).toFixed(6)) + " in / " + mm + " mm";
}
export function matches(e: Entry, filters: Filters) {
  return (Object.keys(filters) as Field[]).every(
    (k) =>
      !filters[k] ||
      (k === "notes"
        ? e.notes.toLowerCase().includes(filters[k]!.toLowerCase())
        : choice(e, k) === filters[k]),
  );
}
export function FilterPanel({
  data,
  filters,
  change,
}: {
  data: Entry[];
  filters: Filters;
  change: (next: Filters) => void;
}) {
  return (
    <div className="filters">
      {Object.entries(groups).map(([group, keys]) => (
        <section key={group}>
          <h3>{group}</h3>
          {keys.map((k) => {
            const props = {
              value: filters[k] ?? "",
              onChange: (e: { target: { value: string } }) =>
                change({ ...filters, [k]: e.target.value }),
            };
            const options = [...new Set(data.map((e) => choice(e, k)))].sort(
              (a, b) =>
                parseFloat(a) - parseFloat(b) ||
                a.localeCompare(b, undefined, { numeric: true }),
            );
            if (props.value && !options.includes(props.value))
              options.push(props.value);
            return (
              <label key={k}>
                {fields[k]}
                {k === "notes" ? (
                  <input placeholder="Contains…" {...props} />
                ) : (
                  <select {...props}>
                    <option value="">All</option>
                    {options.map((o) => (
                      <option value={o} key={o}>
                        {o === "—" ? "Unrecorded" : o}
                      </option>
                    ))}
                  </select>
                )}
              </label>
            );
          })}
        </section>
      ))}
    </div>
  );
}
