import { setupKeys } from "./Setup";
import { sameMotorSelection } from "./motors";
import { sameTrace, type Entry } from "./types";

// Repository IDs use a separate namespace so both copies can be selected.
export const isCommunity = (entry: Entry) => entry.id.startsWith("public-");
export function libraryRows(entries: Entry[], demo = false) {
  const published = entries.filter(isCommunity);
  const byId = new Map(published.map((e) => [e.id.slice(7), e]));
  const byLength = new Map<number, Entry[]>();
  for (const e of published) {
    const size = e.samples.length;
    if (!byLength.has(size)) byLength.set(size, []);
    byLength.get(size)!.push(e);
  }
  return entries.map((entry) => {
    const remote = isCommunity(entry);
    // Restoring a JSON backup creates a fresh local ID. Only fall back to a
    // trace match when there is enough information to distinguish recordings.
    const matches =
      remote || byId.has(entry.id)
        ? []
        : (byLength
            .get(entry.samples.length)
            ?.filter(
              (e) =>
                setupKeys.every((k) => k === "notes" || e[k] === entry[k]) &&
                sameMotorSelection(e.motors, entry.motors) &&
                sameTrace(e.samples, entry.samples) &&
                e.layers?.length === entry.layers?.length &&
                (!e.layers ||
                  e.layers.every((layer, i) =>
                    sameTrace(layer.samples, entry.layers![i].samples),
                  )),
            ) ?? []);
    const publishedCopy = remote
      ? entry
      : (byId.get(entry.id) ?? (matches.length === 1 ? matches[0] : undefined));
    const edited =
      !!publishedCopy &&
      !remote &&
      (entry.name !== publishedCopy.name ||
        setupKeys.some((k) => entry[k] !== publishedCopy[k]));
    return {
      ...entry,
      entry,
      publishedCopy,
      edited,
      source: demo ? "Example" : remote ? "Community" : "Local",
      status: demo ? "Example" : publishedCopy ? "Published" : "Unpublished",
      submittedBy: publishedCopy?.submittedBy,
      submittedAt: publishedCopy?.submittedAt ?? entry.submittedAt,
    };
  });
}
export type LibraryRow = ReturnType<typeof libraryRows>[number];
