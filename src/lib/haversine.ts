import type {AccuracyEvalResult, DetectionRecord, GroundTruthPoint} from '../../shared/types.ts';

const EARTH_RADIUS_M = 6378137;

/**
 * Converts degrees to radians.
 */
export function toRadians(deg: number): number {
  return (deg * Math.PI) / 180;
}

/**
 * Converts radians to degrees.
 */
export function toDegrees(rad: number): number {
  return (rad * 180) / Math.PI;
}

/**
 * Computes Haversine great-circle distance in metres between two WGS-84 points.
 */
export function haversineDistanceM(
  lat1: number,
  lon1: number,
  lat2: number,
  lon2: number,
): number {
  const dLat = toRadians(lat2 - lat1);
  const dLon = toRadians(lon2 - lon1);
  const phi1 = toRadians(lat1);
  const phi2 = toRadians(lat2);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(phi1) * Math.cos(phi2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return EARTH_RADIUS_M * c;
}

/**
 * Computes statistical percentile using linear interpolation on a sorted ascending array.
 */
export function percentile(sorted: number[], p: number): number {
  if (sorted.length === 0) return 0;
  if (sorted.length === 1) return sorted[0];
  const idx = (p / 100) * (sorted.length - 1);
  const lower = Math.floor(idx);
  const upper = Math.ceil(idx);
  if (lower === upper) return sorted[lower];
  return sorted[lower] + (sorted[upper] - sorted[lower]) * (idx - lower);
}

/**
 * Evaluates georeferencing accuracy against uploaded ground truth points and checks
 * the 10-metre mean positional error requirement.
 */
export function evaluateAccuracy(
  predictions: DetectionRecord[],
  groundTruth: GroundTruthPoint[],
  thresholdM = 10,
): AccuracyEvalResult {
  const predMap = new Map<string, DetectionRecord>();
  for (const pred of predictions) {
    if (pred.lat !== null && pred.lon !== null) {
      predMap.set(pred.id, pred);
    }
  }

  const records: AccuracyEvalResult['records'] = [];
  let unmatchedCount = 0;

  for (const gt of groundTruth) {
    const match = predMap.get(gt.id);
    if (!match || match.lat === null || match.lon === null) {
      unmatchedCount += 1;
      continue;
    }
    const errorM = haversineDistanceM(match.lat, match.lon, gt.trueLat, gt.trueLon);
    records.push({
      id: gt.id,
      className: match.className,
      predLat: match.lat,
      predLon: match.lon,
      trueLat: gt.trueLat,
      trueLon: gt.trueLon,
      errorM,
    });
  }

  if (records.length === 0) {
    return {
      matchedCount: 0,
      unmatchedCount,
      meanErrorM: 0,
      medianErrorM: 0,
      rmseM: 0,
      p95ErrorM: 0,
      thresholdM,
      passed: false,
      records: [],
    };
  }

  const errors = records.map((r) => r.errorM).sort((a, b) => a - b);
  const sum = errors.reduce((acc, v) => acc + v, 0);
  const meanErrorM = sum / errors.length;
  const medianErrorM = percentile(errors, 50);
  const rmseM = Math.sqrt(errors.reduce((acc, v) => acc + v * v, 0) / errors.length);
  const p95ErrorM = percentile(errors, 95);

  return {
    matchedCount: records.length,
    unmatchedCount,
    meanErrorM,
    medianErrorM,
    rmseM,
    p95ErrorM,
    thresholdM,
    passed: meanErrorM <= thresholdM,
    records,
  };
}
