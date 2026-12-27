import type { CountryCode } from "@/lib/tax";

/**
 * What the page tells the water. The canvas reads this every frame, so changing it never
 * re-renders React; the country label subscribes to it.
 */
export interface OceanState {
  /** The country the bell turns to face the viewer */
  country: CountryCode;
  /** 0 = drifting, 1 = trades rushing up the tentacles (a wallet is being read) */
  rush: number;
}

let state: OceanState = { country: "IN", rush: 0 };
const listeners = new Set<() => void>();

export const oceanState = () => state;
export function setOcean(next: Partial<OceanState>) {
  const merged = { ...state, ...next };
  if (merged.country === state.country && merged.rush === state.rush) return;
  state = merged;
  listeners.forEach((l) => l());
}
export function onOcean(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Where each country's marker sits (lat, lon), a central point rather than the capital. */
export const PLACE: Record<CountryCode, [number, number]> = {
  IN: [22, 79], US: [39.5, -98], GB: [53, -1.5], DE: [51, 10.4], AU: [-25, 134], CN: [35, 104], FR: [46.6, 2.4], ID: [-2.2, 118],
  JP: [36.5, 138.5], MY: [3.9, 102], NG: [9.3, 8.2], PK: [30, 69.4], PH: [12.5, 122.5], RU: [61, 95], SG: [1.35, 103.8], ZA: [-29, 24.5],
  KR: [36.4, 127.9], LK: [7.7, 80.7], TR: [39, 35.2], AE: [24, 54.2], UA: [49, 31.5], VN: [16, 107.5],
};
