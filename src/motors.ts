import type { Sample } from "./types";

function sortedSelection(selected: number[] | undefined) {
  return [...(selected ?? [])].sort((a, b) => a - b);
}

export function sameMotorSelection(
  left: number[] | undefined,
  right: number[] | undefined,
) {
  if (left?.length === 1 && right?.length === 1) return true;
  return (
    JSON.stringify(sortedSelection(left)) ===
    JSON.stringify(sortedSelection(right))
  );
}

export function motorChannelSource(
  selected: number[] | undefined,
  channel: number,
) {
  const motors = sortedSelection(selected);
  if (!motors.length) return channel;
  if (motors.length === 1) return motors[0];
  return motors[channel];
}

export function remapSampleMotorChannels(
  sample: Sample,
  selected: number[] | undefined,
): Sample {
  const motors = sortedSelection(selected);
  if (!motors.length) return sample;
  const channel = (values: (number | undefined)[] | undefined) =>
    values ? motors.map((motor) => values[motor]) : undefined;
  return {
    ...sample,
    rpm: channel(sample.rpm),
    escTemperature: channel(sample.escTemperature),
    escTelemetryInvalidPct: channel(sample.escTelemetryInvalidPct),
    escTelemetryRejected: channel(sample.escTelemetryRejected),
  };
}
