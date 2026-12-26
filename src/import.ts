import { chartKind, chartLog } from "./charts";
import { setupValues } from "./Setup";
import { normalize, parse, type Log } from "./types";

export function parseImport(text: string, filename: string): Log {
  if (!text.trimStart().startsWith("{")) return parse(text, filename);
  const raw = JSON.parse(text);
  const chart = raw?.kind === chartKind;
  const log = chart
    ? chartLog(raw)
    : normalize(raw, filename.replace(/\.(csv|json)$/i, ""));
  if (raw.cells && raw.esc && (raw.id || chart)) {
    Object.assign(log, setupValues(raw));
    if (!chart)
      Object.assign(log, {
        info: String(raw.info ?? ""),
        motorConnection:
          raw.motorConnection === "Plugged" ||
          raw.motorConnection === "Soldered"
            ? raw.motorConnection
            : Number(raw.diameter) >= 12
              ? "Soldered"
              : "Plugged",
        submittedAt:
          typeof raw.submittedAt === "string" &&
          !Number.isNaN(Date.parse(raw.submittedAt))
            ? raw.submittedAt
            : undefined,
      });
  }
  return log;
}
