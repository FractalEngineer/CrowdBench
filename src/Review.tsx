import { useEffect, useRef, useState } from "react";
import { repo, recordFor, validateRecord } from "./community";
import type { Entry } from "./types";
import { stator, display } from "./Setup";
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
  const [started, start] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const filename = entry.id + ".json";
  const body = JSON.stringify(recordFor(entry));
  let issue = "";
  try {
    validateRecord(body, filename);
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
      <p>
        GitHub will credit the account you use to create the issue. Your issue
        and file will be public. Check the run name and notes for private
        information.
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
              Submit to download your run and open a prefilled GitHub issue.
              Sign in if prompted.
            </li>
            <li>
              Drag the downloaded <strong>CrowdBench JSON</strong> file into the
              issue. Wait for the upload to finish, then choose{" "}
              <strong>Create issue</strong>.
            </li>
          </ol>

          <div className="actions">
            <a
              className="primary"
              href={issueLink(entry)}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                download();
                start(true);
              }}
            >
              <Github size={16} /> Submit via GitHub ↗
            </a>
            {started && (
              <button onClick={download}>
                <Download size={14} />
                Download again
              </button>
            )}
          </div>

          <p>
            A maintainer will review your run before it appears in the community
            library.
          </p>
        </>
      )}
    </dialog>
  );
}
