import { measurementCount } from "./charts";
import { repo, recordFor } from "./community";
import type { Entry } from "./types";
import { display, format, stator } from "./Setup";

// Leave room for GitHub to encode the issue URL again as a login return_to.
export const maxLink = 3500;
const viewer = "https://fractalengineer.github.io/CrowdBench/#review=";
export async function fingerprint(body: string) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(body),
  );
  return Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, "0"),
  ).join("");
}
export async function issueDraft(
  entry: Entry,
  body = JSON.stringify(recordFor(entry)),
) {
  const motor = [entry.motorBrand, entry.motor]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const propeller = [
    entry.propBrand,
    display(entry, "prop") + " × " + display(entry, "pitch"),
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
  const heading =
    (entry.layers ? "3D VBat · " + entry.layers.length + " runs · " : "") +
    [
      Array.from(motor).slice(0, 100).join(""),
      stator(entry),
      format("kv", String(entry.kv)) + " KV",
      propeller,
      entry.cells + "S",
    ].join(" · ");
  const digest = await fingerprint(body);
  const link = (data: string) =>
    repo +
    "/issues/new?" +
    new URLSearchParams({
      title: heading,
      body: [
        "### " + heading.replace(/[\\`*_[\]<>@]/g, "\\$&"),
        "",
        measurementCount(entry) +
          " samples · " +
          (entry.samples.at(-1)!.t / 1000).toFixed(2) +
          " s",
        "",
        "I recorded this completed hardware test and agree to publish the data.",
        "",
        data,
        "",
        "GitHub checks this recording automatically. Once it’s marked **Ready for review**, a maintainer can comment `/approve` to publish it.",
        "",
        "<!-- CrowdBench SHA256 " + digest + " -->",
      ].join("\n"),
      labels: "run submission",
    });
  const attachment = link(
    "### Run file\n<!-- Drag the downloaded CrowdBench JSON file here and wait for the upload to finish. -->",
  );
  if (attachment.length > maxLink)
    throw Error(
      "Shorten the motor or propeller manufacturer or model to fit the GitHub issue title.",
    );
  if (typeof CompressionStream !== "undefined" && body.length <= 2000000) {
    const stream = new Blob([body])
      .stream()
      .pipeThrough(new CompressionStream("gzip"));
    const bytes = new Uint8Array(await new Response(stream).arrayBuffer());
    if (bytes.length < maxLink) {
      const payload = btoa(String.fromCharCode(...bytes))
        .replaceAll("+", "-")
        .replaceAll("/", "_")
        .replace(/=+$/, "");
      const inline = link(
        "[Review the full run in CrowdBench](" + viewer + payload + ")",
      );
      if (inline.length <= maxLink)
        return { url: inline, inline: true, attachment };
    }
  }
  return { url: attachment, inline: false, attachment };
}

export async function unpack(payload: string) {
  if (!/^[A-Za-z0-9_-]+$/.test(payload) || payload.length > maxLink)
    throw Error("Invalid recording link.");
  const bytes = Uint8Array.from(
    atob(payload.replaceAll("-", "+").replaceAll("_", "/")),
    (x) => x.charCodeAt(0),
  );
  const stream = new Blob([bytes])
    .stream()
    .pipeThrough(new DecompressionStream("gzip"));
  const raw = await new Response(stream).text();
  if (raw.length > 2000000)
    throw Error("Recording is too large for an inline review.");
  return raw;
}
