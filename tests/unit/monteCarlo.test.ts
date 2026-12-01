import { afterEach, describe, expect, it, vi } from 'vitest';
import type { CameraIntrinsics, TelemetrySample } from '../../shared/types.ts';
import { runMonteCarloSensitivity, type MonteCarloParams } from '../../src/lib/monteCarlo.ts';

const INTRINSICS: CameraIntrinsics = {
  fx: 1000,
  fy: 1000,
  cx: 500,
  cy: 500,
  calibrationWidth: 1000,
  calibrationHeight: 1000,
};

const TELEMETRY: TelemetrySample = {
  timestampSec: 0,
  lat: 13.0,
  lon: 80.0,
  heightM: 100,
  yawDeg: 0,
  pitchDeg: -90,
  rollDeg: 0,
};

function makeParams(overrides: Partial<MonteCarloParams> = {}): MonteCarloParams {
  return {
    telemetry: TELEMETRY,
    intrinsics: INTRINSICS,
    frameWidth: 1000,
    frameHeight: 1000,
    pixelX: 500,
    pixelY: 500,
    gnssSigmaM: 0,
    altitudeSigmaM: 0,
    angleSigmaDeg: 0,
    trials: 50,
    ...overrides,
  };
}

/** Deterministic linear congruential generator returning values in [0, 1). */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
}

const EMPTY_SUMMARY = {
  meanErrorM: 0,
  medianErrorM: 0,
  p95ErrorM: 0,
  maxErrorM: 0,
  within10mPct: 0,
  samplesM: [],
  source: 'SIMULATED SAMPLE',
};

describe('runMonteCarloSensitivity', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('always labels results as a simulated sample', () => {
    expect(runMonteCarloSensitivity(makeParams()).source).toBe('SIMULATED SAMPLE');
  });

  it('produces zero error when every sigma is zero', () => {
    const result = runMonteCarloSensitivity(makeParams({ trials: 25 }));
    expect(result).toMatchObject({
      trialsCompleted: 25,
      rejectedCount: 0,
      meanErrorM: 0,
      medianErrorM: 0,
      p95ErrorM: 0,
      maxErrorM: 0,
      within10mPct: 100,
    });
    expect(result.samplesM).toHaveLength(25);
  });

  it('returns an empty summary when no trials are requested', () => {
    expect(runMonteCarloSensitivity(makeParams({ trials: 0 }))).toEqual({
      ...EMPTY_SUMMARY,
      trialsCompleted: 0,
      rejectedCount: 0,
    });
  });

  it('returns an empty summary when the number of trials is negative', () => {
    const result = runMonteCarloSensitivity(makeParams({ trials: -5 }));
    expect(result.trialsCompleted).toBe(0);
    expect(result.samplesM).toEqual([]);
  });

  it('rejects every trial when the baseline ray points at the horizon', () => {
    const result = runMonteCarloSensitivity(
      makeParams({ telemetry: { ...TELEMETRY, pitchDeg: 0 }, trials: 12 }),
    );
    expect(result).toEqual({ ...EMPTY_SUMMARY, trialsCompleted: 0, rejectedCount: 12 });
  });

  it('rejects every trial when the frame dimensions are invalid', () => {
    const result = runMonteCarloSensitivity(makeParams({ frameWidth: 0, trials: 7 }));
    expect(result.trialsCompleted).toBe(0);
    expect(result.rejectedCount).toBe(7);
  });

  it('rejects every trial when the camera height is not positive', () => {
    const result = runMonteCarloSensitivity(
      makeParams({ telemetry: { ...TELEMETRY, heightM: 0 }, trials: 5 }),
    );
    expect(result.trialsCompleted).toBe(0);
    expect(result.rejectedCount).toBe(5);
  });

  it('counts perturbed trials that point above the horizon as rejected', () => {
    // At -45 deg pitch, 60 deg angular noise pushes many trials above the horizon.
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(7));
    const result = runMonteCarloSensitivity(
      makeParams({
        telemetry: { ...TELEMETRY, pitchDeg: -45 },
        angleSigmaDeg: 60,
        trials: 200,
      }),
    );
    expect(result.rejectedCount).toBeGreaterThan(0);
    expect(result.trialsCompleted + result.rejectedCount).toBe(200);
  });

  it('yields a plausible, ordered error distribution for GNSS noise', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(42));
    const result = runMonteCarloSensitivity(makeParams({ gnssSigmaM: 5, trials: 2000 }));
    expect(result.trialsCompleted).toBe(2000);
    expect(result.rejectedCount).toBe(0);
    // Horizontal error of two independent N(0, 5) axes has mean 5 * sqrt(pi / 2) ~= 6.27 m.
    expect(result.meanErrorM).toBeGreaterThan(5.5);
    expect(result.meanErrorM).toBeLessThan(7);
    expect(result.medianErrorM).toBeLessThanOrEqual(result.p95ErrorM);
    expect(result.p95ErrorM).toBeLessThanOrEqual(result.maxErrorM);
    expect(result.within10mPct).toBeGreaterThan(80);
    expect(result.within10mPct).toBeLessThanOrEqual(100);
  });

  it('is deterministic for a fixed random sequence', () => {
    const params = makeParams({ gnssSigmaM: 3, altitudeSigmaM: 2, angleSigmaDeg: 1, trials: 100 });
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(1));
    const first = runMonteCarloSensitivity(params);
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(1));
    const second = runMonteCarloSensitivity(params);
    expect(second).toEqual(first);
  });

  it('grows the error as sigma grows', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(99));
    const small = runMonteCarloSensitivity(makeParams({ gnssSigmaM: 1, trials: 500 }));
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(99));
    const large = runMonteCarloSensitivity(makeParams({ gnssSigmaM: 20, trials: 500 }));
    expect(large.meanErrorM).toBeGreaterThan(small.meanErrorM);
    expect(large.within10mPct).toBeLessThan(small.within10mPct);
  });

  it('keeps at most 200 ascending samples', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(5));
    const result = runMonteCarloSensitivity(makeParams({ gnssSigmaM: 4, trials: 300 }));
    expect(result.trialsCompleted).toBe(300);
    expect(result.samplesM).toHaveLength(200);
    expect(result.samplesM).toEqual([...result.samplesM].sort((a, b) => a - b));
  });

  it('survives a degenerate random source that returns 0 without producing NaN', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0);
    const result = runMonteCarloSensitivity(
      makeParams({ gnssSigmaM: 5, altitudeSigmaM: 2, angleSigmaDeg: 1, trials: 10 }),
    );
    expect(Number.isFinite(result.meanErrorM)).toBe(true);
    expect(Number.isFinite(result.maxErrorM)).toBe(true);
  });

  it('clamps the perturbed height to at least one metre', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(3));
    const result = runMonteCarloSensitivity(
      makeParams({ telemetry: { ...TELEMETRY, heightM: 2 }, altitudeSigmaM: 50, trials: 100 }),
    );
    expect(result.trialsCompleted + result.rejectedCount).toBe(100);
    expect(result.trialsCompleted).toBeGreaterThan(0);
  });

  it('rounds reported statistics to the documented precision', () => {
    vi.spyOn(Math, 'random').mockImplementation(seededRandom(11));
    const result = runMonteCarloSensitivity(makeParams({ gnssSigmaM: 5, trials: 100 }));
    for (const value of [result.meanErrorM, result.medianErrorM, result.p95ErrorM]) {
      expect(Number(value.toFixed(2))).toBe(value);
    }
    expect(Number(result.within10mPct.toFixed(1))).toBe(result.within10mPct);
  });
});
