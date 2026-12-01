import type { TelemetrySample } from '../../shared/types.ts';

/**
 * Performs shortest-angle interpolation between two angles in degrees (wrapping across 0/360).
 */
export function interpolateAngleDeg(aDeg: number, bDeg: number, t: number): number {
  const normA = ((aDeg % 360) + 360) % 360;
  const normB = ((bDeg % 360) + 360) % 360;
  let delta = normB - normA;
  if (delta > 180) delta -= 360;
  if (delta < -180) delta += 360;
  const result = normA + delta * t;
  return ((result % 360) + 360) % 360;
}

/**
 * Interpolates UAV telemetry samples by video timestamp using linear interpolation
 * for position/attitude and shortest-angle interpolation for yaw.
 * Returns null if the telemetry array is empty.
 */
export function interpolateTelemetry(
  samples: TelemetrySample[],
  timestampSec: number,
): TelemetrySample | null {
  if (samples.length === 0) return null;
  const sorted = [...samples].sort((a, b) => a.timestampSec - b.timestampSec);

  if (timestampSec <= sorted[0].timestampSec) {
    return { ...sorted[0], timestampSec };
  }
  const last = sorted[sorted.length - 1];
  if (timestampSec >= last.timestampSec) {
    return { ...last, timestampSec };
  }

  for (let i = 0; i < sorted.length - 1; i++) {
    const a = sorted[i];
    const b = sorted[i + 1];
    if (timestampSec >= a.timestampSec && timestampSec <= b.timestampSec) {
      const span = b.timestampSec - a.timestampSec;
      const t = span > 0 ? (timestampSec - a.timestampSec) / span : 0;

      const groundElevationM =
        a.groundElevationM !== undefined && b.groundElevationM !== undefined
          ? a.groundElevationM + (b.groundElevationM - a.groundElevationM) * t
          : (a.groundElevationM ?? b.groundElevationM);

      return {
        timestampSec,
        lat: a.lat + (b.lat - a.lat) * t,
        lon: a.lon + (b.lon - a.lon) * t,
        heightM: a.heightM + (b.heightM - a.heightM) * t,
        yawDeg: interpolateAngleDeg(a.yawDeg, b.yawDeg, t),
        pitchDeg: a.pitchDeg + (b.pitchDeg - a.pitchDeg) * t,
        rollDeg: a.rollDeg + (b.rollDeg - a.rollDeg) * t,
        groundElevationM,
      };
    }
  }

  return { ...last, timestampSec };
}
