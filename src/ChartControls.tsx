import { useEffect, useRef, useState } from "react";
import { Maximize2, Minimize2, Share2 } from "lucide-react";

async function copyText(value: string) {
  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(value);
      return true;
    }
  } catch {
    /* Fall through to the selection-based copy path. */
  }
  const field = document.createElement("textarea");
  field.value = value;
  field.readOnly = true;
  field.style.position = "fixed";
  field.style.opacity = "0";
  field.style.left = "-9999px";
  document.body.appendChild(field);
  field.focus();
  field.select();
  let copied = false;
  try {
    copied = document.execCommand("copy");
  } catch {
    copied = false;
  }
  field.remove();
  return copied;
}

export function ChartShareButton({ createLink }: { createLink: () => string }) {
  const [notice, setNotice] = useState<string>();
  const [manualLink, setManualLink] = useState<string>();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const timerRef = useRef<number | undefined>(undefined);
  useEffect(
    () => () => {
      if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    },
    [],
  );
  useEffect(() => {
    const dialog = dialogRef.current;
    if (manualLink && dialog && !dialog.open) dialog.showModal();
  }, [manualLink]);
  function showNotice(message: string) {
    setNotice(message);
    if (timerRef.current !== undefined) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => setNotice(undefined), 2600);
  }
  async function share() {
    const link = createLink();
    if (await copyText(link)) showNotice("Link copied");
    else {
      setManualLink(link);
      showNotice("Clipboard unavailable");
    }
  }
  async function copyManual() {
    if (!manualLink) return;
    if (await copyText(manualLink)) {
      setManualLink(undefined);
      showNotice("Link copied");
    } else showNotice("Select the link and copy it manually");
  }
  return (
    <>
      <button
        type="button"
        className="chart-heading-action chart-share-button"
        onClick={() => void share()}
        title="Copy a link that opens this exact chart setup"
      >
        <Share2 size={13} aria-hidden="true" />
        Share
      </button>
      {notice && (
        <div className="chart-share-toast" role="status">
          {notice}
        </div>
      )}
      {manualLink !== undefined && (
        <dialog
          ref={dialogRef}
          className="panel share-dialog"
          onClose={() => setManualLink(undefined)}
        >
          <div className="share-dialog-head">
            <strong>Share chart</strong>
            <button type="button" onClick={() => setManualLink(undefined)}>
              Close
            </button>
          </div>
          <p>
            Copy this link to open the same selected runs, measurements, chart
            controls and selected point.
          </p>
          <input
            readOnly
            aria-label="Share link"
            value={manualLink}
            onFocus={(event) => event.currentTarget.select()}
          />
          <div className="actions">
            <button
              type="button"
              className="primary"
              onClick={() => void copyManual()}
            >
              Copy link
            </button>
          </div>
        </dialog>
      )}
    </>
  );
}

export function ChartFullscreenButton({
  active,
  disabled = false,
  onChange,
}: {
  active: boolean;
  disabled?: boolean;
  onChange: (active: boolean) => void;
}) {
  return (
    <button
      type="button"
      className="chart-heading-action chart-fullscreen-button"
      aria-pressed={active}
      disabled={disabled}
      onClick={() => onChange(!active)}
      title={
        active
          ? "Exit full screen (Esc)"
          : "Expand this chart to fill the screen"
      }
    >
      {active ? (
        <Minimize2 size={13} aria-hidden="true" />
      ) : (
        <Maximize2 size={13} aria-hidden="true" />
      )}
      {active ? "Exit full screen" : "Full screen"}
    </button>
  );
}

export function useChartFullscreen() {
  const [active, setActive] = useState(false);
  useEffect(() => {
    if (!active) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const key = (event: KeyboardEvent) => {
      if (event.key === "Escape") setActive(false);
    };
    window.addEventListener("keydown", key);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", key);
    };
  }, [active]);
  return [active, setActive] as const;
}
