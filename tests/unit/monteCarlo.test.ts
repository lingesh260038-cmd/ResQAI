import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraIntrinsics, TelemetrySample } from '../../shared/types.ts';
import { runMonteCarloSensitivity } from '../../src/lib/monteCarlo.ts';

const BASE_TELEMETRY: TelemetrySample = {
  timestampSec: 0,
  lat: 13.0124,
  lon: 80.2286,
  heightM: 110,
  yawDeg: 45,
  pitchDeg: -55,
  rollDeg: 0,
  groundElevationM: 0,
};

const BASE_INTRINSICS: CameraIntrinsics = {
  fx: 920,
  fy: 920,
  cx: 640,
  cy: 360,
  calibrationWidth: 1280,
  calibrationHeight: 720,
};

describe('Monte Carlo Georeferencing Sensitivity (runMonteCarloSensitivity)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('produces zero dispersion when all noise sigmas are zero and labels output SIMULATED SAMPLE', () => {
    const res = runMonteCarloSensitivity({
      telemetry: BASE_TELEMETRY,
      intrinsics: BASE_INTRINSICS,
      frameWidth: 1280,
      frameHeight: 720,
      pixelX: 640,
      pixelY: 360,
      gnssSigmaM: 0,
      altitudeSigmaM: 0,
      angleSigmaDeg: 0,
      trials: 25,
    });

    expect(res.source).toBe('SIMULATED SAMPLE');
    expect(res.trialsCompleted).toBe(25);
    expect(res.rejectedCount).toBe(0);
    expect(res.meanErrorM).toBe(0);
    expect(res.medianErrorM).toBe(0);
    expect(res.p95ErrorM).toBe(0);
    expect(res.maxErrorM).toBe(0);
    expect(res.within10mPct).toBe(100);
    expect(res.samplesM).toHaveLength(25);
  });

  it('returns zero completed trials and counts all trials rejected when baseline ray points above horizon', () => {
    const res = runMonteCarloSensitivity({
      telemetry: { ...BASE_TELEMETRY, pitchDeg: 15 },
      intrinsics: BASE_INTRINSICS,
      frameWidth: 1280,
      frameHeight: 720,
      pixelX: 640,
      pixelY: 360,
      gnssSigmaM: 2,
      altitudeSigmaM: 1,
      angleSigmaDeg: 1,
      trials: 40,
    });

    expect(res.source).toBe('SIMULATED SAMPLE');
    expect(res.trialsCompleted).toBe(0);
    expect(res.rejectedCount).toBe(40);
    expect(res.meanErrorM).toBe(0);
    expect(res.samplesM).toEqual([]);
  });

  it('handles zero trials cleanly without NaN or division-by-zero errors', () => {
    const res = runMonteCarloSensitivity({
      telemetry: BASE_TELEMETRY,
      intrinsics: BASE_INTRINSICS,
      frameWidth: 1280,
      frameHeight: 720,
      pixelX: 640,
      pixelY: 360,
      gnssSigmaM: 2.5,
      altitudeSigmaM: 1.5,
      angleSigmaDeg: 1.0,
      trials: 0,
    });

    expect(res.trialsCompleted).toBe(0);
    expect(res.rejectedCount).toBe(0);
    expect(res.meanErrorM).toBe(0);
    expect(res.within10mPct).toBe(0);
    expect(res.samplesM).toEqual([]);
  });

  it('aggregates sorted percentiles, caps returned samples to 200, and tracks rejected near-horizon perturbations', () => {
    let callIdx = 0;
    vi.spyOn(Math, 'random').mockImplementation(() => {
      callIdx += 1;
      // Deterministic pseudo-uniform values in (0.05, 0.95)
      return 0.05 + ((callIdx * 0.173) % 0.9);
    });

    const res = runMonteCarloSensitivity({
      telemetry: { ...BASE_TELEMETRY, pitchDeg: -8 },
      intrinsics: BASE_INTRINSICS,
      frameWidth: 1280,
      frameHeight: 720,
      pixelX: 640,
      pixelY: 360,
      gnssSigmaM: 2.5,
      altitudeSigmaM: 2.0,
      angleSigmaDeg: 8.0,
      trials: 240,
    });

    expect(res.source).toBe('SIMULATED SAMPLE');
    expect(res.trialsCompleted + res.rejectedCount).toBe(240);
    expect(res.rejectedCount).toBeGreaterThan(0);
    expect(res.trialsCompleted).toBeGreaterThan(0);
    expect(res.samplesM.length).toBeLessThanOrEqual(200);
    expect(res.medianErrorM).toBeLessThanOrEqual(res.p95ErrorM);
    expect(res.p95ErrorM).toBeLessThanOrEqual(res.maxErrorM);
    expect(res.within10mPct).toBeGreaterThanOrEqual(0);
    expect(res.within10mPct).toBeLessThanOrEqual(100);
  });
});
