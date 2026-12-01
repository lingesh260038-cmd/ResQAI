import { describe, expect, it } from 'vitest';
import type { DecisionLogEntry, DetectionRecord } from '../../shared/types.ts';
import {
  buildDecisionLogCsv,
  buildDetectionsCsv,
  buildDetectionsGeoJson,
  escapeHtmlText,
  formatCsvNumberCell,
  sanitizeCsvTextCell,
} from '../../src/lib/exports.ts';

describe('Safe Exports & Escaping (src/lib/exports.ts)', () => {
  it('escapes HTML meta-characters for Leaflet tooltip/popup XSS prevention', () => {
    const raw = `<script>alert("xss")</script> & 'quoted'`;
    expect(escapeHtmlText(raw)).toBe(
      '&lt;script&gt;alert(&quot;xss&quot;)&lt;/script&gt; &amp; &#39;quoted&#39;',
    );
  });

  it('sanitizes formula-injection triggers and CSV delimiters without corrupting plain strings', () => {
    expect(sanitizeCsvTextCell('ZONE-A')).toBe('ZONE-A');
    expect(sanitizeCsvTextCell('=SUM(A1:A2)')).toBe(`"'=SUM(A1:A2)"`);
    expect(sanitizeCsvTextCell('+1234')).toBe(`"'+1234"`);
    expect(sanitizeCsvTextCell('-cmd')).toBe(`"'-cmd"`);
    expect(sanitizeCsvTextCell('@cmd')).toBe(`"'@cmd"`);
    expect(sanitizeCsvTextCell('\tcell')).toBe(`"'\tcell"`);
    expect(sanitizeCsvTextCell('\rcell')).toBe(`"'\rcell"`);
    expect(sanitizeCsvTextCell('Bridge, "North"\nLine2')).toBe('"Bridge, ""North""\nLine2"');
  });

  it('formats numeric CSV cells cleanly including negative coordinates and non-finite/null inputs', () => {
    expect(formatCsvNumberCell(null)).toBe('');
    expect(formatCsvNumberCell(undefined)).toBe('');
    expect(formatCsvNumberCell(Number.NaN)).toBe('');
    expect(formatCsvNumberCell(Number.POSITIVE_INFINITY)).toBe('');
    expect(formatCsvNumberCell(-80.2345678, 6)).toBe('-80.234568');
    expect(formatCsvNumberCell(12.5, 2)).toBe('12.50');
  });

  it('builds RFC 7946 GeoJSON with [lon, lat] points and null geometry when coordinates are missing', () => {
    const detections: DetectionRecord[] = [
      {
        id: 'DET-1',
        trackId: 'TRK-1',
        className: 'person',
        confidence: 0.91234,
        bbox: [10, 20, 30, 40],
        frame: 1,
        timestampSec: 0.5,
        lat: 13.012345,
        lon: 80.22914,
        elevationM: 9.5,
        uncertaintyM: 2.4,
        source: 'ON-DEVICE',
      },
      {
        id: 'DET-UNGEO',
        trackId: 'TRK-2',
        className: 'boat',
        confidence: 0.75,
        bbox: [0, 0, 50, 50],
        frame: 2,
        timestampSec: 1.0,
        lat: null,
        lon: null,
        elevationM: null,
        uncertaintyM: null,
        source: 'SIMULATED SAMPLE',
      },
    ];

    const gj = buildDetectionsGeoJson(detections);
    expect(gj.type).toBe('FeatureCollection');
    expect(gj.name).toBe('ResQAI Detections');
    expect(gj.features).toHaveLength(2);
    expect(gj.features[0].geometry).toEqual({
      type: 'Point',
      coordinates: [80.22914, 13.012345],
    });
    expect(gj.features[0].properties.confidence).toBe(0.9123);
    expect(gj.features[1].geometry).toBeNull();
    expect(buildDetectionsGeoJson([]).features).toEqual([]);
  });

  it('builds detections CSV and decision log CSV with null fields and formula protection', () => {
    const detections: DetectionRecord[] = [
      {
        id: 'DET-1',
        trackId: 'TRK-1',
        className: 'person',
        confidence: 0.88,
        bbox: [10, 20, 30, 40],
        frame: 3,
        timestampSec: 1.25,
        lat: null,
        lon: null,
        elevationM: null,
        uncertaintyM: null,
        source: 'ON-DEVICE',
      },
    ];

    const detCsv = buildDetectionsCsv(detections);
    const lines = detCsv.split('\n');
    expect(lines[0]).toBe(
      'id,class,confidence,bbox,latitude,longitude,ground_elevation_m,timestamp,frame,source,uncertainty_m',
    );
    expect(lines[1]).toBe('DET-1,person,0.8800,[10;20;30;40],,,,1.25,3,ON-DEVICE,');

    const logEntries: DecisionLogEntry[] = [
      {
        id: '=LOG-1',
        recommendationId: 'REC-001',
        action: 'approved',
        resourceName: 'Rescue Boat, Alpha',
        zoneName: 'Zone A',
        unitsAssigned: 2,
        reason: '+Dispatch immediately "priority"',
        timestamp: '2026-12-01T00:00:00Z',
      },
    ];

    const logCsv = buildDecisionLogCsv(logEntries);
    const logLines = logCsv.split('\n');
    expect(logLines[0]).toBe('id,recommendation_id,action,resource,zone,units,reason,timestamp');
    expect(logLines[1]).toBe(
      `"'=LOG-1",REC-001,approved,"Rescue Boat, Alpha",Zone A,2,"'+Dispatch immediately ""priority""",2026-12-01T00:00:00Z`,
    );
  });
});
