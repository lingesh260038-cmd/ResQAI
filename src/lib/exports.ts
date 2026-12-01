import type { DecisionLogEntry, DetectionRecord } from '../../shared/types.ts';

/**
 * Escapes HTML special characters to safely display untrusted labels in popups or text.
 */
export function escapeHtmlText(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/**
 * Sanitizes a CSV text cell to prevent spreadsheet formula injection (=, +, -, @, tab, CR)
 * without altering numeric coordinate fields.
 */
export function sanitizeCsvTextCell(value: string): string {
  const needsQuote = /[",\n\r]/.test(value);
  const startsDangerous = /^[=+\-@\t\r]/.test(value);
  const safe = startsDangerous ? `'${value}` : value;
  if (needsQuote || startsDangerous) {
    return `"${safe.replaceAll('"', '""')}"`;
  }
  return safe;
}

/**
 * Formats a numeric cell for CSV without adding a leading apostrophe (preserving negative longitudes/latitudes).
 */
export function formatCsvNumberCell(value: number | null | undefined, decimals = 6): string {
  if (value === null || value === undefined || !Number.isFinite(value)) {
    return '';
  }
  return value.toFixed(decimals);
}

/**
 * Exports georeferenced detections as a RFC 7946 GeoJSON FeatureCollection with [longitude, latitude] ordering.
 */
export function buildDetectionsGeoJson(detections: DetectionRecord[]): {
  type: 'FeatureCollection';
  name: string;
  features: Array<{
    type: 'Feature';
    id: string;
    geometry: { type: 'Point'; coordinates: [number, number] } | null;
    properties: Record<string, string | number | null | number[]>;
  }>;
} {
  return {
    type: 'FeatureCollection',
    name: 'ResQAI Detections',
    features: detections.map((det) => ({
      type: 'Feature',
      id: det.id,
      geometry:
        det.lat !== null && det.lon !== null
          ? {
              type: 'Point',
              // RFC 7946 strict coordinate order: [longitude, latitude]
              coordinates: [det.lon, det.lat],
            }
          : null,
      properties: {
        id: det.id,
        trackId: det.trackId,
        class: det.className,
        confidence: Number(det.confidence.toFixed(4)),
        bbox: det.bbox,
        elevation_m: det.elevationM,
        timestamp_sec: det.timestampSec,
        frame: det.frame,
        source: det.source,
        uncertainty_m: det.uncertaintyM,
      },
    })),
  };
}

/**
 * Exports georeferenced detections as a formula-injection-safe CSV string.
 */
export function buildDetectionsCsv(detections: DetectionRecord[]): string {
  const header = [
    'id',
    'class',
    'confidence',
    'bbox',
    'latitude',
    'longitude',
    'ground_elevation_m',
    'timestamp',
    'frame',
    'source',
    'uncertainty_m',
  ].join(',');

  const rows = detections.map((det) =>
    [
      sanitizeCsvTextCell(det.id),
      sanitizeCsvTextCell(det.className),
      formatCsvNumberCell(det.confidence, 4),
      sanitizeCsvTextCell(`[${det.bbox.join(';')}]`),
      formatCsvNumberCell(det.lat, 6),
      formatCsvNumberCell(det.lon, 6),
      formatCsvNumberCell(det.elevationM, 2),
      formatCsvNumberCell(det.timestampSec, 2),
      String(det.frame),
      sanitizeCsvTextCell(det.source),
      formatCsvNumberCell(det.uncertaintyM, 2),
    ].join(','),
  );

  return [header, ...rows].join('\n');
}

/**
 * Exports operator human-in-the-loop decision log as a formula-injection-safe CSV string.
 */
export function buildDecisionLogCsv(entries: DecisionLogEntry[]): string {
  const header = [
    'id',
    'recommendation_id',
    'action',
    'resource',
    'zone',
    'units',
    'reason',
    'timestamp',
  ].join(',');
  const rows = entries.map((entry) =>
    [
      sanitizeCsvTextCell(entry.id),
      sanitizeCsvTextCell(entry.recommendationId),
      sanitizeCsvTextCell(entry.action),
      sanitizeCsvTextCell(entry.resourceName),
      sanitizeCsvTextCell(entry.zoneName),
      String(entry.unitsAssigned),
      sanitizeCsvTextCell(entry.reason),
      sanitizeCsvTextCell(entry.timestamp),
    ].join(','),
  );
  return [header, ...rows].join('\n');
}
