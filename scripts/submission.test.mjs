import { test, expect } from "vitest";
import { approval, stage } from "./submission.mjs";
const url =
  "https://github.com/user-attachments/files/12345/CrowdBench-test.json";
const event = {
  action: "created",
  comment: { body: "/publish " + url },
  issue: {
    state: "open",
    user: { login: "Pilot" },
    body: "[test.json](" + url + ")",
  },
};
test("allow only the approved GitHub attachment on this issue", () => {
  expect(approval(event, "write")).toBe(url);
  expect(() => approval(event, "read")).toThrow();
  expect(() =>
    approval({ ...event, issue: { ...event.issue, body: "" } }, "admin"),
  ).toThrow();
  expect(() =>
    approval(
      { ...event, issue: { ...event.issue, pull_request: {} } },
      "write",
    ),
  ).toThrow();
  for (const bad of [
    "https://example.org/run.json",
    url + "?other",
    url + " extra",
  ]) {
    expect(() =>
      approval(
        {
          ...event,
          comment: { body: "/publish " + bad },
          issue: { ...event.issue, body: bad },
        },
        "admin",
      ),
    ).toThrow();
  }
});
test("attribution and path are checked", () => {
  const id = crypto.randomUUID();
  expect(stage(JSON.stringify({ id, submittedBy: "pilot" }), event.issue)).toBe(
    "runs/" + id + ".json",
  );
  expect(() =>
    stage(JSON.stringify({ id, submittedBy: "other" }), event.issue),
  ).toThrow();
  expect(() =>
    stage(JSON.stringify({ id: "../file", submittedBy: "pilot" }), event.issue),
  ).toThrow();
});
