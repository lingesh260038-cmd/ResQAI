import type { CameraIntrinsics, NormalizedBox, TelemetrySample } from '../../shared/types.ts';
import { toDegrees, toRadians } from './haversine.ts';

const EARTH_RADIUS_M = 6378137;

export interface GeoreferenceInput {
  pixelX: number;
  pixelY: number;
  frameWidth: number;
  frameHeight: number;
  telemetry: TelemetrySample;
  intrinsics: CameraIntrinsics;
}

export interface GeoreferenceResult {
  valid: boolean;
  lat: number | null;
  lon: number | null;
  eastM: number | null;
  northM: number | null;
  slantRangeM: number | null;
  uncertaintyM: number | null;
  reason?: string;
}

interface Vec3 {
  east: number;
  north: number;
  up: number;
}

function crossEnu(a: Vec3, b: Vec3): Vec3 {
  return {
    east: a.north * b.up - a.up * b.north,
    north: a.up * b.east - a.east * b.up,
    up: a.east * b.north - a.north * b.east,
  };
}

/**
 * Scales camera intrinsics proportionally if current frame dimensions differ from calibration size.
 */
export function scaleIntrinsics(
  intrinsics: CameraIntrinsics,
  frameWidth: number,
  frameHeight: number,
): CameraIntrinsics {
  const sx = frameWidth / intrinsics.calibrationWidth;
  const sy = frameHeight / intrinsics.calibrationHeight;
  return {
    ...intrinsics,
    fx: intrinsics.fx * sx,
    fy: intrinsics.fy * sy,
    cx: intrinsics.cx * sx,
    cy: intrinsics.cy * sy,
    calibrationWidth: frameWidth,
    calibrationHeight: frameHeight,
  };
}

/**
 * Iteratively undistorts a pixel coordinate into normalized camera coordinates (xn, yn)
 * using Brown-Conrady radial (k1, k2) and tangential (p1, p2) distortion coefficients.
 */
export function undistortPixelToNormalized(
  pixelX: number,
  pixelY: number,
  intrinsics: CameraIntrinsics,
  iterations = 6,
): { xn: number; yn: number } {
  const xDist = (pixelX - intrinsics.cx) / intrinsics.fx;
  const yDist = (pixelY - intrinsics.cy) / intrinsics.fy;

  const k1 = intrinsics.k1 ?? 0;
  const k2 = intrinsics.k2 ?? 0;
  const p1 = intrinsics.p1 ?? 0;
  const p2 = intrinsics.p2 ?? 0;

  if (k1 === 0 && k2 === 0 && p1 === 0 && p2 === 0) {
    return { xn: xDist, yn: yDist };
  }

  let xn = xDist;
  let yn = yDist;

  for (let i = 0; i < iterations; i++) {
    const r2 = xn * xn + yn * yn;
    const r4 = r2 * r2;
    const radial = 1 + k1 * r2 + k2 * r4;
    const dx = 2 * p1 * xn * yn + p2 * (r2 + 2 * xn * xn);
    const dy = p1 * (r2 + 2 * yn * yn) + 2 * p2 * xn * yn;
    xn = (xDist - dx) / radial;
    yn = (yDist - dy) / radial;
  }

  return { xn, yn };
}

/**
 * Selects the anchor pixel point on a normalized [ymin, xmin, ymax, xmax] (0..1000) bounding box:
 * - Box centre when pitch <= -70 deg (near-nadir view)
 * - Bottom-centre when pitch > -70 deg (oblique view)
 */
export function getDetectionAnchorPixel(
  box: NormalizedBox,
  pitchDeg: number,
  frameWidth: number,
  frameHeight: number,
): { pixelX: number; pixelY: number } {
  const [ymin, xmin, ymax, xmax] = box;
  const xNorm = (xmin + xmax) / 2 / 1000;
  const yNorm = pitchDeg <= -70 ? (ymin + ymax) / 2 / 1000 : ymax / 1000;
  return {
    pixelX: xNorm * frameWidth,
    pixelY: yNorm * frameHeight,
  };
}

/**
 * Projects a pixel ray onto a flat ground plane at height `h` below the UAV in East-North-Up (ENU)
 * coordinates and converts the offset to WGS-84 latitude/longitude.
 *
 * Flat-ground assumption: assumes local terrain is horizontal at elevation `groundElevationM`.
 */
export function georeferencePixel(input: GeoreferenceInput): GeoreferenceResult {
  const { telemetry, frameWidth, frameHeight } = input;

  if (!Number.isFinite(telemetry.heightM) || telemetry.heightM <= 0) {
    return {
      valid: false,
      lat: null,
      lon: null,
      eastM: null,
      northM: null,
      slantRangeM: null,
      uncertaintyM: null,
      reason: 'Height above ground h must be positive',
    };
  }

  if (frameWidth <= 0 || frameHeight <= 0) {
    return {
      valid: false,
      lat: null,
      lon: null,
      eastM: null,
      northM: null,
      slantRangeM: null,
      uncertaintyM: null,
      reason: 'Frame dimensions must be positive',
    };
  }

  const scaled = scaleIntrinsics(input.intrinsics, frameWidth, frameHeight);
  if (scaled.fx <= 0 || scaled.fy <= 0) {
    return {
      valid: false,
      lat: null,
      lon: null,
      eastM: null,
      northM: null,
      slantRangeM: null,
      uncertaintyM: null,
      reason: 'Invalid focal length in camera intrinsics',
    };
  }

  const { xn, yn } = undistortPixelToNormalized(input.pixelX, input.pixelY, scaled);
  return georeferenceNormalizedRay(xn, yn, telemetry);
}

/**
 * Projects a normalized camera coordinate `(xn, yn)` onto the flat ground plane in ENU.
 */
export function georeferenceNormalizedRay(
  xn: number,
  yn: number,
  telemetry: TelemetrySample,
): GeoreferenceResult {
  if (!Number.isFinite(telemetry.heightM) || telemetry.heightM <= 0) {
    return {
      valid: false,
      lat: null,
      lon: null,
      eastM: null,
      northM: null,
      slantRangeM: null,
      uncertaintyM: null,
      reason: 'Height above ground h must be positive',
    };
  }

  const yaw = toRadians(telemetry.yawDeg);
  const pitch = toRadians(telemetry.pitchDeg);
  const roll = toRadians(telemetry.rollDeg);

  // Camera forward vector in ENU (yaw clockwise from north, pitch 0 horizontal, -90 down)
  const f: Vec3 = {
    east: Math.sin(yaw) * Math.cos(pitch),
    north: Math.cos(yaw) * Math.cos(pitch),
    up: Math.sin(pitch),
  };

  // Unrolled right vector
  const r0: Vec3 = {
    east: Math.cos(yaw),
    north: -Math.sin(yaw),
    up: 0,
  };

  // Unrolled down vector (camera y is down)
  const d0 = crossEnu(f, r0);

  // Apply roll (positive = right side down)
  const cosR = Math.cos(roll);
  const sinR = Math.sin(roll);

  const r: Vec3 = {
    east: r0.east * cosR + d0.east * sinR,
    north: r0.north * cosR + d0.north * sinR,
    up: r0.up * cosR + d0.up * sinR,
  };

  const d: Vec3 = {
    east: d0.east * cosR - r0.east * sinR,
    north: d0.north * cosR - r0.north * sinR,
    up: d0.up * cosR - r0.up * sinR,
  };

  const ray: Vec3 = {
    east: xn * r.east + yn * d.east + f.east,
    north: xn * r.north + yn * d.north + f.north,
    up: xn * r.up + yn * d.up + f.up,
  };

  // Reject rays at or near the horizon
  if (ray.up >= -0.05) {
    return {
      valid: false,
      lat: null,
      lon: null,
      eastM: null,
      northM: null,
      slantRangeM: null,
      uncertaintyM: null,
      reason: 'Ray points at or above horizon (ray.up >= -0.05)',
    };
  }

  const t = telemetry.heightM / -ray.up;
  const eastM = t * ray.east;
  const northM = t * ray.north;

  const lat = telemetry.lat + toDegrees(northM / EARTH_RADIUS_M);
  const cosLat = Math.cos(toRadians(telemetry.lat));
  const lon =
    Math.abs(cosLat) > 1e-8
      ? telemetry.lon + toDegrees(eastM / (EARTH_RADIUS_M * cosLat))
      : telemetry.lon;

  const rayLen = Math.sqrt(ray.east * ray.east + ray.north * ray.north + ray.up * ray.up);
  const slantRangeM = t * rayLen;

  // Approximate nominal uncertainty from typical GNSS (2.5m) + 1.5 deg attitude projection
  const attitudeErrM = slantRangeM * toRadians(1.5);
  const uncertaintyM = Math.sqrt(2.5 * 2.5 + attitudeErrM * attitudeErrM);

  return {
    valid: true,
    lat,
    lon,
    eastM,
    northM,
    slantRangeM,
    uncertaintyM,
  };
}
