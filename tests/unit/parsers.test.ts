import { describe, expect, it } from 'vitest';
import type { ZoneInfo } from '../../shared/types.ts';
import {
  applyZonePopulations,
  parseGroundTruthCsv,
  parseIntrinsicsJson,
  parseNetworkGeoJson,
  parseResourcesAndZonesCsv,
  parseTelemetryText,
  SAMPLE_TEMPLATES,
} from '../../src/lib/parsers.ts';

describe('parseTelemetryText', () => {
  it('rejects empty and whitespace-only input', () => {
    expect(parseTelemetryText('')).toEqual({ samples: [], error: 'Telemetry input is empty.' });
    expect(parseTelemetryText('  \n\t ').error).toBe('Telemetry input is empty.');
  });

  describe('JSON input', () => {
    it('parses an array using canonical field names', () => {
      const { samples, error } = parseTelemetryText(
        JSON.stringify([
          {
            timestampSec: 4,
            lat: 13.1,
            lon: 80.2,
            heightM: 90,
            yawDeg: 10,
            pitchDeg: -60,
            rollDeg: 2,
            groundElevationM: 9.5,
          },
        ]),
      );
      expect(error).toBeUndefined();
      expect(samples).toEqual([
        {
          timestampSec: 4,
          lat: 13.1,
          lon: 80.2,
          heightM: 90,
          yawDeg: 10,
          pitchDeg: -60,
          rollDeg: 2,
          groundElevationM: 9.5,
        },
      ]);
    });

    it('accepts alias field names (latitude, lng, altitude, yaw, pitch, roll, timestamp)', () => {
      const { samples } = parseTelemetryText(
        '[{"timestamp":2,"latitude":13,"lng":80,"altitude":50,"yaw":5,"pitch":-70,"roll":1}]',
      );
      expect(samples[0]).toMatchObject({
        timestampSec: 2,
        lat: 13,
        lon: 80,
        heightM: 50,
        yawDeg: 5,
        pitchDeg: -70,
        rollDeg: 1,
      });
    });

    it('wraps a single object and applies defaults for optional fields', () => {
      const { samples } = parseTelemetryText('{"lat":1,"lon":2}');
      expect(samples).toHaveLength(1);
      expect(samples[0]).toEqual({
        timestampSec: 0,
        lat: 1,
        lon: 2,
        heightM: 100,
        yawDeg: 0,
        pitchDeg: -90,
        rollDeg: 0,
        groundElevationM: undefined,
      });
    });

    it('skips non-object entries but keeps valid ones', () => {
      const { samples, error } = parseTelemetryText('[1, null, "x", {"lat":1,"lon":2}]');
      expect(error).toBeUndefined();
      expect(samples).toHaveLength(1);
    });

    it('reports when no entry is usable', () => {
      expect(parseTelemetryText('[]').error).toBe('No valid telemetry entries found.');
      expect(parseTelemetryText('[1,2,3]').error).toBe('No valid telemetry entries found.');
    });

    it.each([
      ['non-numeric latitude', '[{"lat":"abc","lon":1}]'],
      ['missing longitude', '[{"lat":1}]'],
      ['non-numeric altitude', '[{"lat":1,"lon":2,"heightM":"high"}]'],
    ])('rejects %s', (_label, input) => {
      expect(parseTelemetryText(input)).toEqual({
        samples: [],
        error: 'Invalid numeric coordinate or altitude in telemetry JSON.',
      });
    });

    it.each(['{bad json', '[1,2', '{"lat":'])('rejects malformed JSON %j', (input) => {
      expect(parseTelemetryText(input)).toEqual({
        samples: [],
        error: 'Malformed JSON in telemetry file.',
      });
    });
  });

  describe('CSV input', () => {
    it('parses the bundled sample template', () => {
      const { samples, error } = parseTelemetryText(SAMPLE_TEMPLATES.telemetryCsv);
      expect(error).toBeUndefined();
      expect(samples).toHaveLength(3);
      expect(samples[0]).toMatchObject({ timestampSec: 0, lat: 13.0124, lon: 80.2286, heightM: 110 });
      expect(samples[2].groundElevationM).toBe(10.2);
    });

    it('handles CRLF line endings, blank lines, quoted cells and case-insensitive headers', () => {
      const csv = '"LAT","Lon",HeightM\r\n\r\n"13.5",80.25,"120"\r\n';
      const { samples, error } = parseTelemetryText(csv);
      expect(error).toBeUndefined();
      expect(samples).toEqual([
        {
          timestampSec: 0,
          lat: 13.5,
          lon: 80.25,
          heightM: 120,
          yawDeg: 0,
          pitchDeg: -90,
          rollDeg: 0,
          groundElevationM: undefined,
        },
      ]);
    });

    it('uses the row index as timestamp when no time column exists', () => {
      const { samples } = parseTelemetryText('lat,lon,height\n1,2,3\n4,5,6');
      expect(samples.map((s) => s.timestampSec)).toEqual([0, 1]);
    });

    it('treats an empty elevation cell as undefined', () => {
      const { samples } = parseTelemetryText('lat,lon,heightM,elevation\n1,2,3,\n1,2,3,7');
      expect(samples[0].groundElevationM).toBeUndefined();
      expect(samples[1].groundElevationM).toBe(7);
    });

    it('does not split on commas inside quotes', () => {
      const { samples } = parseTelemetryText('lat,lon,heightM,note\n1,2,3,"a,b"');
      expect(samples).toHaveLength(1);
    });

    it('requires a header and at least one data row', () => {
      expect(parseTelemetryText('lat,lon,heightM').error).toBe(
        'Telemetry CSV must contain a header row and at least one data row.',
      );
    });

    it('requires lat, lon and height columns', () => {
      expect(parseTelemetryText('lat,lon\n1,2').error).toBe(
        'Telemetry CSV requires latitude (lat), longitude (lon), and heightM columns.',
      );
    });

    it.each(['abc', 'Infinity', 'NaN'])('reports the offending row for value %s', (bad) => {
      expect(parseTelemetryText(`lat,lon,heightM\n1,2,3\n${bad},2,3`)).toEqual({
        samples: [],
        error: 'Invalid numeric value on CSV row 3.',
      });
    });
  });
});

describe('parseIntrinsicsJson', () => {
  it('parses the bundled sample template', () => {
    const { intrinsics, error } = parseIntrinsicsJson(SAMPLE_TEMPLATES.intrinsicsJson);
    expect(error).toBeUndefined();
    expect(intrinsics).toMatchObject({ fx: 920, fy: 920, cx: 640, cy: 360, k1: -0.02, k2: 0.004 });
  });

  it('accepts width/height aliases and defaults distortion terms to zero', () => {
    const { intrinsics } = parseIntrinsicsJson(
      '{"fx":1,"fy":2,"cx":3,"cy":4,"width":640,"height":480}',
    );
    expect(intrinsics).toEqual({
      fx: 1,
      fy: 2,
      cx: 3,
      cy: 4,
      calibrationWidth: 640,
      calibrationHeight: 480,
      k1: 0,
      k2: 0,
      p1: 0,
      p2: 0,
    });
  });

  it.each([
    ['negative fx', '{"fx":-1,"fy":1,"cx":1,"cy":1,"width":1,"height":1}'],
    ['zero fy', '{"fx":1,"fy":0,"cx":1,"cy":1,"width":1,"height":1}'],
    ['zero width', '{"fx":1,"fy":1,"cx":1,"cy":1,"width":0,"height":1}'],
    ['missing cx', '{"fx":1,"fy":1,"cy":1,"width":1,"height":1}'],
    ['string fx', '{"fx":"wide","fy":1,"cx":1,"cy":1,"width":1,"height":1}'],
    ['empty object', '{}'],
  ])('rejects %s', (_label, input) => {
    expect(parseIntrinsicsJson(input)).toEqual({
      error: 'Intrinsics must specify positive fx, fy, cx, cy, calibrationWidth, calibrationHeight.',
    });
  });

  it.each(['', 'not json', '{"fx":', 'null'])('rejects invalid JSON %j', (input) => {
    expect(parseIntrinsicsJson(input)).toEqual({
      error: 'Invalid JSON syntax in camera intrinsics.',
    });
  });
});

describe('parseGroundTruthCsv', () => {
  it('parses the bundled sample template', () => {
    const { points, error } = parseGroundTruthCsv(SAMPLE_TEMPLATES.groundTruthCsv);
    expect(error).toBeUndefined();
    expect(points).toHaveLength(3);
    expect(points[0]).toEqual({ id: 'DET-001', trueLat: 13.012938, trueLon: 80.22914 });
  });

  it('accepts lat/lon and lng header aliases', () => {
    expect(parseGroundTruthCsv('id,lat,lng\nA,1,2').points).toEqual([
      { id: 'A', trueLat: 1, trueLon: 2 },
    ]);
  });

  it.each(['', 'id,true_lat,true_lon'])('requires a header and rows (input %j)', (input) => {
    expect(parseGroundTruthCsv(input)).toEqual({
      points: [],
      error: 'Ground truth CSV must have a header (id,true_lat,true_lon) and rows.',
    });
  });

  it('requires id, latitude and longitude columns', () => {
    expect(parseGroundTruthCsv('id,true_lat\nA,1').error).toBe(
      'Ground truth CSV must include columns: id, true_lat, true_lon.',
    );
  });

  it.each([
    ['non-numeric latitude', 'id,true_lat,true_lon\nA,1,2\nB,abc,2'],
    ['non-numeric longitude', 'id,true_lat,true_lon\nA,1,2\nB,1,xyz'],
    ['blank id', 'id,true_lat,true_lon\nA,1,2\n,1,2'],
  ])('reports the offending line for %s', (_label, input) => {
    expect(parseGroundTruthCsv(input)).toEqual({
      points: [],
      error: 'Invalid ground truth row at line 3.',
    });
  });
});

describe('parseNetworkGeoJson', () => {
  it('parses the bundled sample template into facilities, nodes and edges', () => {
    const result = parseNetworkGeoJson(SAMPLE_TEMPLATES.networkGeoJson);
    expect(result.error).toBeUndefined();
    expect(result.facilities).toHaveLength(1);
    expect(result.facilities[0]).toMatchObject({
      id: 'FAC-HOSP-1',
      type: 'hospital',
      capacity: 180,
      nodeId: 'N-NORTH-JCT',
      lat: 13.0191,
      lng: 80.2295,
    });
    expect(result.nodes.map((n) => n.id).sort()).toEqual(['N-DEPOT', 'N-NORTH-JCT']);
    expect(result.edges).toEqual([
      {
        id: 'E-1',
        name: 'Depot Express Link',
        from: 'N-DEPOT',
        to: 'N-NORTH-JCT',
        distanceKm: 1.15,
        status: 'open',
      },
    ]);
  });

  it('applies defaults to a bare Point and LineString', () => {
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', geometry: { type: 'Point', coordinates: [80, 13] } },
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [80, 13],
              [81, 14],
            ],
          },
        },
      ],
    });
    const { facilities, edges, nodes } = parseNetworkGeoJson(geojson);
    expect(facilities[0]).toEqual({
      id: 'FAC-1',
      name: 'Facility',
      type: 'shelter',
      lat: 13,
      lng: 80,
      capacity: 100,
      status: 'operational',
      nodeId: 'N-FAC-1',
    });
    expect(edges[0]).toEqual({
      id: 'EDGE-1',
      name: 'Road Segment',
      from: 'N-EDGE-0-A',
      to: 'N-EDGE-0-B',
      distanceKm: 0.8,
      status: 'open',
    });
    expect(nodes.find((n) => n.id === 'N-EDGE-0-B')).toMatchObject({ lat: 14, lng: 81 });
  });

  it('ignores features without geometry, short coordinates and unsupported geometry types', () => {
    const geojson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        { type: 'Feature', properties: {} },
        { type: 'Feature', geometry: { type: 'Point', coordinates: [80] } },
        { type: 'Feature', geometry: { type: 'LineString', coordinates: [[80, 13]] } },
        { type: 'Feature', geometry: { type: 'Polygon', coordinates: [] } },
      ],
    });
    expect(parseNetworkGeoJson(geojson)).toEqual({ facilities: [], nodes: [], edges: [] });
  });

  it.each([
    ['wrong type', '{"type":"Feature","features":[]}'],
    ['missing features', '{"type":"FeatureCollection"}'],
    ['features not an array', '{"type":"FeatureCollection","features":{}}'],
  ])('rejects %s', (_label, input) => {
    expect(parseNetworkGeoJson(input)).toEqual({
      facilities: [],
      nodes: [],
      edges: [],
      error: 'GeoJSON must be a FeatureCollection.',
    });
  });

  it.each(['', '{oops', 'null'])('rejects malformed GeoJSON %j', (input) => {
    expect(parseNetworkGeoJson(input).error).toBe('Malformed GeoJSON file.');
  });
});

describe('parseResourcesAndZonesCsv', () => {
  it('parses the bundled sample template', () => {
    const { resources, zonePopulations, error } = parseResourcesAndZonesCsv(
      SAMPLE_TEMPLATES.resourcesCsv,
    );
    expect(error).toBeUndefined();
    expect(resources).toHaveLength(3);
    expect(zonePopulations).toEqual([
      { zoneId: 'ZONE-A', population: 4800 },
      { zoneId: 'ZONE-B', population: 6400 },
    ]);
  });

  it('derives vehicle attributes from the resource type', () => {
    const { resources } = parseResourcesAndZonesCsv(SAMPLE_TEMPLATES.resourcesCsv);
    const byId = Object.fromEntries(resources.map((r) => [r.id, r]));
    expect(byId['RES-AMB']).toMatchObject({
      unitLabel: 'vehicles',
      requiresPassableRoad: true,
      supportsFloodedAccess: false,
      speedKmh: 40,
      totalAvailable: 3,
    });
    expect(byId['RES-BOAT']).toMatchObject({
      unitLabel: 'boats',
      requiresPassableRoad: false,
      supportsFloodedAccess: true,
      speedKmh: 18,
    });
    expect(byId['RES-NDRF']).toMatchObject({ unitLabel: 'units', homeNodeId: 'N-DEPOT' });
  });

  it('falls back to the id for a blank name and ndrf_team for a missing type column', () => {
    const { resources } = parseResourcesAndZonesCsv('kind,id,name,quantity\nresource,R1,,2');
    expect(resources[0]).toMatchObject({ id: 'R1', name: 'R1', type: 'ndrf_team' });
  });

  it('ignores rows with an unknown kind', () => {
    const csv = 'kind,id,name,type,quantity\nother,X,n,t,1';
    expect(parseResourcesAndZonesCsv(csv)).toEqual({ resources: [], zonePopulations: [] });
  });

  it('requires a header and data rows', () => {
    expect(parseResourcesAndZonesCsv('kind,id,name,type,quantity')).toEqual({
      resources: [],
      zonePopulations: [],
      error: 'CSV requires a header row and data rows.',
    });
  });

  it('requires kind, id and quantity columns', () => {
    expect(parseResourcesAndZonesCsv('kind,id\nresource,R1').error).toBe(
      'CSV requires columns: kind, id, name, type, quantity.',
    );
  });

  it.each([
    ['negative quantity', 'resource,R1,n,ambulance,-1'],
    ['non-numeric quantity', 'resource,R1,n,ambulance,many'],
    ['blank id', 'resource,,n,ambulance,1'],
  ])('rejects %s', (_label, row) => {
    expect(parseResourcesAndZonesCsv(`kind,id,name,type,quantity\n${row}`)).toEqual({
      resources: [],
      zonePopulations: [],
      error: 'Invalid quantity on row 2.',
    });
  });
});

describe('applyZonePopulations', () => {
  const zones = [
    { id: 'Z1', population: 10 },
    { id: 'Z2', population: 20 },
  ] as unknown as ZoneInfo[];

  it('updates only the matching zones and does not mutate the input', () => {
    const result = applyZonePopulations(zones, [{ zoneId: 'Z2', population: 99 }]);
    expect(result.map((z) => z.population)).toEqual([10, 99]);
    expect(zones[1].population).toBe(20);
    expect(result[0]).toBe(zones[0]);
  });

  it('ignores unknown zone ids and handles empty updates', () => {
    expect(applyZonePopulations(zones, [{ zoneId: 'NOPE', population: 1 }])).toEqual(zones);
    expect(applyZonePopulations(zones, [])).toEqual(zones);
    expect(applyZonePopulations([], [{ zoneId: 'Z1', population: 1 }])).toEqual([]);
  });

  it('allows a population of zero', () => {
    expect(applyZonePopulations(zones, [{ zoneId: 'Z1', population: 0 }])[0].population).toBe(0);
  });
});

describe('SAMPLE_TEMPLATES', () => {
  it('ships a non-empty NMEA log', () => {
    expect(SAMPLE_TEMPLATES.nmeaLog.length).toBeGreaterThan(0);
  });
});
