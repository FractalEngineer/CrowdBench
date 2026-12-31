import { ChartPlot } from "./ChartLibrary";
import { measurementCount } from "./charts";
import { useEffect, useState } from "react";
import { unpack } from "./issue";
import { validateRecord } from "./community";
import { display, format, setupFields, stator } from "./Setup";
import {
  DEFAULT_CURVE_RADIUS,
  MeasurementsChart,
  MetricSelector,
  ChartSweepButton,
  type Metric,
  type TimeRange,
} from "./MeasurementsChart";
import type { Entry } from "./types";

export function RunPreview({ payload }: { payload: string }) {
  const [preview, set] = useState<{
    entry: Entry;
    body: string;
  }>();
  const [error, fail] = useState(false);
  const [metrics, show] = useState<Metric[]>(["throttle", "thrustG"]);
  const [smooth, setSmooth] = useState(DEFAULT_CURVE_RADIUS);
  const [zoom, setZoom] = useState<TimeRange | undefined>(undefined);
  const [sweepOnly, setSweepOnly] = useState(false);
  function toggleSweepOnly(active: boolean) {
    setSweepOnly(active);
    setZoom(undefined);
  }
  useEffect(() => {
    let live = true;
    async function read() {
      const body = await unpack(payload);
      const entry = validateRecord(body, JSON.parse(body).id + ".json");

      if (live) set({ entry, body });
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
                    {format("kv", String(entry.kv))} KV
                  </h2>
                  <ChartSweepButton
                    active={sweepOnly}
                    onChange={toggleSweepOnly}
                  />
                  <span>Awaiting review</span>
                </div>
                <p>
                  {entry.name} · {measurementCount(entry)} samples
                </p>
                {entry.layers ? (
                  <ChartPlot
                    entries={[entry]}
                    theme="dark"
                    sweepOnly={sweepOnly}
                  />
                ) : (
                  <>
                    <MetricSelector
                      selected={metrics}
                      onChange={show}
                      unit="g"
                      showMotorTelemetry={!!entry.motors.length}
                      smooth={smooth}
                      onSmoothChange={setSmooth}
                      zoomed={!!zoom || sweepOnly}
                      onResetZoom={() => {
                        setZoom(undefined);
                        setSweepOnly(false);
                      }}
                    />
                    <MeasurementsChart
                      series={[entry]}
                      selected={metrics}
                      unit="g"
                      smooth={smooth}
                      zoom={zoom}
                      onZoomChange={setZoom}
                      sweepOnly={sweepOnly}
                    />
                  </>
                )}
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
                  After checking the recording, maintainers can post this
                  comment on the original issue to publish it.
                </p>
                <input
                  readOnly
                  aria-label="Approval command"
                  style={{ width: "100%" }}
                  onFocus={(e) => e.target.select()}
                  value="/approve"
                />
              </section>
            </>
          )}
        </div>
      </main>
    </div>
  );
}
