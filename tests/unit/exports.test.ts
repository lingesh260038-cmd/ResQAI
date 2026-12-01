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

function makeDetection(overrides: Partial<DetectionRecord> = {}): DetectionRecord {
  return {
    id: 'DET-1',
    trackId: 'TRK-1',
    className: 'person',
    confidence: 0.912345,
    bbox: [10, 20, 30, 40],
    frame: 7,
    timestampSec: 1.234,
    lat: 13.012345,
    lon: 80.234567,
    elevationM: 12.5,
    uncertaintyM: 3.14159,
    source: 'ON-DEVICE',
    ...overrides,
  };
}

function makeEntry(overrides: Partial<DecisionLogEntry> = {}): DecisionLogEntry {
  return {
    id: 'LOG-1',
    recommendationId: 'REC-1',
    action: 'approved',
    reason: 'Road is open',
    timestamp: '2026-12-01T09:00:00.000Z',
    resourceName: 'Rescue Boat',
    zoneName: 'Riverbank Ward',
    unitsAssigned: 2,
    ...overrides,
  };
}

describe('escapeHtmlText', () => {
  it('escapes every HTML special character', () => {
    expect(escapeHtmlText(`<a href="x" onclick='y'>&</a>`)).toBe(
      '&lt;a href=&quot;x&quot; onclick=&#39;y&#39;&gt;&amp;&lt;/a&gt;',
    );
  });

  it('escapes ampersands first so entities are not double-decoded', () => {
    expect(escapeHtmlText('&lt;')).toBe('&amp;lt;');
  });

  it('neutralises a script injection payload', () => {
    const out = escapeHtmlText('<script>alert("x")</script>');
    expect(out).not.toContain('<');
    expect(out).not.toContain('>');
    expect(out).not.toContain('"');
  });

  it('leaves safe text and the empty string unchanged', () => {
    expect(escapeHtmlText('Flooded road 12')).toBe('Flooded road 12');
    expect(escapeHtmlText('')).toBe('');
  });
});

describe('sanitizeCsvTextCell', () => {
  it('returns plain text untouched', () => {
    expect(sanitizeCsvTextCell('person')).toBe('person');
    expect(sanitizeCsvTextCell('')).toBe('');
  });

  it.each([
    ['=', '=1+1'],
    ['+', '+1'],
    ['-', '-1'],
    ['@', '@SUM(A1)'],
    ['tab', '\tcmd'],
    ['carriage return', '\rcmd'],
  ])('neutralises a leading %s', (_label, value) => {
    expect(sanitizeCsvTextCell(value)).toBe(`"'${value}"`);
  });

  it('does not prefix text where a dangerous character is not first', () => {
    expect(sanitizeCsvTextCell('a=b')).toBe('a=b');
  });

  it.each([
    ['comma', 'a,b', '"a,b"'],
    ['newline', 'a\nb', '"a\nb"'],
    ['carriage return', 'a\rb', '"a\rb"'],
    ['quote', 'say "hi"', '"say ""hi"""'],
  ])('quotes a cell containing a %s', (_label, value, expected) => {
    expect(sanitizeCsvTextCell(value)).toBe(expected);
  });

  it('escapes quotes inside a dangerous cell', () => {
    expect(sanitizeCsvTextCell('=HYPERLINK("http://x")')).toBe(`"'=HYPERLINK(""http://x"")"`);
  });
});

describe('formatCsvNumberCell', () => {
  it('formats with six decimals by default and honours custom precision', () => {
    expect(formatCsvNumberCell(13.5)).toBe('13.500000');
    expect(formatCsvNumberCell(0.91234, 4)).toBe('0.9123');
    expect(formatCsvNumberCell(2.5, 0)).toBe('3');
  });

  it('keeps the sign of negative values without a prefix', () => {
    expect(formatCsvNumberCell(-80.234567)).toBe('-80.234567');
    expect(formatCsvNumberCell(0)).toBe('0.000000');
  });

  it.each([null, undefined, Number.NaN, Infinity, -Infinity])(
    'returns an empty cell for %s',
    (value) => {
      expect(formatCsvNumberCell(value)).toBe('');
    },
  );
});

describe('buildDetectionsGeoJson', () => {
  it('returns an empty named FeatureCollection for no detections', () => {
    expect(buildDetectionsGeoJson([])).toEqual({
      type: 'FeatureCollection',
      name: 'ResQAI Detections',
      features: [],
    });
  });

  it('emits [longitude, latitude] points with documented properties', () => {
    const [feature] = buildDetectionsGeoJson([makeDetection()]).features;
    expect(feature.type).toBe('Feature');
    expect(feature.id).toBe('DET-1');
    expect(feature.geometry).toEqual({ type: 'Point', coordinates: [80.234567, 13.012345] });
    expect(feature.properties).toEqual({
      id: 'DET-1',
      trackId: 'TRK-1',
      class: 'person',
      confidence: 0.9123,
      bbox: [10, 20, 30, 40],
      elevation_m: 12.5,
      timestamp_sec: 1.234,
      frame: 7,
      source: 'ON-DEVICE',
      uncertainty_m: 3.14159,
    });
  });

  it.each([
    ['latitude', { lat: null }],
    ['longitude', { lon: null }],
    ['both coordinates', { lat: null, lon: null }],
  ])('uses a null geometry when %s is missing', (_label, overrides) => {
    const [feature] = buildDetectionsGeoJson([makeDetection(overrides)]).features;
    expect(feature.geometry).toBeNull();
  });

  it('keeps zero coordinates as a valid point', () => {
    const [feature] = buildDetectionsGeoJson([makeDetection({ lat: 0, lon: 0 })]).features;
    expect(feature.geometry).toEqual({ type: 'Point', coordinates: [0, 0] });
  });

  it('preserves order and count of detections', () => {
    const ids = ['A', 'B', 'C'];
    const out = buildDetectionsGeoJson(ids.map((id) => makeDetection({ id })));
    expect(out.features.map((f) => f.id)).toEqual(ids);
  });
});

describe('buildDetectionsCsv', () => {
  const HEADER =
    'id,class,confidence,bbox,latitude,longitude,ground_elevation_m,timestamp,frame,source,uncertainty_m';

  it('returns only the header for no detections', () => {
    expect(buildDetectionsCsv([])).toBe(HEADER);
  });

  it('formats a row with fixed precision and semicolon-joined bbox', () => {
    const [header, row] = buildDetectionsCsv([makeDetection()]).split('\n');
    expect(header).toBe(HEADER);
    expect(row).toBe('DET-1,person,0.9123,[10;20;30;40],13.012345,80.234567,12.50,1.23,7,ON-DEVICE,3.14');
  });

  it('leaves coordinate and numeric cells empty when values are missing', () => {
    const row = buildDetectionsCsv([
      makeDetection({ lat: null, lon: null, elevationM: null, uncertaintyM: null }),
    ]).split('\n')[1];
    expect(row).toBe('DET-1,person,0.9123,[10;20;30;40],,,,1.23,7,ON-DEVICE,');
  });

  it('neutralises formula injection in text columns only', () => {
    const csv = buildDetectionsCsv([
      makeDetection({ id: '=cmd|x', className: '@evil', lon: -80.5 }),
    ]);
    expect(csv).toContain(`"'=cmd|x"`);
    expect(csv).toContain(`"'@evil"`);
    expect(csv).toContain(',-80.500000,');
  });

  it('quotes text cells that contain commas or quotes', () => {
    const csv = buildDetectionsCsv([makeDetection({ className: 'person, "adult"' })]);
    expect(csv).toContain('"person, ""adult"""');
  });

  it('writes one line per detection', () => {
    const csv = buildDetectionsCsv([makeDetection({ id: 'A' }), makeDetection({ id: 'B' })]);
    expect(csv.split('\n')).toHaveLength(3);
  });
});

describe('buildDecisionLogCsv', () => {
  const HEADER = 'id,recommendation_id,action,resource,zone,units,reason,timestamp';

  it('returns only the header for an empty log', () => {
    expect(buildDecisionLogCsv([])).toBe(HEADER);
  });

  it('serialises an entry in header order', () => {
    expect(buildDecisionLogCsv([makeEntry()])).toBe(
      `${HEADER}\nLOG-1,REC-1,approved,Rescue Boat,Riverbank Ward,2,Road is open,2026-12-01T09:00:00.000Z`,
    );
  });

  it('neutralises formula injection in every text column', () => {
    const csv = buildDecisionLogCsv([
      makeEntry({
        id: '=1',
        recommendationId: '+2',
        resourceName: '-3',
        zoneName: '@4',
        reason: '\t5',
      }),
    ]);
    for (const cell of ["'=1", "'+2", "'-3", "'@4", "'\t5"]) {
      expect(csv).toContain(`"${cell}"`);
    }
  });

  it('quotes reasons containing commas, quotes and newlines', () => {
    const csv = buildDecisionLogCsv([makeEntry({ reason: 'Flooded, "closed"\nreroute' })]);
    expect(csv).toContain('"Flooded, ""closed""\nreroute"');
  });

  it('writes unit counts as plain numbers, including zero', () => {
    const csv = buildDecisionLogCsv([makeEntry({ unitsAssigned: 0 })]);
    expect(csv.split('\n')[1].split(',')[5]).toBe('0');
  });

  it('writes one line per entry', () => {
    const csv = buildDecisionLogCsv([makeEntry({ id: 'A' }), makeEntry({ id: 'B' })]);
    expect(csv.split('\n')).toHaveLength(3);
  });
});
