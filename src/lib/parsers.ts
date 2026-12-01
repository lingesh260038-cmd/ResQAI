import type {
  CameraIntrinsics,
  Facility,
  GroundTruthPoint,
  ResourceStock,
  RoadEdge,
  RoadNode,
  TelemetrySample,
  ZoneInfo,
} from '../../shared/types.ts';
import { SIMULATED_NAVIC_NMEA_LOG } from './nmea.ts';

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(current.trim());
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current.trim());
  return result;
}

/**
 * Parses telemetry CSV or JSON into validated TelemetrySample records.
 */
export function parseTelemetryText(raw: string): { samples: TelemetrySample[]; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { samples: [], error: 'Telemetry input is empty.' };

  if (trimmed.startsWith('[') || trimmed.startsWith('{')) {
    try {
      const parsed: unknown = JSON.parse(trimmed);
      const arr = Array.isArray(parsed) ? parsed : [parsed];
      const samples: TelemetrySample[] = [];
      for (const item of arr) {
        if (typeof item !== 'object' || item === null) continue;
        const rec = item as Record<string, unknown>;
        const timestampSec = Number(rec.timestampSec ?? rec.timestamp ?? 0);
        const lat = Number(rec.lat ?? rec.latitude);
        const lon = Number(rec.lon ?? rec.lng ?? rec.longitude);
        const heightM = Number(rec.heightM ?? rec.height_m ?? rec.altitude ?? 100);
        const yawDeg = Number(rec.yawDeg ?? rec.yaw ?? 0);
        const pitchDeg = Number(rec.pitchDeg ?? rec.pitch ?? -90);
        const rollDeg = Number(rec.rollDeg ?? rec.roll ?? 0);
        if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(heightM)) {
          return {
            samples: [],
            error: 'Invalid numeric coordinate or altitude in telemetry JSON.',
          };
        }
        samples.push({
          timestampSec,
          lat,
          lon,
          heightM,
          yawDeg,
          pitchDeg,
          rollDeg,
          groundElevationM:
            rec.groundElevationM !== undefined ? Number(rec.groundElevationM) : undefined,
        });
      }
      return samples.length > 0
        ? { samples }
        : { samples: [], error: 'No valid telemetry entries found.' };
    } catch {
      return { samples: [], error: 'Malformed JSON in telemetry file.' };
    }
  }

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      samples: [],
      error: 'Telemetry CSV must contain a header row and at least one data row.',
    };
  }
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idx = (names: string[]) => headers.findIndex((h) => names.includes(h));

  const tIdx = idx(['timestampsec', 'timestamp', 'time']);
  const latIdx = idx(['lat', 'latitude']);
  const lonIdx = idx(['lon', 'lng', 'longitude']);
  const hIdx = idx(['heightm', 'height_m', 'height', 'altitude']);
  const yawIdx = idx(['yawdeg', 'yaw']);
  const pitchIdx = idx(['pitchdeg', 'pitch']);
  const rollIdx = idx(['rolldeg', 'roll']);
  const elevIdx = idx(['groundelevationm', 'elevation_m', 'elevation']);

  if (latIdx === -1 || lonIdx === -1 || hIdx === -1) {
    return {
      samples: [],
      error: 'Telemetry CSV requires latitude (lat), longitude (lon), and heightM columns.',
    };
  }

  const samples: TelemetrySample[] = [];
  for (let r = 1; r < lines.length; r++) {
    const cols = splitCsvLine(lines[r]);
    const lat = Number(cols[latIdx]);
    const lon = Number(cols[lonIdx]);
    const heightM = Number(cols[hIdx]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || !Number.isFinite(heightM)) {
      return { samples: [], error: `Invalid numeric value on CSV row ${r + 1}.` };
    }
    samples.push({
      timestampSec: tIdx >= 0 ? Number(cols[tIdx]) || 0 : r - 1,
      lat,
      lon,
      heightM,
      yawDeg: yawIdx >= 0 ? Number(cols[yawIdx]) || 0 : 0,
      pitchDeg: pitchIdx >= 0 ? Number(cols[pitchIdx]) || -90 : -90,
      rollDeg: rollIdx >= 0 ? Number(cols[rollIdx]) || 0 : 0,
      groundElevationM: elevIdx >= 0 && cols[elevIdx] !== '' ? Number(cols[elevIdx]) : undefined,
    });
  }
  return { samples };
}

/**
 * Parses camera intrinsics JSON.
 */
export function parseIntrinsicsJson(raw: string): {
  intrinsics?: CameraIntrinsics;
  error?: string;
} {
  try {
    const obj = JSON.parse(raw) as Record<string, unknown>;
    const fx = Number(obj.fx);
    const fy = Number(obj.fy);
    const cx = Number(obj.cx);
    const cy = Number(obj.cy);
    const calibrationWidth = Number(obj.calibrationWidth ?? obj.width);
    const calibrationHeight = Number(obj.calibrationHeight ?? obj.height);
    if (
      !Number.isFinite(fx) ||
      !Number.isFinite(fy) ||
      !Number.isFinite(cx) ||
      !Number.isFinite(cy) ||
      !Number.isFinite(calibrationWidth) ||
      !Number.isFinite(calibrationHeight) ||
      fx <= 0 ||
      fy <= 0 ||
      calibrationWidth <= 0 ||
      calibrationHeight <= 0
    ) {
      return {
        error:
          'Intrinsics must specify positive fx, fy, cx, cy, calibrationWidth, calibrationHeight.',
      };
    }
    return {
      intrinsics: {
        fx,
        fy,
        cx,
        cy,
        calibrationWidth,
        calibrationHeight,
        k1: obj.k1 !== undefined ? Number(obj.k1) : 0,
        k2: obj.k2 !== undefined ? Number(obj.k2) : 0,
        p1: obj.p1 !== undefined ? Number(obj.p1) : 0,
        p2: obj.p2 !== undefined ? Number(obj.p2) : 0,
      },
    };
  } catch {
    return { error: 'Invalid JSON syntax in camera intrinsics.' };
  }
}

/**
 * Parses Ground Truth CSV (`id,true_lat,true_lon`).
 */
export function parseGroundTruthCsv(raw: string): { points: GroundTruthPoint[]; error?: string } {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      points: [],
      error: 'Ground truth CSV must have a header (id,true_lat,true_lon) and rows.',
    };
  }
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const idIdx = headers.indexOf('id');
  const latIdx = headers.findIndex((h) => h === 'true_lat' || h === 'lat');
  const lonIdx = headers.findIndex((h) => h === 'true_lon' || h === 'lon' || h === 'lng');

  if (idIdx === -1 || latIdx === -1 || lonIdx === -1) {
    return { points: [], error: 'Ground truth CSV must include columns: id, true_lat, true_lon.' };
  }

  const points: GroundTruthPoint[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const id = cols[idIdx];
    const trueLat = Number(cols[latIdx]);
    const trueLon = Number(cols[lonIdx]);
    if (!id || !Number.isFinite(trueLat) || !Number.isFinite(trueLon)) {
      return { points: [], error: `Invalid ground truth row at line ${i + 1}.` };
    }
    points.push({ id, trueLat, trueLon });
  }
  return { points };
}

/**
 * Parses GeoJSON FeatureCollection containing road edges (LineString) and facilities (Point).
 */
export function parseNetworkGeoJson(raw: string): {
  facilities: Facility[];
  nodes: RoadNode[];
  edges: RoadEdge[];
  error?: string;
} {
  try {
    const parsed = JSON.parse(raw) as {
      type?: string;
      features?: Array<{
        geometry?: { type?: string; coordinates?: unknown };
        properties?: Record<string, unknown>;
      }>;
    };
    if (parsed.type !== 'FeatureCollection' || !Array.isArray(parsed.features)) {
      return {
        facilities: [],
        nodes: [],
        edges: [],
        error: 'GeoJSON must be a FeatureCollection.',
      };
    }

    const facilities: Facility[] = [];
    const nodesMap = new Map<string, RoadNode>();
    const edges: RoadEdge[] = [];

    for (const feat of parsed.features) {
      const props = feat.properties ?? {};
      const geom = feat.geometry;
      if (!geom) continue;

      if (
        geom.type === 'Point' &&
        Array.isArray(geom.coordinates) &&
        geom.coordinates.length >= 2
      ) {
        const lng = Number(geom.coordinates[0]);
        const lat = Number(geom.coordinates[1]);
        const id = String(props.id ?? `FAC-${facilities.length + 1}`);
        const nodeId = String(props.nodeId ?? `N-${id}`);
        nodesMap.set(nodeId, { id: nodeId, name: String(props.name ?? id), lat, lng });
        facilities.push({
          id,
          name: String(props.name ?? 'Facility'),
          type: (props.facilityType as Facility['type']) ?? 'shelter',
          lat,
          lng,
          capacity: Number(props.capacity ?? 100),
          status: (props.status as Facility['status']) ?? 'operational',
          nodeId,
        });
      } else if (
        geom.type === 'LineString' &&
        Array.isArray(geom.coordinates) &&
        geom.coordinates.length >= 2
      ) {
        const coords = geom.coordinates as number[][];
        const fromId = String(props.from ?? `N-EDGE-${edges.length}-A`);
        const toId = String(props.to ?? `N-EDGE-${edges.length}-B`);
        const startCoord = coords[0];
        const endCoord = coords[coords.length - 1];
        if (!nodesMap.has(fromId)) {
          nodesMap.set(fromId, {
            id: fromId,
            name: fromId,
            lat: startCoord[1],
            lng: startCoord[0],
          });
        }
        if (!nodesMap.has(toId)) {
          nodesMap.set(toId, { id: toId, name: toId, lat: endCoord[1], lng: endCoord[0] });
        }
        edges.push({
          id: String(props.id ?? `EDGE-${edges.length + 1}`),
          name: String(props.name ?? 'Road Segment'),
          from: fromId,
          to: toId,
          distanceKm: Number(props.distanceKm ?? 0.8),
          status: (props.status as RoadEdge['status']) ?? 'open',
        });
      }
    }

    return {
      facilities,
      nodes: Array.from(nodesMap.values()),
      edges,
    };
  } catch {
    return { facilities: [], nodes: [], edges: [], error: 'Malformed GeoJSON file.' };
  }
}

/**
 * Parses population and resource inventory CSV.
 */
export function parseResourcesAndZonesCsv(raw: string): {
  resources: ResourceStock[];
  zonePopulations: Array<{ zoneId: string; population: number }>;
  error?: string;
} {
  const lines = raw
    .trim()
    .split(/\r?\n/)
    .filter((l) => l.trim().length > 0);
  if (lines.length < 2) {
    return {
      resources: [],
      zonePopulations: [],
      error: 'CSV requires a header row and data rows.',
    };
  }
  const headers = splitCsvLine(lines[0]).map((h) => h.toLowerCase());
  const kindIdx = headers.indexOf('kind');
  const idIdx = headers.indexOf('id');
  const nameIdx = headers.indexOf('name');
  const typeIdx = headers.indexOf('type');
  const qtyIdx = headers.indexOf('quantity');

  if (kindIdx === -1 || idIdx === -1 || qtyIdx === -1) {
    return {
      resources: [],
      zonePopulations: [],
      error: 'CSV requires columns: kind, id, name, type, quantity.',
    };
  }

  const resources: ResourceStock[] = [];
  const zonePopulations: Array<{ zoneId: string; population: number }> = [];

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const kind = (cols[kindIdx] ?? '').toLowerCase();
    const id = cols[idIdx] ?? '';
    const qty = Number(cols[qtyIdx]);
    if (!id || !Number.isFinite(qty) || qty < 0) {
      return { resources: [], zonePopulations: [], error: `Invalid quantity on row ${i + 1}.` };
    }
    if (kind === 'zone_population') {
      zonePopulations.push({ zoneId: id, population: qty });
    } else if (kind === 'resource') {
      const rType = (cols[typeIdx] ?? 'ndrf_team') as ResourceStock['type'];
      const isAmbulance = rType === 'ambulance';
      resources.push({
        id,
        name: cols[nameIdx] || id,
        type: rType,
        totalAvailable: qty,
        unitLabel: isAmbulance ? 'vehicles' : rType === 'rescue_boat' ? 'boats' : 'units',
        requiresPassableRoad: isAmbulance,
        supportsFloodedAccess: !isAmbulance,
        speedKmh: isAmbulance ? 40 : 18,
        homeNodeId: 'N-DEPOT',
      });
    }
  }
  return { resources, zonePopulations };
}

/**
 * Generates downloadable sample template files for the Data Intake screen.
 */
export const SAMPLE_TEMPLATES = {
  telemetryCsv: [
    'timestampSec,lat,lon,heightM,yawDeg,pitchDeg,rollDeg,groundElevationM',
    '0,13.012400,80.228600,110,45,-55,0,9.5',
    '3,13.013800,80.231200,112,62,-58,1.5,9.8',
    '6,13.015400,80.234500,108,85,-65,-1.0,10.2',
  ].join('\n'),
  intrinsicsJson: JSON.stringify(
    {
      fx: 920,
      fy: 920,
      cx: 640,
      cy: 360,
      calibrationWidth: 1280,
      calibrationHeight: 720,
      k1: -0.02,
      k2: 0.004,
      p1: 0,
      p2: 0,
    },
    null,
    2,
  ),
  networkGeoJson: JSON.stringify(
    {
      type: 'FeatureCollection',
      features: [
        {
          type: 'Feature',
          geometry: { type: 'Point', coordinates: [80.2295, 13.0191] },
          properties: {
            id: 'FAC-HOSP-1',
            name: 'Kaveri Trauma Hospital',
            facilityType: 'hospital',
            capacity: 180,
            status: 'operational',
            nodeId: 'N-NORTH-JCT',
          },
        },
        {
          type: 'Feature',
          geometry: {
            type: 'LineString',
            coordinates: [
              [80.2235, 13.0215],
              [80.2315, 13.0185],
            ],
          },
          properties: {
            id: 'E-1',
            name: 'Depot Express Link',
            from: 'N-DEPOT',
            to: 'N-NORTH-JCT',
            distanceKm: 1.15,
            status: 'open',
          },
        },
      ],
    },
    null,
    2,
  ),
  resourcesCsv: [
    'kind,id,name,type,quantity',
    'resource,RES-BOAT,Inflatable Rescue Boats,rescue_boat,4',
    'resource,RES-AMB,ALS Ambulances,ambulance,3',
    'resource,RES-NDRF,NDRF Flood Teams,ndrf_team,3',
    'zone_population,ZONE-A,Riverbank Ward,population,4800',
    'zone_population,ZONE-B,South Basin Colony,population,6400',
  ].join('\n'),
  groundTruthCsv: [
    'id,true_lat,true_lon',
    'DET-001,13.012938,80.229140',
    'DET-002,13.013190,80.229430',
    'DET-003,13.014510,80.230510',
  ].join('\n'),
  nmeaLog: SIMULATED_NAVIC_NMEA_LOG,
};

export function applyZonePopulations(
  zones: ZoneInfo[],
  updates: Array<{ zoneId: string; population: number }>,
): ZoneInfo[] {
  const map = new Map(updates.map((u) => [u.zoneId, u.population]));
  return zones.map((z) => (map.has(z.id) ? { ...z, population: map.get(z.id)! } : z));
}
