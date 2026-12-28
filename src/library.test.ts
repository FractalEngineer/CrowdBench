import { test, expect } from "vitest";
import { libraryRows } from "./library";
import { matches } from "./Setup";
import { examples } from "./types";
const local = {
  ...examples[0],
  id: "original",
  submittedBy: undefined,
  submittedAt: "2026-12-19T12:00:00Z",
};
const published = {
  ...local,
  id: "public-original",
  submittedBy: "Pilot",
  submittedAt: "2026-12-20T17:34:30Z",
};
test("publication follows the repository ID while keeping the two sources distinct", () => {
  const [copy, remote] = libraryRows([
    { ...local, notes: "new calibration" },
    published,
  ]);
  expect(copy).toMatchObject({
    source: "Local",
    status: "Published",
    edited: true,
    submittedBy: "Pilot",
    submittedAt: "2026-12-20T17:34:30Z",
  });
  expect(remote).toMatchObject({
    source: "Community",
    status: "Published",
    edited: false,
    submittedAt: "2026-12-20T17:34:30Z",
  });
  expect(
    matches(copy, {
      source: "Local",
      status: "Published",
      submittedBy: "Pilot",
    }),
  ).toBe(true);
  expect(matches(remote, { source: "Local" })).toBe(false);
  expect(libraryRows([local])[0].status).toBe("Unpublished");
  expect(libraryRows([local])[0].submittedAt).toBe("2026-12-19T12:00:00Z");
});
test("only unambiguous restored copies with matching setup and measurements inherit publication", () => {
  const restored = { ...local, id: "restored" };
  expect(libraryRows([restored, published])[0].publishedCopy).toBe(published);
  const other = { ...published, id: "public-second" };
  expect(libraryRows([restored, published, other])[0].status).toBe(
    "Unpublished",
  );
  expect(libraryRows([{ ...restored, prop: 4 }, published])[0].status).toBe(
    "Unpublished",
  );
  const changed = structuredClone(restored);
  changed.samples[8].current = 100;
  expect(libraryRows([changed, published])[0].status).toBe("Unpublished");
  const singleMotor = { ...restored, motors: [2] };
  const otherMotor = { ...published, motors: [3] };
  expect(libraryRows([singleMotor, otherMotor])[0].publishedCopy).toBe(
    otherMotor,
  );
});
