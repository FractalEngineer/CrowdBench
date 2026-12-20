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
test("attribution always comes from the GitHub issue author", () => {
  const id = crypto.randomUUID();
  for (const submittedBy of [undefined, "SomeoneElse"]) {
    const staged = stage(JSON.stringify({ id, submittedBy }), event.issue);
    expect(staged.file).toBe("runs/" + id + ".json");
    expect(JSON.parse(staged.body)).toEqual({ id, submittedBy: "Pilot" });
  }
  expect(() => stage(JSON.stringify({ id }), {})).toThrow();
  expect(() => stage(JSON.stringify({ id: "../file" }), event.issue)).toThrow();
});
