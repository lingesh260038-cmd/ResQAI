import type { CameraIntrinsics, TelemetrySample } from '../../shared/types.ts';
import { georeferencePixel } from './georeference.ts';
import { haversineDistanceM, percentile } from './haversine.ts';

export interface MonteCarloParams {
  telemetry: TelemetrySample;
  intrinsics: CameraIntrinsics;
  frameWidth: number;
  frameHeight: number;
  pixelX: number;
  pixelY: number;
  gnssSigmaM: number;
  altitudeSigmaM: number;
  angleSigmaDeg: number;
  trials: number;
}

export interface MonteCarloSummary {
  trialsCompleted: number;
  rejectedCount: number;
  meanErrorM: number;
  medianErrorM: number;
  p95ErrorM: number;
  maxErrorM: number;
  within10mPct: number;
  samplesM: number[];
  source: 'SIMULATED SAMPLE';
}

function gaussianNoise(sigma: number): number {
  if (sigma <= 0) return 0;
  const u1 = Math.max(1e-7, Math.random());
  const u2 = Math.random();
  return sigma * Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

/**
 * Runs a Monte Carlo sensitivity simulation by perturbing GNSS, altitude, and camera attitude.
 * Clearly labelled SIMULATED SAMPLE — not field ground-truth accuracy.
 */
export function runMonteCarloSensitivity(params: MonteCarloParams): MonteCarloSummary {
  const baseline = georeferencePixel({
    pixelX: params.pixelX,
    pixelY: params.pixelY,
    frameWidth: params.frameWidth,
    frameHeight: params.frameHeight,
    telemetry: params.telemetry,
    intrinsics: params.intrinsics,
  });

  if (!baseline.valid || baseline.lat === null || baseline.lon === null) {
    return {
      trialsCompleted: 0,
      rejectedCount: params.trials,
      meanErrorM: 0,
      medianErrorM: 0,
      p95ErrorM: 0,
      maxErrorM: 0,
      within10mPct: 0,
      samplesM: [],
      source: 'SIMULATED SAMPLE',
    };
  }

  const errors: number[] = [];
  let rejectedCount = 0;
  const metersPerDegLat = 111132;
  const metersPerDegLon = 111320 * Math.cos((params.telemetry.lat * Math.PI) / 180);

  for (let i = 0; i < params.trials; i++) {
    const northNoise = gaussianNoise(params.gnssSigmaM);
    const eastNoise = gaussianNoise(params.gnssSigmaM);
    const altNoise = gaussianNoise(params.altitudeSigmaM);

    const perturbed: TelemetrySample = {
      ...params.telemetry,
      lat: params.telemetry.lat + northNoise / metersPerDegLat,
      lon: params.telemetry.lon + eastNoise / Math.max(1e-5, metersPerDegLon),
      heightM: Math.max(1, params.telemetry.heightM + altNoise),
      yawDeg: params.telemetry.yawDeg + gaussianNoise(params.angleSigmaDeg),
      pitchDeg: params.telemetry.pitchDeg + gaussianNoise(params.angleSigmaDeg),
      rollDeg: params.telemetry.rollDeg + gaussianNoise(params.angleSigmaDeg),
    };

    const res = georeferencePixel({
      pixelX: params.pixelX,
      pixelY: params.pixelY,
      frameWidth: params.frameWidth,
      frameHeight: params.frameHeight,
      telemetry: perturbed,
      intrinsics: params.intrinsics,
    });

    if (!res.valid || res.lat === null || res.lon === null) {
      rejectedCount += 1;
      continue;
    }

    errors.push(haversineDistanceM(baseline.lat, baseline.lon, res.lat, res.lon));
  }

  if (errors.length === 0) {
    return {
      trialsCompleted: 0,
      rejectedCount,
      meanErrorM: 0,
      medianErrorM: 0,
      p95ErrorM: 0,
      maxErrorM: 0,
      within10mPct: 0,
      samplesM: [],
      source: 'SIMULATED SAMPLE',
    };
  }

  const sorted = [...errors].sort((a, b) => a - b);
  const meanErrorM = sorted.reduce((a, b) => a + b, 0) / sorted.length;
  const within10 = sorted.filter((e) => e <= 10).length;

  return {
    trialsCompleted: sorted.length,
    rejectedCount,
    meanErrorM: Number(meanErrorM.toFixed(2)),
    medianErrorM: Number(percentile(sorted, 50).toFixed(2)),
    p95ErrorM: Number(percentile(sorted, 95).toFixed(2)),
    maxErrorM: Number(sorted[sorted.length - 1].toFixed(2)),
    within10mPct: Number(((within10 / sorted.length) * 100).toFixed(1)),
    samplesM: sorted.slice(0, 200),
    source: 'SIMULATED SAMPLE',
  };
}
