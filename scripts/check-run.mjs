import { appendFileSync, existsSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { createServer } from "vite";
import { loadRun, gh } from "./submission.mjs";

export const statuses = {
  "Missing attachment": [
    "d93f0b",
    "Edit the issue description and drag in the downloaded CrowdBench JSON.",
  ],
  "Multiple recordings": [
    "d93f0b",
    "Keep exactly one recording in the issue description.",
  ],
  "File mismatch": [
    "d93f0b",
    "Replace the attachment with the exact JSON downloaded for this issue.",
  ],
  "Invalid recording": [
    "d93f0b",
    "Check the JSON and setup, then update the issue from CrowdBench.",
  ],
  "Attachment unavailable": [
    "fbca04",
    "Check the file link and save the issue again to retry.",
  ],
  "Already published": [
    "6e7781",
    "A run with this ID is already in the library.",
  ],
  "Ready for review": [
    "16833b",
    "After reviewing the run, a maintainer can comment /approve to publish.",
  ],
};

export async function check(issue, validate, load = loadRun) {
  try {
    const { file, body } = load(issue);
    const entry = validate(body, file.slice(5), true);
    if (existsSync(file)) return { label: "Already published" };
    return { label: "Ready for review", entry };
  } catch (error) {
    if (Object.hasOwn(statuses, error.message)) return { label: error.message };
    if (error.message === "The run does not match the original submission.")
      return { label: "File mismatch" };
    if (error.message.startsWith("Command failed: curl"))
      return { label: "Attachment unavailable" };
    return { label: "Invalid recording" };
  }
}

function summary({ label, entry }) {
  const lines = ["## " + label, statuses[label][1]];
  if (entry) {
    const samples =
      entry.layers?.flatMap((layer) => layer.samples) ?? entry.samples;
    lines.push(
      "",
      (entry.layers ? "3D VBat · " + entry.layers.length + " layers · " : "") +
        samples.length +
        " samples · " +
        (entry.samples.at(-1).t / 1000).toFixed(2) +
        " s · " +
        entry.kv +
        " KV · " +
        entry.cells +
        "S",
      "",
      "| Measurement | Minimum | Maximum |",
      "|---|---:|---:|",
    );
    for (const [key, name] of Object.entries({
      throttle: "Throttle (%)",
      voltage: "Voltage (V)",
      current: "Current (A)",
      power: "Power (W)",
      thrustG: "Thrust (g)",
    })) {
      let low = Infinity,
        high = -Infinity;
      for (const sample of samples)
        if (Number.isFinite(sample[key])) {
          low = Math.min(low, sample[key]);
          high = Math.max(high, sample[key]);
        }
      if (low !== Infinity)
        lines.push(
          "| " + name + " | " + low.toFixed(2) + " | " + high.toFixed(2) + " |",
        );
    }
  }
  return lines.join("\n") + "\n";
}

async function main() {
  const number = process.env.ISSUE_NUMBER;
  if (!/^[1-9]\d*$/.test(number)) throw Error("Invalid issue number");
  const repo = "repos/" + process.env.GITHUB_REPOSITORY;
  const path = repo + "/issues/" + number;
  const issue = JSON.parse(gh(path));
  if (issue.pull_request || issue.state !== "open") return;
  const server = await createServer({
    server: { middlewareMode: true, hmr: false },
    appType: "custom",
    optimizeDeps: { noDiscovery: true },
  });
  let result;
  try {
    const { validateRecord } = await server.ssrLoadModule("/src/community.ts");
    result = await check(issue, validateRecord);
  } finally {
    await server.close();
  }
  console.log(summary(result));
  if (process.env.GITHUB_STEP_SUMMARY)
    appendFileSync(process.env.GITHUB_STEP_SUMMARY, summary(result));
  if (process.argv.includes("--dry-run")) return;
  const latest = JSON.parse(gh(path));
  if (latest.body !== issue.body || latest.state !== "open") return;
  const labels = latest.labels.map((l) => l.name);
  const target = result.label;
  if (!labels.includes(target))
    gh(path + "/labels", "-X", "POST", "-F", "labels[]=" + target);
  for (const old of labels)
    if (Object.hasOwn(statuses, old) && old !== target)
      gh(path + "/labels/" + encodeURIComponent(old), "-X", "DELETE");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  await main();
