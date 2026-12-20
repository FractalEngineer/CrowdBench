import { useEffect, useRef, useState } from "react";
import { repo, recordFor, validateRecord } from "./community";
import type { Entry } from "./types";
import { stator, display, usernamePattern } from "./Setup";
import { Download, Github } from "lucide-react";

export function issueLink(entry: Entry) {
  const title =
    "[Run] " +
    stator(entry) +
    " · " +
    entry.kv +
    " KV · " +
    display(entry, "prop") +
    " × " +
    display(entry, "pitch") +
    " · " +
    entry.cells +
    "S";
  const body = [
    "### CrowdBench run",
    "Submitted by: " + entry.submittedBy,
    "",
    title.slice(6) + " · " + entry.samples.length + " samples",
    "",
    "I recorded this completed hardware test and agree to publish the attached data.",
    "",
    "### Run file",
    "<!-- Drag the downloaded CrowdBench JSON file here. Wait for the upload to finish before creating the issue. -->",
    "",
  ].join("\n");
  return (
    repo +
    "/issues/new?" +
    new URLSearchParams({ title, body, labels: "run submission" })
  );
}

export function Review({ entry, close }: { entry: Entry; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [username, change] = useState(
    entry.submittedBy || localStorage.getItem("crowdbench-username") || "",
  );
  const [started, start] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const submittedBy = username.trim().replace(/^@/, "");
  const run = { ...entry, submittedBy };
  const filename = entry.id + ".json";
  const body = JSON.stringify(recordFor(run));
  let issue = "";
  try {
    if (usernamePattern.test(submittedBy)) validateRecord(body, filename);
    if (new Blob([body]).size > 25000000)
      issue = "This recording exceeds GitHub’s 25 MB attachment limit.";
    if (
      /^(Simulator|Synthetic example)|· (aborted|interrupted) ·/.test(
        entry.info,
      )
    )
      issue = "Only completed hardware runs can be submitted.";
  } catch (e) {
    issue = (e as Error).message;
  }
  function download() {
    const a = document.createElement("a");
    a.href = URL.createObjectURL(
      new Blob([body], { type: "application/json" }),
    );
    a.download = "CrowdBench-" + filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <dialog className="panel" ref={dialog} onClose={close}>
      <div className="section-heading">
        <h2>Submit for review</h2>
        <button onClick={close}>Close</button>
      </div>
      <strong>{entry.name}</strong> · {stator(entry)} · {entry.kv} KV ·{" "}
      {display(entry, "prop")} · {entry.samples.length} samples
      <label className="submit-user">
        Submitted by
        <input
          autoComplete="username"
          placeholder="GitHub username"
          value={username}
          onChange={(e) => {
            change(e.target.value);
            start(false);
          }}
        />
      </label>
      <p>
        Use the GitHub username you’ll submit with. Your issue and attachment
        will be public. Check the run name and notes for private information.
      </p>
      <details>
        <summary>Preview public JSON</summary>
        <textarea aria-label="Public JSON" readOnly rows={6} value={body} />
      </details>
      {issue ? (
        <p role="alert">{issue}</p>
      ) : (
        <>
          <ol>
            <li>
              Use the button below to download your run and open a prefilled
              GitHub issue.
            </li>
            <li>
              Drag the downloaded <strong>CrowdBench JSON</strong> file into the
              issue. Wait for the upload to finish, then choose{" "}
              <strong>Create issue</strong>.
            </li>
          </ol>
          {usernamePattern.test(submittedBy) ? (
            <div className="actions">
              <a
                className="primary"
                href={issueLink(run)}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  download();
                  start(true);
                }}
              >
                <Github size={16} /> Download &amp; open issue ↗
              </a>
              {started && (
                <button onClick={download}>
                  <Download size={14} />
                  Download again
                </button>
              )}
            </div>
          ) : (
            <p>Enter your GitHub username to continue.</p>
          )}
          <p>
            A maintainer will review your run before it appears in the community
            library.
          </p>
        </>
      )}
    </dialog>
  );
}
