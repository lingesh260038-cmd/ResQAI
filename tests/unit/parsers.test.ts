import { describe, expect, it } from 'vitest';
import type { ZoneInfo } from '../../shared/types.ts';
import {
  SAMPLE_TEMPLATES,
  applyZonePopulations,
  parseGroundTruthCsv,
  parseIntrinsicsJson,
  parseNetworkGeoJson,
  parseResourcesAndZonesCsv,
  parseTelemetryText,
} from '../../src/lib/parsers.ts';

describe('Telemetry Parser (parseTelemetryText)', () => {
  it('parses valid telemetry CSV with aliases and quoted values', () => {
    const csv = [
      'time,latitude,longitude,height,yaw,pitch,roll,elevation_m',
      '1.5,"13.012400","80.228600",110,45,-55,2,9.5',
      '4.0,13.013800,80.231200,112,,,,',
    ].join('\n');

    const res = parseTelemetryText(csv);
    expect(res.error).toBeUndefined();
    expect(res.samples).toHaveLength(2);
    expect(res.samples[0]).toEqual({
      timestampSec: 1.5,
      lat: 13.0124,
      lon: 80.2286,
      heightM: 110,
      yawDeg: 45,
      pitchDeg: -55,
      rollDeg: 2,
      groundElevationM: 9.5,
    });
    expect(res.samples[1]).toEqual({
      timestampSec: 4.0,
      lat: 13.0138,
      lon: 80.2312,
      heightM: 112,
      yawDeg: 0,
      pitchDeg: -90,
      rollDeg: 0,
      groundElevationM: undefined,
    });
  });

  it('parses valid telemetry JSON array and single JSON object with defaults', () => {
    const arrRes = parseTelemetryText(
      JSON.stringify([
        {
          timestamp: 2.5,
          latitude: 13.01,
          longitude: 80.22,
          altitude: 95,
          yaw: 30,
          pitch: -60,
          roll: 1,
          groundElevationM: 8,
        },
      ]),
    );
    expect(arrRes.error).toBeUndefined();
    expect(arrRes.samples).toEqual([
      {
        timestampSec: 2.5,
        lat: 13.01,
        lon: 80.22,
        heightM: 95,
        yawDeg: 30,
        pitchDeg: -60,
        rollDeg: 1,
        groundElevationM: 8,
      },
    ]);

    const objRes = parseTelemetryText(JSON.stringify({ lat: 13.02, lng: 80.23 }));
    expect(objRes.error).toBeUndefined();
    expect(objRes.samples[0]).toMatchObject({
      timestampSec: 0,
      lat: 13.02,
      lon: 80.23,
      heightM: 100,
      yawDeg: 0,
      pitchDeg: -90,
      rollDeg: 0,
    });
  });

  it('rejects empty, malformed JSON, non-finite JSON values, and invalid CSV inputs', () => {
    expect(parseTelemetryText('   ').error).toMatch(/empty/i);
    expect(parseTelemetryText('{broken json').error).toMatch(/malformed json/i);
    expect(parseTelemetryText('[123, null]').error).toMatch(/no valid telemetry/i);
    expect(parseTelemetryText('[{"lat": "bad", "lon": 80.2}]').error).toMatch(/invalid numeric/i);

    expect(parseTelemetryText('lat,lon,heightM').error).toMatch(/at least one data row/i);
    expect(parseTelemetryText('foo,bar,baz\n1,2,3').error).toMatch(/requires latitude/i);
    expect(parseTelemetryText('lat,lon,heightM\n13.01,not-a-number,100').error).toMatch(
      /CSV row 2/i,
    );
  });
});

describe('Camera Intrinsics Parser (parseIntrinsicsJson)', () => {
  it('parses full intrinsics JSON and width/height aliases with distortion defaults', () => {
    const res = parseIntrinsicsJson(
      JSON.stringify({
        fx: 920,
        fy: 915,
        cx: 640,
        cy: 360,
        width: 1280,
        height: 720,
      }),
    );
    expect(res.error).toBeUndefined();
    expect(res.intrinsics).toEqual({
      fx: 920,
      fy: 915,
      cx: 640,
      cy: 360,
      calibrationWidth: 1280,
      calibrationHeight: 720,
      k1: 0,
      k2: 0,
      p1: 0,
      p2: 0,
    });
  });

  it('rejects malformed JSON and zero, negative, or non-finite parameters', () => {
    expect(parseIntrinsicsJson('{bad').error).toMatch(/invalid json/i);
    expect(
      parseIntrinsicsJson(
        JSON.stringify({
          fx: 0,
          fy: 920,
          cx: 640,
          cy: 360,
          calibrationWidth: 1280,
          calibrationHeight: 720,
        }),
      ).error,
    ).toMatch(/positive fx/i);
    expect(
      parseIntrinsicsJson(
        JSON.stringify({
          fx: 920,
          fy: 920,
          cx: 640,
          cy: 360,
          calibrationWidth: -1280,
          calibrationHeight: 720,
        }),
      ).error,
    ).toMatch(/positive fx/i);
    expect(
      parseIntrinsicsJson(JSON.stringify({ fx: 920, fy: 920, cx: 'NaN', cy: 360 })).error,
    ).toBeDefined();
  });
});

describe('Ground Truth CSV Parser (parseGroundTruthCsv)', () => {
  it('parses standard and alias columns', () => {
    const res = parseGroundTruthCsv('id,lat,lng\nDET-001,13.0129,80.2291\nDET-002,13.014,80.231');
    expect(res.error).toBeUndefined();
    expect(res.points).toEqual([
      { id: 'DET-001', trueLat: 13.0129, trueLon: 80.2291 },
      { id: 'DET-002', trueLat: 13.014, trueLon: 80.231 },
    ]);
  });

  it('rejects header-only, missing columns, empty id, and non-numeric coordinates', () => {
    expect(parseGroundTruthCsv('id,true_lat,true_lon').error).toMatch(/header/i);
    expect(parseGroundTruthCsv('id,x,y\nD1,1,2').error).toMatch(/include columns/i);
    expect(parseGroundTruthCsv('id,true_lat,true_lon\n,13.01,80.22').error).toMatch(/line 2/i);
    expect(parseGroundTruthCsv('id,true_lat,true_lon\nD1,abc,80.22').error).toMatch(/line 2/i);
  });
});

describe('Network GeoJSON Parser (parseNetworkGeoJson)', () => {
  it('parses Point facilities and LineString edges while reusing existing nodes and skipping empty geometry', () => {
    const geoJson = JSON.stringify({
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: null,
          properties: { id: 'SKIP' },
        },
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [80.2295, 13.0191] },
          properties: {
            id: 'FAC-1',
            name: 'Central Hospital',
            facilityType: 'hospital',
            capacity: 200,
            status: 'operational',
            nodeId: 'N-HOSP',
          },
        },
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [80.2295, 13.0191],
              [80.235, 13.015],
            ],
          },
          properties: {
            id: 'E-10',
            name: 'Bridge Link',
            from: 'N-HOSP',
            to: 'N-SOUTH',
            distanceKm: 1.4,
            status: 'flooded',
          },
        },
      ],
    });

    const res = parseNetworkGeoJson(geoJson);
    expect(res.error).toBeUndefined();
    expect(res.facilities).toHaveLength(1);
    expect(res.facilities[0]).toMatchObject({
      id: 'FAC-1',
      type: 'hospital',
      lat: 13.0191,
      lng: 80.2295,
      nodeId: 'N-HOSP',
    });
    expect(res.nodes).toHaveLength(2);
    expect(res.edges).toEqual([
      {
        id: 'E-10',
        name: 'Bridge Link',
        from: 'N-HOSP',
        to: 'N-SOUTH',
        distanceKm: 1.4,
        status: 'flooded',
      },
    ]);
  });

  it('rejects malformed JSON and non-FeatureCollection objects', () => {
    expect(parseNetworkGeoJson('{bad').error).toMatch(/malformed geojson/i);
    expect(parseNetworkGeoJson(JSON.stringify({ type: 'Feature' })).error).toMatch(
      /featurecollection/i,
    );
  });
});

describe('Resources & Zones CSV Parser (parseResourcesAndZonesCsv & applyZonePopulations)', () => {
  it('parses resources and zone_population rows with vehicle capability flags', () => {
    const csv = [
      'kind,id,name,type,quantity',
      'resource,RES-AMB,Ambulance Unit,ambulance,3',
      'resource,RES-BOAT,Rescue Boat,rescue_boat,5',
      'zone_population,ZONE-A,Riverbank Ward,population,4800',
      'ignored_kind,OTHER,Ignored,other,1',
    ].join('\n');

    const res = parseResourcesAndZonesCsv(csv);
    expect(res.error).toBeUndefined();
    expect(res.resources).toHaveLength(2);
    expect(res.resources[0]).toMatchObject({
      id: 'RES-AMB',
      unitLabel: 'vehicles',
      requiresPassableRoad: true,
      supportsFloodedAccess: false,
      speedKmh: 40,
    });
    expect(res.resources[1]).toMatchObject({
      id: 'RES-BOAT',
      unitLabel: 'boats',
      requiresPassableRoad: false,
      supportsFloodedAccess: true,
      speedKmh: 18,
    });
    expect(res.zonePopulations).toEqual([{ zoneId: 'ZONE-A', population: 4800 }]);

    const baseZones: ZoneInfo[] = [
      {
        id: 'ZONE-A',
        name: 'Zone A',
        centroid: { lat: 13.01, lng: 80.22 },
        polygon: [],
        population: 1000,
        damageScoreRaw: 0.8,
        peopleDetectedCount: 3,
        facilityProximityRaw: 0.4,
        accessDifficultyRaw: 0.7,
        floodedAccessOnly: true,
        nearestNodeId: 'N-1',
        priorityScore: 70,
        contributions: {
          damage: 24,
          populationExposure: 10,
          peopleDetected: 12,
          criticalFacilityProximity: 6,
          accessDifficulty: 7,
        },
        evidenceIds: [],
        source: 'COMPUTED',
      },
      {
        id: 'ZONE-B',
        name: 'Zone B',
        centroid: { lat: 13.02, lng: 80.23 },
        polygon: [],
        population: 2200,
        damageScoreRaw: 0.2,
        peopleDetectedCount: 0,
        facilityProximityRaw: 0.2,
        accessDifficultyRaw: 0.2,
        floodedAccessOnly: false,
        nearestNodeId: 'N-2',
        priorityScore: 25,
        contributions: {
          damage: 6,
          populationExposure: 10,
          peopleDetected: 0,
          criticalFacilityProximity: 3,
          accessDifficulty: 2,
        },
        evidenceIds: [],
        source: 'COMPUTED',
      },
    ];
    const updated = applyZonePopulations(baseZones, res.zonePopulations);
    expect(updated[0].population).toBe(4800);
    expect(updated[1].population).toBe(2200);
  });

  it('rejects bad CSV structure, missing columns, empty id, and negative or non-numeric quantities', () => {
    expect(parseResourcesAndZonesCsv('kind,id,quantity').error).toMatch(/header row/i);
    expect(parseResourcesAndZonesCsv('id,name\n1,a').error).toMatch(/requires columns/i);
    expect(parseResourcesAndZonesCsv('kind,id,quantity\nresource,,5').error).toMatch(
      /invalid quantity on row 2/i,
    );
    expect(parseResourcesAndZonesCsv('kind,id,quantity\nresource,R1,-2').error).toMatch(
      /invalid quantity on row 2/i,
    );
    expect(parseResourcesAndZonesCsv('kind,id,quantity\nresource,R1,abc').error).toMatch(
      /invalid quantity on row 2/i,
    );
  });

  it('validates all built-in SAMPLE_TEMPLATES parse cleanly without errors', () => {
    expect(parseTelemetryText(SAMPLE_TEMPLATES.telemetryCsv).error).toBeUndefined();
    expect(parseIntrinsicsJson(SAMPLE_TEMPLATES.intrinsicsJson).error).toBeUndefined();
    expect(parseNetworkGeoJson(SAMPLE_TEMPLATES.networkGeoJson).error).toBeUndefined();
    expect(parseResourcesAndZonesCsv(SAMPLE_TEMPLATES.resourcesCsv).error).toBeUndefined();
    expect(parseGroundTruthCsv(SAMPLE_TEMPLATES.groundTruthCsv).error).toBeUndefined();
  });
});
