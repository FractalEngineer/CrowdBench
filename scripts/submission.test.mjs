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
    created_at: "2026-12-20T17:34:30Z",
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
    expect(JSON.parse(staged.body)).toEqual({
      id,
      submittedBy: "Pilot",
      submittedAt: "2026-12-20T17:34:30Z",
    });
  }
  expect(() => stage(JSON.stringify({ id }), {})).toThrow();
  expect(() =>
    stage(JSON.stringify({ id }), { ...event.issue, created_at: "" }),
  ).toThrow("Missing submission date");
  expect(() => stage(JSON.stringify({ id: "../file" }), event.issue)).toThrow();
});
test("normalizes quoted ESC firmware", () => {
  const id = crypto.randomUUID();
  const staged = stage(
    JSON.stringify({ id, escFirmware: 'AM32 "2.23"' }),
    event.issue,
  );
  expect(JSON.parse(staged.body).escFirmware).toBe("AM32 2.23");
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
  expect(u.searchParams.get("title")).toBe(
    "T-Motor F40 Pro · 2207 · 1,850 KV · Gemfan 5.0in × 4.3in · 6S",
  );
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
  expect(
    JSON.parse(stage(checkedBody(issue, approved), issue).body).submittedAt,
  ).toBe("2026-12-20T17:34:30Z");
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

import { check } from "./check-run.mjs";
import { validateRecord } from "../src/community";
const approve = { ...event, comment: { body: "/approve" } };
test("simple approval selects just one GitHub attachment and requires write access", () => {
  expect(approval(approve, "write")).toBe(url);
  expect(() => approval(approve, "read")).toThrow();
  expect(() =>
    approval(
      { ...approve, issue: { ...event.issue, state: "closed" } },
      "admin",
    ),
  ).toThrow();
  expect(() =>
    approval({ ...approve, issue: { ...event.issue, body: "" } }, "admin"),
  ).toThrow("Missing attachment");
  expect(() =>
    approval(
      {
        ...approve,
        issue: {
          ...event.issue,
          body: url + "\n" + url.replace("12345", "67890"),
        },
      },
      "write",
    ),
  ).toThrow("Multiple recordings");
});
test("check labels missing, mismatched and invalid recordings", async () => {
  expect(
    (await check({ ...event.issue, body: "### Run file" }, validateRecord))
      .label,
  ).toBe("Missing attachment");
  expect(
    (
      await check(event.issue, validateRecord, () => {
        throw Error("The run does not match the original submission.");
      })
    ).label,
  ).toBe("File mismatch");
  expect(
    (
      await check(event.issue, validateRecord, () => ({
        body: "{}",
        file: "runs/x.json",
      }))
    ).label,
  ).toBe("Invalid recording");
});
test("an embedded issue passes the same checks and /approve resolves its recording", async () => {
  const record = {
    ...examples[0],
    samples: examples[0].samples.slice(0, 8),
    id: crypto.randomUUID(),
  };
  const draft = await issueDraft(record);
  const issue = {
    ...event.issue,
    body: new URL(draft.url).searchParams.get("body"),
  };
  const result = await check(issue, validateRecord);
  expect(result.label).toBe("Ready for review");
  expect(result.entry.submittedBy).toBe("Pilot");
  expect(approval({ ...approve, issue }, "admin")).toBe(
    await fingerprint(JSON.stringify(recordFor(record))),
  );
});

test("a staged 3D chart is checked as one recording with all voltage layers", async () => {
  const { check } = await import("./check-run.mjs");
  const { recordFor, validateRecord, community } =
    await import("../src/community");
  const { chartLog, chartKind } = await import("../src/charts");
  const log = chartLog({
    kind: chartKind,
    name: "Voltage sweep",
    layers: [3, 3.4, 4.2].map((voltage) => ({
      profile: {
        points: [
          { timeMs: 0, throttle: 0 },
          { timeMs: 500, throttle: 50 },
        ],
      },
      selected: [0],
      samples: [
        { t: 0, voltage, throttle: 0 },
        { t: 500, voltage, throttle: 50 },
      ],
    })),
  });
  const entry = { ...community[0], ...log, id: crypto.randomUUID() };
  const staged = stage(JSON.stringify(recordFor(entry)), event.issue);
  const result = await check(event.issue, validateRecord, () => staged);
  expect(result.label).toBe("Ready for review");
  expect(result.entry.layers).toHaveLength(3);
  expect(result.entry.submittedBy).toBe("Pilot");
});
