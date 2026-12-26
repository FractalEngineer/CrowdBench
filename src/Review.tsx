import { measurementCount } from "./charts";
import { useEffect, useRef, useState, useMemo } from "react";
import { recordFor, validateRecord } from "./community";
import type { Entry } from "./types";
import { stator, display, format } from "./Setup";
import { Download, Github } from "lucide-react";

import { issueDraft } from "./issue";
export function Review({ entry, close }: { entry: Entry; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [draft, set] = useState<Awaited<ReturnType<typeof issueDraft>>>();
  const [failure, fail] = useState("");
  const [fallback, attach] = useState(false);
  const inline = draft?.inline && !fallback;
  const [started, start] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const filename = entry.id + ".json";
  const body = useMemo(() => JSON.stringify(recordFor(entry)), [entry]);
  const issue = useMemo(() => {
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
    return issue;
  }, [body, entry.info, filename]);
  useEffect(() => {
    let live = true;
    if (!issue)
      issueDraft(entry, body)
        .then((d) => {
          if (live) set(d);
        })
        .catch((e) => {
          if (live) fail(e.message);
        });
    return () => {
      live = false;
    };
  }, [entry, body, issue]);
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
      <strong>
        {entry.motorBrand} {entry.motor}
      </strong>{" "}
      · {stator(entry)} · {format("kv", String(entry.kv))} KV ·{" "}
      {display(entry, "prop")} ·{" "}
      {entry.layers && entry.layers.length + " voltage layers · "}
      {measurementCount(entry)} samples
      <p>
        GitHub will credit the account you use to create the issue. Your issue
        and data will be public. Check the title and notes for private
        information.
      </p>
      <details>
        <summary>Preview public JSON</summary>
        <textarea aria-label="Public JSON" readOnly rows={6} value={body} />
      </details>
      {issue || failure ? (
        <p role="alert">{issue || failure}</p>
      ) : !draft ? (
        <p>Preparing submission…</p>
      ) : (
        <>
          {inline ? (
            <p>
              The full recording is included in the issue link and may appear in
              your browser history. Sign in if prompted, then choose{" "}
              <strong>Create issue</strong>. No attachment is needed.
            </p>
          ) : (
            <>
              <p>
                {!fallback &&
                  "This recording is too large for the issue link. "}{" "}
                CrowdBench will check that the attached file matches your
                recording before publication.
              </p>
              <ol>
                <li>
                  Submit to download your recording and open a prefilled GitHub
                  issue. Sign in if prompted.
                </li>
                <li>
                  Drag the downloaded <strong>CrowdBench JSON</strong> file into
                  the issue. Wait for the upload to finish, then choose{" "}
                  <strong>Create issue</strong>.
                </li>
              </ol>
            </>
          )}

          <div className="actions">
            <a
              className="primary"
              href={inline ? draft.url : draft.attachment}
              target="_blank"
              rel="noreferrer"
              onClick={() => {
                if (!inline) download();
                start(true);
              }}
            >
              <Github size={16} /> Submit via GitHub ↗
            </a>
            {inline && (
              <button
                onClick={() => {
                  attach(true);
                  start(false);
                }}
              >
                Use a file instead
              </button>
            )}
            {!inline && started && (
              <button onClick={download}>
                <Download size={14} />
                Download again
              </button>
            )}
          </div>

          <p>
            Check the issue label after submission. If the file is missing or
            does not match, edit the original issue description and attach the
            correct JSON. GitHub will check again.
          </p>
        </>
      )}
    </dialog>
  );
}
