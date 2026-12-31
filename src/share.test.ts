import { describe, expect, it } from "vitest";
import { parseShareState, shareUrl, type ShareState } from "./share";

describe("chart share links", () => {
  it("round trips a run comparison, zoom, smoothing and pinned point", () => {
    const state: ShareState = {
      view: "runs",
      ids: ["public-20a0d6ab-0614-457d-95e9-b8078cd1ca99", "local-run-b", "2"],
      metrics: ["throttle", "thrustG", "efficiency"],
      sweepOnly: true,
      smooth: 4,
      zoom: [15.25, 22.75],
      point: { seconds: 18.125, yRatio: 0.48 },
    };
    const link = shareUrl(
      state,
      "https://fractalengineer.github.io/CrowdBench/?theme=dark#review=old",
    );
    const url = new URL(link);
    expect(url.pathname).toBe("/CrowdBench/");
    expect(url.searchParams.get("theme")).toBe("dark");
    expect(url.hash).toBe(
      "#r=20a0d6ab-0614-457d-95e9-b8078cd1ca99,~local-run-b,~2;m=31;f=9;z=15.25,22.75;p=18.125,0.48",
    );
    expect(parseShareState(url.hash)).toEqual(state);
  });

  it("round trips a 3D setup, smoothing, camera, extrapolation and locked point", () => {
    const state: ShareState = {
      view: "charts",
      ids: ["public-chart-a", "public-chart-b"],
      metrics: ["thrustG", "efficiency"],
      sweepOnly: true,
      smooth: 2,
      chart: {
        camera: {
          eye: { x: -0.90062, y: -0.41693, z: 2.22206 },
          up: { x: 0, y: 0, z: 1 },
          center: { x: 0, y: 0, z: 0 },
          projection: { type: "orthographic" },
        },
        aspectratio: { x: 1.5, y: 0.89, z: 0.72 },
        motor: 1,
        voltageResolution: 0.2,
        point: { seconds: 22.32, voltage: 3.8, layer: 0 },
      },
    };
    const url = new URL(shareUrl(state, "http://127.0.0.1:5192/CrowdBench/"));
    expect(url.hash).toBe(
      "#c=chart-a,chart-b;m=30;f=5;x=0.2;mo=1;c=-0.90062,-0.41693,2.22206;a=1.5,0.89,0.72;p=22.32,3.8,0",
    );
    expect(parseShareState(url.hash)).toEqual(state);
  });

  it("rejects invalid hashes and drops malformed optional fields", () => {
    expect(parseShareState("?view=runs&ids=a&metrics=thrustG")).toBeUndefined();
    expect(parseShareState("#x=unknown")).toBeUndefined();
    expect(parseShareState("#r=good-id;m=zz;f=0")).toBeUndefined();
    expect(parseShareState("#r=good-id,good-id;m=10;f=1;z=8,4;p=2,2")).toEqual({
      view: "runs",
      ids: ["public-good-id"],
      metrics: ["thrustG"],
      sweepOnly: true,
      smooth: 0,
      point: { seconds: 2 },
    });
    expect(
      parseShareState("#c=chart-a;m=0;f=0;x=0.3;c=bad;a=1,2;p=bad"),
    ).toEqual({
      view: "charts",
      ids: ["public-chart-a"],
      metrics: [],
      sweepOnly: false,
      smooth: 0,
      chart: { motor: 0 },
    });
  });

  it("reads old boolean smooth links and rejects an out-of-range radius", () => {
    expect(parseShareState("#r=good-id;m=0;f=2")).toMatchObject({
      sweepOnly: false,
      smooth: 1,
    });
    expect(parseShareState("#r=good-id;m=0;f=3")).toMatchObject({
      sweepOnly: true,
      smooth: 1,
    });
    expect(parseShareState("#r=good-id;m=0;f=21")).toBeTruthy();
    expect(parseShareState("#r=good-id;m=0;f=22")).toBeUndefined();
  });

  it("removes legacy query parameters and preserves unrelated ones", () => {
    const stale =
      "http://localhost/CrowdBench/?theme=dark&view=charts&ids=a&metrics=thrustG&motor=2&extrap=0.1&camera=%7B%7D&point=20,3.8,0#old";
    const link = new URL(
      shareUrl(
        {
          view: "runs",
          ids: ["local-run-a"],
          metrics: ["current"],
          sweepOnly: false,
          smooth: 0,
        },
        stale,
      ),
    );
    expect(link.searchParams.get("theme")).toBe("dark");
    for (const key of ["view", "ids", "metrics", "motor", "extrap", "camera"])
      expect(link.searchParams.has(key)).toBe(false);
    expect(link.hash).toBe("#r=~local-run-a;m=4;f=0");
    expect(parseShareState(link.hash)).toEqual({
      view: "runs",
      ids: ["local-run-a"],
      metrics: ["current"],
      sweepOnly: false,
      smooth: 0,
    });
  });

  it("keeps default comparison links compact", () => {
    const runLink = new URL(
      shareUrl(
        {
          view: "runs",
          ids: [
            "public-20a0d6ab-0614-457d-95e9-b8078cd1ca99",
            "public-a57c7659-9ee8-4cae-9d8f-247db09d27a6",
          ],
          metrics: ["throttle", "current", "power", "thrustG", "efficiency"],
          sweepOnly: false,
          smooth: 0,
        },
        "https://fractalengineer.github.io/CrowdBench/",
      ),
    );
    expect(runLink.hash).toBe(
      "#r=20a0d6ab-0614-457d-95e9-b8078cd1ca99,a57c7659-9ee8-4cae-9d8f-247db09d27a6;m=3d;f=0",
    );
    expect(runLink.toString().length).toBeLessThan(150);

    const chartLink = new URL(
      shareUrl(
        {
          view: "charts",
          ids: [
            "public-184cf282-c3d6-4fb4-89e1-4ae78e12ee4d",
            "public-f90dd58c-868a-4c54-a522-db35315df2d5",
          ],
          metrics: ["thrustG", "efficiency"],
          sweepOnly: false,
          smooth: 0,
          chart: { motor: 0 },
        },
        "https://fractalengineer.github.io/CrowdBench/",
      ),
    );
    expect(chartLink.hash).toBe(
      "#c=184cf282-c3d6-4fb4-89e1-4ae78e12ee4d,f90dd58c-868a-4c54-a522-db35315df2d5;m=30",
    );
    expect(chartLink.toString().length).toBeLessThan(150);
  });
});
