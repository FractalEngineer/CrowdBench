import { expect, test } from "vitest";
import { examples } from "./types";
import {
  setupValues,
  restore,
  readSetup,
  matches,
  fields,
  setupFields,
  filterGroups,
  format,
} from "./Setup";

test("legacy AIO text and original inch dimensions remain available", () => {
  const v = setupValues({
    aio: "F405",
    esc: "AM32",
    prop: 5,
    pitch: 4.5,
    loadCell: "Yes",
  });
  expect(v).toMatchObject({
    fc: "F405",
    esc: "AM32",
    prop: "5.0",
    pitch: "4.5",
    propUnit: "in",
    pitchUnit: "in",
    loadCell: "HX711",
  });
  expect(restore({ ...examples[0], loadCell: "No" }).loadCell).toBe("HX711");
  expect(
    restore({
      ...examples[0],
      samples: [{ t: 100, throttle: 50, thrustG: 75 }],
    }).samples[0].hxTimeMs,
  ).toBe(50);
});
test("only motor model, prop model and notes can be blank", () => {
  const form = new FormData();
  for (const [k, v] of Object.entries(setupValues(examples[0])))
    if (!["linked", "motor", "propeller", "notes"].includes(k)) form.set(k, v);
  expect(readSetup(form)).toMatchObject({
    linked: "No",
    loadCell: "HX711",
    prop: 5,
  });
  for (const key of Object.keys(fields)) {
    if (!form.has(key)) continue;
    const value = form.get(key)!;
    form.delete(key);
    expect(() => readSetup(form)).toThrow();
    form.set(key, value);
  }
});
test("motor connection is required and backward-filled from diameter", () => {
  const form = new FormData();
  for (const [k, v] of Object.entries(setupValues(examples[0]))) form.set(k, v);
  form.delete("motorConnection");
  expect(() => readSetup(form)).toThrow();
  form.set("motorConnection", "Solder");
  expect(() => readSetup(form)).toThrow();
  form.set("motorConnection", "Plugged");
  expect(readSetup(form).motorConnection).toBe("Plugged");
  expect(
    restore({ ...examples[0], diameter: 8, motorConnection: undefined } as any)
      .motorConnection,
  ).toBe("Plugged");
  expect(
    restore({
      ...examples[0],
      diameter: 12,
      motorConnection: undefined,
    } as any).motorConnection,
  ).toBe("Soldered");
});
test("mixed units filter together across multiple fields", () => {
  const e = { ...examples[0], prop: 127, propUnit: "mm" as const };
  expect(
    matches(e, { prop: "5.0in / 127.0mm", cells: "6S", loadCell: "HX711" }),
  ).toBe(true);
  expect(matches(e, { prop: "5.0in / 127.0mm", cells: "4S" })).toBe(false);
});
test("KV values display thousands separators and parse them", () => {
  expect(format("kv", "25000")).toBe("25,000");
  const form = new FormData();
  for (const [k, v] of Object.entries(setupValues(examples[0]))) {
    if (k === "kv") form.set(k, "25,000");
    else if (k !== "linked") form.set(k, v);
  }
  expect(readSetup(form).kv).toBe(25000);
});
test("propeller manufacturer precedes propeller measurements", () => {
  const fields = Object.keys(setupFields);
  expect(fields.indexOf("propBrand")).toBeLessThan(fields.indexOf("prop"));
  expect(fields.indexOf("propBrand")).toBeLessThan(fields.indexOf("pitch"));
});
test("filters put brand and model before measurements", () => {
  expect(filterGroups.Motor.slice(0, 2)).toEqual(["motorBrand", "motor"]);
  expect(filterGroups.Propeller.slice(0, 2)).toEqual([
    "propBrand",
    "propeller",
  ]);
  expect(filterGroups.Motor.indexOf("motorBrand")).toBeLessThan(
    filterGroups.Motor.indexOf("diameter"),
  );
  expect(filterGroups.Motor.indexOf("motor")).toBeLessThan(
    filterGroups.Motor.indexOf("kv"),
  );
});
