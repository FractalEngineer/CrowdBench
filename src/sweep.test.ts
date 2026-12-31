import { describe, expect, it } from "vitest";
import {
  clipSurface,
  displaySurface,
  extrapolateSurface,
  prepareSweep,
  sharedVoltageAxis,
  smoothSurface,
  surface,
  wireGrid,
  type Run,
} from "./sweep";

describe("voltage extrapolation", () => {
  it("builds one shared axis on exact resolution steps between the measured bounds", () => {
    expect(
      sharedVoltageAxis([4.21, 4.0, 3.82, 2.42, 2.41, 4.19, 4.2], 0.2),
    ).toEqual([2.41, 2.6, 2.8, 3, 3.2, 3.4, 3.6, 3.8, 4, 4.2, 4.21]);

    const fine = sharedVoltageAxis([2.41, 4.21], 0.01);
    expect(fine).toHaveLength(181);
    expect(fine[0]).toBe(2.41);
    expect(fine.at(-1)).toBe(4.21);
    expect(fine[1] - fine[0]).toBeCloseTo(0.01, 8);
  });

  it("interpolates inside layers and extrapolates short shared edges", () => {
    const grid = {
      x: [0, 1, 2],
      y: [4.18, 4.2],
      z: [
        [10, 20, null],
        [14, 28, 44],
      ],
    };
    const result = extrapolateSurface(grid, [4.16, 4.19, 4.2, 4.21]);
    expect(result.x).toBe(grid.x);
    expect(result.y).toEqual([4.16, 4.19, 4.2, 4.21]);
    const expected = [
      [6, 12, null],
      [12, 24, null],
      [14, 28, 44],
      [16, 32, null],
    ];
    result.z.forEach((row, i) =>
      row.forEach((value, j) => {
        if (expected[i][j] === null) expect(value).toBeNull();
        else expect(value).toBeCloseTo(expected[i][j], 8);
      }),
    );
  });

  it("keeps fine voltage rows while limiting dense display meshes", () => {
    const grid = {
      x: Array.from({ length: 10 }, (_, i) => i),
      y: [1, 2],
      z: [
        [0, 1, 2, 3, 4, 5, 6, 7, 8, 9],
        [10, 11, 12, 13, 14, 15, 16, 17, 18, 19],
      ],
    };
    const display = displaySurface(grid, 10);
    expect(display.x).toEqual([0, 2, 4, 6, 8, 9]);
    expect(display.y).toEqual(grid.y);
    expect(display.z[0]).toEqual([0, 2, 4, 6, 8, 9]);
  });
});

describe("sweep-only clipping", () => {
  it("keeps only surface columns inside the requested time window", () => {
    const grid = {
      x: [14, 15, 20, 25, 26],
      y: [3.8, 4.2],
      z: [
        [1, 2, 3, 4, 5],
        [10, 20, 30, 40, 50],
      ],
    };
    expect(clipSurface(grid, 15, 25)).toEqual({
      x: [15, 20, 25],
      y: grid.y,
      z: [
        [2, 3, 4],
        [20, 30, 40],
      ],
    });
    expect(clipSurface(grid, 30, 40)).toEqual({
      x: [],
      y: grid.y,
      z: [[], []],
    });
  });
});

describe("surface smoothing", () => {
  it("smooths interior cells while preserving ramps, boundaries and gaps", () => {
    const grid = {
      x: [0, 1, 2, 3, 4],
      y: [3.8, 4.2],
      z: [
        [null, 0, 10, 0, null],
        [0, 1, 2, 3, 4],
        [0, 0, 10, 0, 0],
      ],
    };
    expect(smoothSurface(grid, 0)).toBe(grid);
    const light = smoothSurface(grid, 1);
    expect(light.z[0][2]).toBeLessThan(10);
    expect(light.z[0][2]).toBeGreaterThan(0);
    const smoothed = smoothSurface(grid, 2);
    expect(smoothed.z[0][2]).toBeLessThan(light.z[0][2]!);
    expect(smoothed.x).toEqual(grid.x);
    expect(smoothed.y).toEqual(grid.y);
    expect(smoothed.z[0][0]).toBeNull();
    expect(smoothed.z[0][1]).toBe(0);
    expect(smoothed.z[0][2]).toBeLessThan(10);
    expect(smoothed.z[0][2]).toBeGreaterThan(0);
    expect(smoothed.z[0][3]).toBe(0);
    expect(smoothed.z[0][4]).toBeNull();
    expect(smoothed.z[1][0]).toBe(0);
    expect(smoothed.z[1][1]).toBeCloseTo(1, 8);
    expect(smoothed.z[1][2]).toBeCloseTo(2, 8);
    expect(smoothed.z[1][3]).toBeCloseTo(3, 8);
    expect(smoothed.z[1][4]).toBe(4);
    expect(smoothed.z[2][1]).toBeCloseTo(smoothed.z[2][3]!, 8);
    expect(smoothed.z[2][2]).toBeLessThan(10);
  });
});

describe("wire grid", () => {
  it("samples evenly spaced voltage rows and time columns including both edges", () => {
    const grid = {
      x: Array.from({ length: 100 }, (_, index) => index),
      y: Array.from({ length: 20 }, (_, index) => index),
      z: Array.from({ length: 20 }, () =>
        Array.from({ length: 100 }, (_, index) => index),
      ),
    };
    const wire = wireGrid(grid, 6);
    const numericY = wire.y.filter(
      (value): value is number => typeof value === "number",
    );
    const numericX = wire.x.filter(
      (value): value is number => typeof value === "number",
    );
    expect(new Set(numericY).size).toBe(6);
    expect(Math.min(...numericY)).toBe(0);
    expect(Math.max(...numericY)).toBe(19);
    expect(new Set(numericX).size).toBe(100);
    const verticalX = wire.x
      .slice(6 * (grid.x.length + 1))
      .filter((value): value is number => typeof value === "number");
    expect(new Set(verticalX).size).toBe(48);
    expect(Math.min(...verticalX)).toBe(0);
    expect(Math.max(...verticalX)).toBe(99);
    expect(wire.x.filter((value) => value === null)).toHaveLength(6 + 48);
    const lifted = wireGrid(grid, 6, 0.5);
    expect(lifted.z.find((value) => value !== null)).toBe(0.5);
  });
});

describe("motor telemetry comparison", () => {
  const run = (voltage: number, selected: number[], rpm: number[]): Run => ({
    name: "Run",
    info: "",
    motors: selected,
    selected,
    profile: {
      points: [
        { timeMs: 0, throttle: 0 },
        { timeMs: 100, throttle: 50 },
      ],
    },
    samples: [
      { t: 0, throttle: 0, voltage, rpm },
      { t: 100, throttle: 50, voltage, rpm },
    ],
  });

  it("accepts different physical single motors as matching chart layers", () => {
    const rows = prepareSweep([
      run(3.8, [2], [0, 10, 200, 30]),
      run(4.2, [1], [0, 100, 20, 30]),
    ]);
    expect(rows.map(({ voltage }) => voltage)).toEqual([3.8, 4.2]);
    expect(surface(rows, "rpm", "g", 0).z).toEqual([
      [200, 200],
      [100, 100],
    ]);
  });
});
