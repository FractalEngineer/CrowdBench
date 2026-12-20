import { useState } from "react";
import type { Entry, Setup, Log } from "./types";

import { ComboBox } from "./ComboBox";
export function format(k: string, s: string) {
  if (
    !numeric.includes(k) ||
    !s ||
    !Number.isFinite(Number(s)) ||
    Number(s) <= 0
  )
    return s;
  const n = Number(s);
  if (k === "diameter" || k === "height")
    return (n < 10 ? "0" : "") + String(n);
  if (k === "prop" || k === "pitch")
    return Number.isInteger(n) ? n.toFixed(1) : String(n);
  return s;
}
export const stator = (e: Pick<Entry, "diameter" | "height">) =>
  format("diameter", String(e.diameter)) + format("height", String(e.height));
const canonical = (s: string) => s.trim().replace(/\s+/g, " ").toLowerCase();
export function suggestions(
  entries: Entry[],
  k: Field | "name",
  unit?: string,
) {
  const unique = new Map<string, string>();
  for (const e of entries) {
    let text = String(e[k] ?? "").trim();
    if (!text) continue;
    if (
      (k === "prop" || k === "pitch") &&
      unit &&
      unit !== e[k === "prop" ? "propUnit" : "pitchUnit"]
    )
      text = String(
        Number((Number(text) * (unit === "in" ? 1 / 25.4 : 25.4)).toFixed(10)),
      );
    const label = format(k, text);
    if (!unique.has(canonical(label))) unique.set(canonical(label), label);
  }
  return Array.from(unique.values())
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }))
    .map((id) => ({ id, label: id }));
}
export const usernamePattern = /^[a-z0-9](?:[a-z0-9-]{0,37}[a-z0-9])?$/i;
export const fields = {
  submittedBy: "Submitted by",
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
  Test: ["submittedBy", "linked", "cells", "loadCell", "notes"],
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
  for (const k of ["diameter", "height", "prop", "pitch"] as const)
    values[k] = format(k, values[k]);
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
export function readSetup(form: FormData, entries: Entry[] = []) {
  const values = Object.fromEntries(
    setupKeys.map((k) => [k, String(form.get(k) ?? "").trim()]),
  ) as Values;
  for (const k of ["linked", "loadCell"] as const)
    values[k] = form.has(k) ? "Yes" : "No";
  values.submittedBy = values.submittedBy.replace(/^@/, "");
  if (!usernamePattern.test(values.submittedBy))
    throw Error("Enter a GitHub username in Submitted by.");
  for (const k of Object.keys(fields) as Field[]) {
    if (
      numeric.includes(k) &&
      (!/^(?:\d+\.?\d*|\.\d+)$/.test(values[k]) ||
        !Number.isFinite(Number(values[k])) ||
        Number(values[k]) <= 0)
    )
      throw Error("Enter a positive number for " + fields[k] + ".");
    if (
      k === "cells" &&
      (!Number.isInteger(Number(values[k])) || Number(values[k]) > 12)
    )
      throw Error("Select a 1S–12S pack.");
    if (!numeric.includes(k) && k !== "notes") {
      const match = suggestions(entries, k).find(
        (o) => canonical(o.label) === canonical(values[k]),
      );
      values[k] = match?.label ?? values[k].replace(/\s+/g, " ");
    }
    if (!values[k] && !optional.includes(k))
      throw Error("Enter " + fields[k] + ".");
  }
  if (values.linked === "Yes") {
    values.fcBrand = values.escBrand;
    values.fc = values.esc;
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
  const [v, set] = useState(() => ({
    ...setupValues(draft),
    submittedBy:
      draft.submittedBy || localStorage.getItem("crowdbench-username") || "",
  }));
  const linked = v.linked === "Yes";
  function update(k: keyof Setup, value: string) {
    set({ ...v, [k]: value });
  }
  const [name, rename] = useState(draft.name);
  const [template, reuse] = useState("");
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
    const unit = k === "prop" ? "propUnit" : k === "pitch" ? "pitchUnit" : null;
    const options =
      k === "cells"
        ? Array.from({ length: 12 }, (_, i) => ({
            id: String(i + 1),
            label: i + 1 + "S",
          }))
        : suggestions(entries, k, unit ? v[unit] : undefined);
    const input = (
      <ComboBox
        name={k}
        label={label}
        required={!optional.includes(k)}
        value={v[source]}
        onChange={(s) => update(k, s)}
        readOnly={source !== k}
        decimal={numeric.includes(k)}
        options={options}
        fixed={k === "cells"}
        placeholder={
          k === "submittedBy"
            ? "GitHub username"
            : k === "cells"
              ? "Select pack"
              : undefined
        }
        format={(s) => format(k, s)}
      />
    );
    return (
      <div key={k}>
        <span>{label}</span>
        {unit ? (
          <div className="dimension">
            {input}
            <ComboBox
              name={unit}
              label={label + " unit"}
              fixed
              value={v[unit]}
              options={["in", "mm"].map((id) => ({ id, label: id }))}
              onChange={(next) => {
                if (next === v[unit]) return;
                set({
                  ...v,
                  [unit]: next,
                  [k]:
                    v[k] && Number(v[k]) > 0
                      ? format(
                          k,
                          String(
                            Number(
                              (
                                Number(v[k]) * (next === "in" ? 1 / 25.4 : 25.4)
                              ).toFixed(10),
                            ),
                          ),
                        )
                      : v[k],
                });
              }}
            />
          </div>
        ) : (
          input
        )}
      </div>
    );
  }
  return (
    <>
      <div className="setup-grid">
        <div>
          <span>Run name</span>
          <ComboBox
            required
            label="Run name"
            name="name"
            options={suggestions(entries, "name")}
            value={name}
            onChange={rename}
          />
        </div>
        {field("submittedBy")}
        {!draft.id && entries.length > 0 && (
          <div className="reuse">
            <span>Reuse setup</span>
            <ComboBox
              label="Reuse setup"
              fixed
              placeholder="Choose a saved run"
              value={template}
              options={entries.map((e) => ({
                id: e.id,
                label:
                  e.name +
                  " · " +
                  stator(e) +
                  " · " +
                  e.kv +
                  " KV · " +
                  e.cells +
                  "S",
              }))}
              onChange={(id) => {
                const source = entries.find((e) => e.id === id);
                if (source) {
                  reuse(id);
                  set({
                    ...setupValues(source),
                    submittedBy: v.submittedBy,
                    notes: v.notes,
                  });
                }
              }}
            />
          </div>
        )}
      </div>
      {Object.entries(groups).map(([group, keys]) => (
        <section className="setup-section" key={group}>
          <div className="group-title">
            <h3>{group}</h3>
            {group === "FC" && field("linked")}
          </div>
          <div className="setup-grid">
            {keys
              .filter((k) => k !== "linked" && k !== "submittedBy")
              .map(field)}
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
    return format(k, String(e[k])) + e[k === "prop" ? "propUnit" : "pitchUnit"];
  return format(k, String(e[k] || "—"));
}
export type Filters = Partial<Record<Field, string>>;
function choice(e: Entry, k: Field) {
  const mm = comparisonValue(e, k);
  return mm === undefined
    ? display(e, k)
    : format(k, String(Number((mm / 25.4).toFixed(6)))) +
        "in / " +
        format(k, String(mm)) +
        "mm";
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
