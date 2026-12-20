import { expect, test } from "vitest";
import { examples } from "./types";
import { setupValues, readSetup, matches, fields } from "./Setup";

test("legacy AIO text and original inch dimensions remain available", () => {
  const v = setupValues({ aio: "F405", esc: "AM32", prop: 5, pitch: 4.5 });
  expect(v).toMatchObject({
    fc: "F405",
    esc: "AM32",
    prop: "5.0",
    pitch: "4.5",
    propUnit: "in",
    pitchUnit: "in",
    loadCell: "",
  });
});
test("only motor model, prop model and notes can be blank", () => {
  const form = new FormData();
  for (const [k, v] of Object.entries(setupValues(examples[0])))
    if (!["linked", "loadCell", "motor", "propeller", "notes"].includes(k))
      form.set(k, v);
  expect(readSetup(form)).toMatchObject({
    linked: "No",
    loadCell: "No",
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
test("mixed units filter together across multiple fields", () => {
  const e = { ...examples[0], prop: 127, propUnit: "mm" as const };
  expect(
    matches(e, { prop: "5.0in / 127.0mm", cells: "6S", loadCell: "Yes" }),
  ).toBe(true);
  expect(matches(e, { prop: "5.0in / 127.0mm", cells: "4S" })).toBe(false);
});
