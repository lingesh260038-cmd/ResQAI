import { describe, expect, it } from 'vitest';
import type { CameraIntrinsics, TelemetrySample } from '../../shared/types.ts';
import {
  georeferenceNormalizedRay,
  georeferencePixel,
  getDetectionAnchorPixel,
} from '../../src/lib/georeference.ts';
import { haversineDistanceM } from '../../src/lib/haversine.ts';
import { interpolateAngleDeg, interpolateTelemetry } from '../../src/lib/telemetry.ts';

const BASE_INTRINSICS: CameraIntrinsics = {
  fx: 1000,
  fy: 1000,
  cx: 500,
  cy: 500,
  calibrationWidth: 1000,
  calibrationHeight: 1000,
};

function makeTelemetry(overrides: Partial<TelemetrySample> = {}): TelemetrySample {
  return {
    timestampSec: 0,
    lat: 13.0,
    lon: 80.0,
    heightM: 100,
    yawDeg: 0,
    pitchDeg: -90,
    rollDeg: 0,
    ...overrides,
  };
}

describe('ENU Georeferencing & Telemetry Interpolation', () => {
  it('nadir, centre pixel returns exact drone position', () => {
    const t = makeTelemetry({ pitchDeg: -90, yawDeg: 0, rollDeg: 0, heightM: 100 });
    const res = georeferencePixel({
      pixelX: 500,
      pixelY: 500,
      frameWidth: 1000,
      frameHeight: 1000,
      telemetry: t,
      intrinsics: BASE_INTRINSICS,
    });
    expect(res.valid).toBe(true);
    expect(res.lat).toBeCloseTo(13.0, 7);
    expect(res.lon).toBeCloseTo(80.0, 7);
    expect(res.eastM).toBeCloseTo(0, 4);
    expect(res.northM).toBeCloseTo(0, 4);
  });

  it('h=100, pitch=-45, yaw=0, centre pixel projects 100 m north', () => {
    const t = makeTelemetry({ heightM: 100, pitchDeg: -45, yawDeg: 0, rollDeg: 0 });
    const res = georeferencePixel({
      pixelX: 500,
      pixelY: 500,
      frameWidth: 1000,
      frameHeight: 1000,
      telemetry: t,
      intrinsics: BASE_INTRINSICS,
    });
    expect(res.valid).toBe(true);
    expect(res.northM).toBeCloseTo(100, 3);
    expect(res.eastM).toBeCloseTo(0, 3);
    const dist = haversineDistanceM(t.lat, t.lon, res.lat!, res.lon!);
    expect(dist).toBeCloseTo(100, 0);
  });

  it('h=100, pitch=-45, yaw=90, centre pixel projects 100 m east', () => {
    const t = makeTelemetry({ heightM: 100, pitchDeg: -45, yawDeg: 90, rollDeg: 0 });
    const res = georeferencePixel({
      pixelX: 500,
      pixelY: 500,
      frameWidth: 1000,
      frameHeight: 1000,
      telemetry: t,
      intrinsics: BASE_INTRINSICS,
    });
    expect(res.valid).toBe(true);
    expect(res.eastM).toBeCloseTo(100, 3);
    expect(res.northM).toBeCloseTo(0, 3);
    const dist = haversineDistanceM(t.lat, t.lon, res.lat!, res.lon!);
    expect(dist).toBeCloseTo(100, 0);
  });

  it('h=100, nadir, xn=0.5, yn=0 projects 50 m east', () => {
    const t = makeTelemetry({ heightM: 100, pitchDeg: -90, yawDeg: 0, rollDeg: 0 });
    const res = georeferenceNormalizedRay(0.5, 0, t);
    expect(res.valid).toBe(true);
    expect(res.eastM).toBeCloseTo(50, 3);
    expect(res.northM).toBeCloseTo(0, 3);
  });

  it('h=100, nadir, xn=0, yn=-0.5 projects 50 m north', () => {
    const t = makeTelemetry({ heightM: 100, pitchDeg: -90, yawDeg: 0, rollDeg: 0 });
    const res = georeferenceNormalizedRay(0, -0.5, t);
    expect(res.valid).toBe(true);
    expect(res.eastM).toBeCloseTo(0, 3);
    expect(res.northM).toBeCloseTo(50, 3);
  });

  it('pitch=0, centre pixel is rejected as horizon ray', () => {
    const t = makeTelemetry({ pitchDeg: 0, yawDeg: 0, rollDeg: 0 });
    const res = georeferencePixel({
      pixelX: 500,
      pixelY: 500,
      frameWidth: 1000,
      frameHeight: 1000,
      telemetry: t,
      intrinsics: BASE_INTRINSICS,
    });
    expect(res.valid).toBe(false);
    expect(res.lat).toBeNull();
    expect(res.lon).toBeNull();
  });

  it('scales intrinsics proportionally when frame size differs from calibration size', () => {
    const t = makeTelemetry({ heightM: 100, pitchDeg: -90 });
    // 2000x2000 frame -> scaled cx=1000, fx=2000 -> pixelX=1500 gives xn=0.25 -> 25m east
    const res = georeferencePixel({
      pixelX: 1500,
      pixelY: 1000,
      frameWidth: 2000,
      frameHeight: 2000,
      telemetry: t,
      intrinsics: BASE_INTRINSICS,
    });
    expect(res.valid).toBe(true);
    expect(res.eastM).toBeCloseTo(25, 3);
  });

  it('uses bottom-centre anchor for oblique views and box-centre for near-nadir', () => {
    const box: [number, number, number, number] = [200, 400, 600, 600];
    const oblique = getDetectionAnchorPixel(box, -45, 1000, 1000);
    expect(oblique.pixelX).toBe(500);
    expect(oblique.pixelY).toBe(600);

    const nadir = getDetectionAnchorPixel(box, -80, 1000, 1000);
    expect(nadir.pixelX).toBe(500);
    expect(nadir.pixelY).toBe(400);
  });

  it('interpolates yaw along shortest angular arc across 0/360 boundary', () => {
    expect(interpolateAngleDeg(350, 10, 0.5)).toBeCloseTo(0, 5);
    const samples: TelemetrySample[] = [
      makeTelemetry({ timestampSec: 0, lat: 13.0, lon: 80.0, yawDeg: 350 }),
      makeTelemetry({ timestampSec: 10, lat: 13.1, lon: 80.1, yawDeg: 10 }),
    ];
    const mid = interpolateTelemetry(samples, 5)!;
    expect(mid.lat).toBeCloseTo(13.05, 5);
    expect(mid.yawDeg).toBeCloseTo(0, 5);
  });
});
