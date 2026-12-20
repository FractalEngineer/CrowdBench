import { test, expect } from "vitest";
import { parse } from "./types";
test("BetaBench quoted CSV and calculated power", () => {
  const r = parse(
    'time_ms,throttle_pct,voltage_V,current_A,rpm,thrust_g\r\n"0","0",,,,\r\n"50","60","12","8","123;345","207"',
    "test.csv",
  );
  expect(r.samples[1]).toMatchObject({
    power: 96,
    rpm: [123, 345],
    thrustG: 207,
  });
  expect(r.samples[0].voltage).toBeUndefined();
});
test("JSON motor selection and names", () => {
  const r = parse(
    JSON.stringify({
      notes: "run",
      selected: [1],
      samples: [
        { t: 0, throttle: 0 },
        { t: 10, throttle: 10, rpm: [0, 500] },
      ],
    }),
    "run.json",
  );
  expect(r.motors).toEqual([1]);
  expect(r.name).toBe("run");
});
test("rejects malformed or unordered logs", () => {
  for (const input of [
    "time_ms,throttle_pct\n5,0\n1,2",
    "time_ms,throttle_pct\n0,0\n1,101",
    "{}",
    "foo",
  ])
    expect(() => parse(input, "bad")).toThrow();
});
