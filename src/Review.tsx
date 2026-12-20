import { useEffect, useRef, useState } from "react";
import { repo, recordFor, validateRecord } from "./community";
import type { Entry } from "./types";
import { stator, display } from "./Setup";
export function Review({ entry, close }: { entry: Entry; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [copied, set] = useState(false);
  const [failed, fail] = useState(false);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  const filename = entry.id + ".json";
  const body = JSON.stringify(recordFor(entry), null, 2);
  let issue = "";
  try {
    validateRecord(body, filename);
    if (
      /^(Simulator|Synthetic example)|· (aborted|interrupted) ·/.test(
        entry.info,
      )
    )
      issue = "Only completed hardware runs can be submitted.";
  } catch (e) {
    issue = (e as Error).message;
  }
  return (
    <dialog className="panel" ref={dialog} onClose={close}>
      <div className="section-heading">
        <h2>Submit for review</h2>
        <button onClick={close}>Close</button>
      </div>
      <strong>{entry.name}</strong> · {stator(entry)} · {entry.kv} KV ·{" "}
      {display(entry, "prop")} · {entry.samples.length} samples
      {issue ? (
        <p role="alert">
          {issue} Check the run and its setup before submitting.
        </p>
      ) : (
        <>
          <p>
            GitHub pull requests are public, even before approval. Check your
            run name, hardware, notes and measurements for private information.
            Your local BetaBench ID and recording date are excluded.
          </p>
          <details open={failed}>
            <summary>Preview public JSON</summary>
            <textarea
              aria-label="Public JSON"
              readOnly
              rows={7}
              value={body}
              onFocus={(e) => e.target.select()}
            />
          </details>
          <ol>
            <li>
              Copy the JSON and open the new file on GitHub. Sign in or fork if
              prompted.
            </li>
            <li>
              Paste into the editor and choose <b>Commit changes</b>. Create a{" "}
              <b>new branch</b> for the change, then open a pull request against
              main.
            </li>
            <li>
              Confirm this is your completed hardware test. Maintainers review
              the setup and trace before merging it into the library.
            </li>
          </ol>
          <div className="actions">
            <button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(body);
                  set(true);
                } catch {
                  fail(true);
                }
              }}
            >
              {copied ? "Copied" : "Copy JSON"}
            </button>
            <a
              className="primary"
              href={
                repo +
                "/new/main?filename=" +
                encodeURIComponent("runs/" + filename)
              }
              target="_blank"
              rel="noreferrer"
            >
              Open GitHub ↗
            </a>
          </div>
          {failed && <p>Copy the JSON manually from the preview above.</p>}
        </>
      )}
    </dialog>
  );
}
