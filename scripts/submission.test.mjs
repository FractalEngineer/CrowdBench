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
import { checkedBody } from "./submission.mjs";
import { issueDraft, unpack, fingerprint, maxLink } from "../src/issue";
import { examples } from "../src/types";
import { recordFor } from "../src/community";

test("manufacturer and model lead, and the complete trace survives review", async () => {
  const entry = {
    ...examples[0],
    motor: "F40 Pro",
    notes: "测试 · 12 °C",
    id: crypto.randomUUID(),
    samples: examples[0].samples.slice(0, 12),
  };
  const draft = await issueDraft(entry);
  expect(draft.inline).toBe(true);
  const u = new URL(draft.url);
  const body = u.searchParams.get("body");
  expect(u.searchParams.get("title")).toMatch(/^T-Motor F40 Pro · 2207/);
  expect(body).toMatch(/^### T-Motor F40 Pro/);
  const json = JSON.stringify(recordFor(entry));
  expect(await unpack(body.split("#review=")[1].split(")")[0])).toBe(json);
  const digest = await fingerprint(json);
  const issue = { ...event.issue, body };
  const approved = approval(
    { ...event, issue, comment: { body: "/publish " + digest } },
    "write",
  );
  expect(checkedBody(issue, approved)).toBe(json);
  expect(() => checkedBody(issue, "0".repeat(64))).toThrow();
  expect(() =>
    checkedBody(
      { ...issue, body: body.replace("#review=", "#review=z") },
      approved,
    ),
  ).toThrow();
  expect(
    JSON.parse(stage(checkedBody(issue, approved), issue).body).submittedBy,
  ).toBe("Pilot");
});
test("long runs use a short link and require the matching file", async () => {
  const entry = { ...examples[0], id: crypto.randomUUID() };
  const draft = await issueDraft(entry);
  expect(draft.inline).toBe(false);
  expect(draft.url.length).toBeLessThanOrEqual(maxLink);
  const params = new URL(draft.url).searchParams;
  expect(params.get("title")).toMatch(/^T-Motor · 2207/);
  const issue = {
    ...event.issue,
    body: params.get("body") + "\n" + event.issue.body,
  };
  const approved = approval({ ...event, issue }, "admin");
  const file = JSON.stringify(recordFor(entry));
  expect(checkedBody(issue, approved, file)).toBe(file);
  expect(() => checkedBody(issue, approved, "{}")).toThrow();
});
