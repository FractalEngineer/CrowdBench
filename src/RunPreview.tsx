import { useEffect, useState } from "react";
import { fingerprint, unpack } from "./issue";
import { validateRecord } from "./community";
import { display, setupFields, stator } from "./Setup";
import {
  MeasurementsChart,
  MetricSelector,
  type Metric,
} from "./MeasurementsChart";
import type { Entry } from "./types";

export function RunPreview({ payload }: { payload: string }) {
  const [preview, set] = useState<{
    entry: Entry;
    body: string;
    digest: string;
  }>();
  const [error, fail] = useState(false);
  const [metrics, show] = useState<Metric[]>(["throttle", "thrustG"]);
  useEffect(() => {
    let live = true;
    async function read() {
      const body = await unpack(payload);
      const entry = validateRecord(body, JSON.parse(body).id + ".json");
      const digest = await fingerprint(body);
      if (live) set({ entry, body, digest });
    }
    read().catch(() => {
      if (live) fail(true);
    });
    return () => {
      live = false;
    };
  }, [payload]);
  const entry = preview?.entry;
  return (
    <div
      className="app-shell"
      data-theme={localStorage.theme === "light" ? "light" : "dark"}
    >
      <main>
        <header className="topbar">
          <h1>Run review</h1>
          <a href="./">Open CrowdBench ↗</a>
        </header>
        <div className="content">
          {error ? (
            <p role="alert">
              This run link is incomplete or invalid. Ask for the JSON
              attachment.
            </p>
          ) : !entry || !preview ? (
            <p>Opening recording…</p>
          ) : (
            <>
              <section className="panel">
                <div className="section-heading">
                  <h2>
                    {entry.motorBrand} {entry.motor} · {stator(entry)} ·{" "}
                    {entry.kv} KV
                  </h2>
                  <span>Awaiting review</span>
                </div>
                <p>
                  {entry.name} · {entry.samples.length} samples
                </p>
                <MetricSelector
                  selected={metrics}
                  onChange={show}
                  unit="g"
                  showMotorTelemetry={!!entry.motors.length}
                />
                <MeasurementsChart
                  series={[entry]}
                  selected={metrics}
                  unit="g"
                />
              </section>
              <section className="panel">
                <h2>Test setup</h2>
                <dl className="setup-grid">
                  {(
                    Object.keys(setupFields) as (keyof typeof setupFields)[]
                  ).map((k) => (
                    <div key={k}>
                      <dt>{setupFields[k]}</dt>
                      <dd style={{ margin: 0, overflowWrap: "anywhere" }}>
                        {display(entry, k)}
                      </dd>
                    </div>
                  ))}
                </dl>
                <details>
                  <summary>Full JSON</summary>
                  <textarea readOnly rows={8} value={preview.body} />
                </details>
                <p>
                  Maintainers can approve this exact recording by posting the
                  following comment on the original issue.
                </p>
                <input
                  readOnly
                  aria-label="Approval command"
                  style={{ width: "100%" }}
                  onFocus={(e) => e.target.select()}
                  value={"/publish " + preview.digest}
                />
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
