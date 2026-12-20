export const loadUnits = {
  g: { label: "g", factor: 1 },
  kg: { label: "kg", factor: 0.001 },
  N: { label: "N", factor: 0.00980665 },
  lbf: { label: "lbf", factor: 0.00220462262185 },
} as const;
export type LoadUnit = keyof typeof loadUnits;
