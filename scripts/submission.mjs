import { createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  appendFileSync,
} from "node:fs";
import { execFileSync } from "node:child_process";
import { pathToFileURL } from "node:url";

export function submissionSource(issue) {
  const body = issue.body ?? "";
  const files = [
    ...new Set(
      body.match(
        /https:\/\/github\.com\/user-attachments\/files\/\d+\/[a-zA-Z0-9._-]+\.json(?=[)\s>]|$)/g,
      ) ?? [],
    ),
  ];
  const embedded = body.includes(
    "https://fractalengineer.github.io/CrowdBench/#review=",
  );
  if (!files.length && !embedded) throw Error("Missing attachment");
  if (files.length + Number(embedded) !== 1) throw Error("Multiple recordings");
  if (embedded) {
    const digest = body.match(/<!-- CrowdBench SHA256 ([a-f0-9]{64}) -->/)?.[1];
    if (!digest) throw Error("Invalid recording");
    return digest;
  }
  return files[0];
}

export function approval(event, permission) {
  const { comment, issue } = event;
  if (
    event.action !== "created" ||
    issue.pull_request ||
    issue.state !== "open" ||
    !["admin", "write", "maintain"].includes(permission)
  )
    throw Error("Only maintainers can approve an open issue.");

  if (comment.body.trim() === "/approve") return submissionSource(issue);
  const inline = comment.body.trim().match(/^\/publish ([a-f0-9]{64})$/);
  if (inline) return inline[1];
  const match = comment.body
    .trim()
    .match(
      /^\/publish (https:\/\/github\.com\/user-attachments\/files\/\d+\/[A-Za-z0-9._-]+\.json)$/,
    );
  if (!match || !issue.body?.includes(match[1]))
    throw Error(
      "Use /publish followed by the exact GitHub JSON attachment link from the issue.",
    );
  return match[1];
}

export function checkedBody(issue, approved, attachment) {
  const links = [
    ...issue.body.matchAll(
      /https:\/\/fractalengineer\.github\.io\/CrowdBench\/#review=([a-zA-Z0-9_-]+)/g,
    ),
  ];
  const checksum = issue.body.match(
    /<!-- CrowdBench SHA256 ([a-f0-9]{64}) -->/,
  )?.[1];
  const inline = /^[a-f0-9]{64}$/.test(approved);
  if (
    inline &&
    (links.length !== 1 || links[0][1].length > 3500 || approved !== checksum)
  )
    throw Error("Expected the exact approved recording link.");
  const text = inline
    ? gunzipSync(Buffer.from(links[0][1], "base64url"), {
        maxOutputLength: 8000000,
      }).toString("utf8")
    : attachment;
  if (
    !text ||
    (!inline && links.length) ||
    (!checksum && issue.body.includes("CrowdBench SHA256")) ||
    (checksum && createHash("sha256").update(text).digest("hex") !== checksum)
  )
    throw Error("The run does not match the original submission.");
  return text;
}
export function stage(body, issue) {
  const record = JSON.parse(body);
  if (!/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/.test(record.id))
    throw Error("Invalid run ID.");
  const submittedBy = issue.user?.login;
  if (typeof submittedBy !== "string" || !submittedBy.trim())
    throw Error("Missing GitHub issue author.");
  const submittedAt = issue.created_at;
  if (typeof submittedAt !== "string" || Number.isNaN(Date.parse(submittedAt)))
    throw Error("Missing submission date.");
  if (typeof record.escFirmware === "string")
    record.escFirmware = record.escFirmware.replaceAll('"', "");
  return {
    file: "runs/" + record.id + ".json",
    body: JSON.stringify({ ...record, submittedBy, submittedAt }),
  };
}
export function loadRun(issue, url = submissionSource(issue)) {
  const attachment = !url.startsWith("https://")
    ? undefined
    : execFileSync(
        "curl",
        [
          "--fail",
          "--silent",
          "--show-error",
          "--location",
          "--max-redirs",
          "3",
          "--proto",
          "=https",
          "--max-filesize",
          "25000000",
          "--max-time",
          "60",
          url,
        ],
        {
          encoding: "utf8",
          maxBuffer: 25000000,
          env: { PATH: process.env.PATH },
        },
      );

  return stage(checkedBody(issue, url, attachment), issue);
}
export function gh(...args) {
  return execFileSync("gh", ["api", ...args], { encoding: "utf8" }).trim();
}
function main() {
  const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, "utf8"));
  const repo = "repos/" + process.env.GITHUB_REPOSITORY;
  if (process.argv[2] === "prepare") {
    const permission = gh(
      repo + "/collaborators/" + event.comment.user.login + "/permission",
      "--jq",
      ".permission",
    );
    const url = approval(event, permission);
    const { file, body: attributed } = loadRun(event.issue, url);
    mkdirSync("runs", { recursive: true });
    writeFileSync(file, attributed, { flag: "wx" });
    appendFileSync(process.env.GITHUB_OUTPUT, "file=" + file + "\n");
  } else if (process.argv[2] === "publish") {
    const file = process.env.RUN_FILE;
    const bytes = readFileSync(file);
    const staged = stage(bytes.toString(), event.issue);
    if (staged.file !== file || staged.body !== bytes.toString())
      throw Error("Invalid filename.");
    // Omitting a blob SHA makes GitHub refuse to overwrite an existing file.
    const current = JSON.parse(gh(repo + "/issues/" + event.issue.number));
    if (
      current.state !== "open" ||
      current.body !== event.issue.body ||
      current.user.login !== event.issue.user.login
    )
      throw Error(
        "Issue changed during review. Check the latest submission before approving again.",
      );
    const request = {
      branch: "main",
      message: "Publish reviewed run from #" + event.issue.number,
      content: bytes.toString("base64"),
    };
    const revision = execFileSync(
      "gh",
      [
        "api",
        "--method",
        "PUT",
        repo + "/contents/" + file,
        "--input",
        "-",
        "--jq",
        ".commit.sha",
      ],
      { input: JSON.stringify(request), encoding: "utf8" },
    ).trim();
    appendFileSync(process.env.GITHUB_OUTPUT, "revision=" + revision + "\n");
  } else throw Error("Expected prepare or publish.");
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href)
  main();
