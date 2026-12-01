import type {
  CameraIntrinsics,
  DamageAssessmentItem,
  DetectionRecord,
  Facility,
  GroundTruthPoint,
  ResourceStock,
  RoadEdge,
  RoadNode,
  TelemetrySample,
  ZoneInfo,
} from '../../shared/types.ts';
import { georeferencePixel, getDetectionAnchorPixel } from './georeference.ts';
import { scoreZones } from './scoring.ts';
import { interpolateTelemetry } from './telemetry.ts';

export interface DemoScenarioBundle {
  missionName: string;
  beforeImageDataUrl: string;
  afterImageDataUrl: string;
  sarPreviewDataUrl: string;
  intrinsics: CameraIntrinsics;
  telemetry: TelemetrySample[];
  detections: DetectionRecord[];
  damageItems: DamageAssessmentItem[];
  zones: ZoneInfo[];
  facilities: Facility[];
  nodes: RoadNode[];
  edges: RoadEdge[];
  resources: ResourceStock[];
  groundTruth: GroundTruthPoint[];
  gsdMetersPerPixel: number;
}

function svgToDataUrl(svg: string): string {
  const encoded = encodeURIComponent(svg.trim());
  return `data:image/svg+xml;utf8,${encoded}`;
}

/**
 * Generates synthetic before-flood and after-flood satellite images plus a pre-rendered SAR
 * preview in code (SVG data URLs, keeping repository size tiny).
 */
export function buildDemoSatelliteSvgs(): {
  beforeSvgDataUrl: string;
  afterSvgDataUrl: string;
  sarSvgDataUrl: string;
} {
  const beforeSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
      <rect width="800" height="520" fill="#3a4f39"/>
      <rect x="0" y="0" width="800" height="520" fill="#445c42" opacity="0.5"/>
      <!-- Dry fields and urban blocks -->
      <rect x="40" y="40" width="210" height="150" fill="#5e6e54" rx="4"/>
      <rect x="290" y="35" width="210" height="155" fill="#637357" rx="4"/>
      <rect x="540" y="40" width="220" height="160" fill="#56674d" rx="4"/>
      <rect x="50" y="320" width="220" height="160" fill="#5b6a50" rx="4"/>
      <rect x="310" y="325" width="220" height="160" fill="#67765c" rx="4"/>
      <rect x="560" y="310" width="200" height="170" fill="#5a6b52" rx="4"/>
      <!-- Normal river channel -->
      <path d="M 0 245 Q 200 220 400 250 T 800 240 L 800 285 Q 600 295 400 288 T 0 280 Z" fill="#1d4e6b"/>
      <!-- Roads -->
      <line x1="0" y1="195" x2="800" y2="195" stroke="#8b8e93" stroke-width="14"/>
      <line x1="0" y1="305" x2="800" y2="305" stroke="#8b8e93" stroke-width="14"/>
      <line x1="160" y1="0" x2="160" y2="520" stroke="#7d8085" stroke-width="12"/>
      <line x1="415" y1="0" x2="415" y2="520" stroke="#96999e" stroke-width="16"/>
      <line x1="650" y1="0" x2="650" y2="520" stroke="#7d8085" stroke-width="12"/>
      <!-- Intact bridge -->
      <rect x="404" y="220" width="22" height="86" fill="#c0c4c9" stroke="#444" stroke-width="2"/>
      <!-- Buildings -->
      <rect x="70" y="65" width="52" height="36" fill="#d97757"/>
      <rect x="135" y="70" width="44" height="32" fill="#e2e8f0"/>
      <rect x="85" y="120" width="60" height="40" fill="#cbd5e1"/>
      <rect x="315" y="65" width="75" height="48" fill="#e2e8f0"/>
      <rect x="320" y="128" width="56" height="38" fill="#d48166"/>
      <rect x="575" y="75" width="64" height="42" fill="#cbd5e1"/>
      <rect x="580" y="135" width="55" height="38" fill="#e2e8f0"/>
      <rect x="90" y="345" width="60" height="42" fill="#e2e8f0"/>
      <rect x="180" y="355" width="54" height="40" fill="#cbd5e1"/>
      <rect x="340" y="350" width="64" height="45" fill="#d97757"/>
      <rect x="445" y="350" width="62" height="42" fill="#e2e8f0"/>
      <rect x="585" y="340" width="58" height="44" fill="#cbd5e1"/>
      <!-- Vehicles on intact road -->
      <rect x="240" y="191" width="18" height="8" fill="#f8fafc" rx="2"/>
      <rect x="470" y="191" width="18" height="8" fill="#fbbf24" rx="2"/>
      <text x="16" y="26" fill="#e2e8f0" font-family="sans-serif" font-size="13" font-weight="bold">SIMULATED BEFORE-FLOOD OPTICAL BASELINE</text>
    </svg>
  `;

  const afterSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
      <rect width="800" height="520" fill="#324433"/>
      <rect x="40" y="40" width="210" height="150" fill="#4f5f47" rx="4"/>
      <rect x="290" y="35" width="210" height="155" fill="#526249" rx="4"/>
      <rect x="540" y="40" width="220" height="160" fill="#495942" rx="4"/>
      <rect x="50" y="320" width="220" height="160" fill="#4a5844" rx="4"/>
      <rect x="310" y="325" width="220" height="160" fill="#55644d" rx="4"/>
      <rect x="560" y="310" width="200" height="170" fill="#4b5a45" rx="4"/>
      <!-- Expanded floodwater plume -->
      <path d="M 0 185 Q 190 155 400 185 T 800 180 L 800 390 Q 590 420 390 385 T 0 375 Z" fill="#1e4963" opacity="0.92"/>
      <!-- Silt & debris swirl -->
      <ellipse cx="220" cy="280" rx="140" ry="58" fill="#365d73" opacity="0.65"/>
      <ellipse cx="550" cy="295" rx="155" ry="62" fill="#2d5469" opacity="0.65"/>
      <!-- Roads (partially submerged) -->
      <line x1="0" y1="195" x2="800" y2="195" stroke="#536875" stroke-width="14"/>
      <line x1="0" y1="305" x2="800" y2="305" stroke="#2d4c5e" stroke-width="14"/>
      <line x1="160" y1="0" x2="160" y2="182" stroke="#7d8085" stroke-width="12"/>
      <line x1="160" y1="380" x2="160" y2="520" stroke="#7d8085" stroke-width="12"/>
      <line x1="415" y1="0" x2="415" y2="180" stroke="#96999e" stroke-width="16"/>
      <line x1="415" y1="385" x2="415" y2="520" stroke="#96999e" stroke-width="16"/>
      <line x1="650" y1="0" x2="650" y2="520" stroke="#64748b" stroke-width="12"/>
      <!-- Collapsed / washed-out central bridge span -->
      <rect x="404" y="196" width="22" height="28" fill="#94a3b8"/>
      <rect x="408" y="232" width="16" height="26" fill="#475569" transform="rotate(14 415 245)"/>
      <rect x="404" y="274" width="22" height="28" fill="#94a3b8"/>
      <!-- Buildings: intact, damaged roofs, submerged -->
      <rect x="70" y="65" width="52" height="36" fill="#d97757"/>
      <rect x="135" y="70" width="44" height="32" fill="#e2e8f0"/>
      <rect x="85" y="120" width="60" height="40" fill="#94a3b8"/>
      <!-- Roof damage on Zone A block -->
      <rect x="315" y="65" width="75" height="48" fill="#64748b"/>
      <polygon points="325,75 378,70 365,105 320,98" fill="#475569"/>
      <rect x="320" y="128" width="56" height="38" fill="#8c5848"/>
      <!-- Submerged southern structures -->
      <rect x="90" y="345" width="60" height="42" fill="#496f85" stroke="#cbd5e1" stroke-width="2"/>
      <rect x="180" y="355" width="54" height="40" fill="#50768d" stroke="#94a3b8" stroke-width="2"/>
      <rect x="340" y="350" width="64" height="45" fill="#7c4a3b" stroke="#e2e8f0" stroke-width="2"/>
      <rect x="445" y="350" width="62" height="42" fill="#627887"/>
      <rect x="585" y="340" width="58" height="44" fill="#cbd5e1"/>
      <!-- Stranded vehicles & rescue markers -->
      <rect x="235" y="191" width="18" height="8" fill="#f8fafc" rx="2"/>
      <rect x="515" y="301" width="18" height="8" fill="#f59e0b" rx="2"/>
      <circle cx="120" cy="366" r="5" fill="#ef4444"/>
      <circle cx="372" cy="372" r="5" fill="#ef4444"/>
      <text x="16" y="26" fill="#fde68a" font-family="sans-serif" font-size="13" font-weight="bold">SIMULATED POST-FLOOD IMAGERY (FLOOD + BRIDGE COLLAPSE)</text>
    </svg>
  `;

  const sarSvg = `
    <svg xmlns="http://www.w3.org/2000/svg" width="800" height="520" viewBox="0 0 800 520">
      <rect width="800" height="520" fill="#18181b"/>
      <rect x="40" y="40" width="210" height="150" fill="#3f3f46"/>
      <rect x="290" y="35" width="210" height="155" fill="#52525b"/>
      <rect x="540" y="40" width="220" height="160" fill="#3f3f46"/>
      <!-- Dark low-backscatter specular water return in SAR -->
      <path d="M 0 185 Q 190 155 400 185 T 800 180 L 800 390 Q 590 420 390 385 T 0 375 Z" fill="#09090b"/>
      <!-- Bright double-bounce corner reflector returns on standing buildings -->
      <rect x="70" y="65" width="52" height="36" fill="#e4e4e7"/>
      <rect x="315" y="65" width="75" height="48" fill="#a1a1aa"/>
      <rect x="90" y="345" width="60" height="42" fill="#f4f4f5"/>
      <rect x="340" y="350" width="64" height="45" fill="#d4d4d8"/>
      <text x="16" y="26" fill="#a1a1aa" font-family="monospace" font-size="13">PRE-RENDERED SAR BACKSCATTER PREVIEW (SIMULATED)</text>
    </svg>
  `;

  return {
    beforeSvgDataUrl: svgToDataUrl(beforeSvg),
    afterSvgDataUrl: svgToDataUrl(afterSvg),
    sarSvgDataUrl: svgToDataUrl(sarSvg),
  };
}

/**
 * Generates an animated synthetic UAV flood-survey video (WebM via canvas.captureStream)
 * at runtime in the browser so users can immediately test MediaPipe on-device detection,
 * IoU tracking, georeferencing, and annotated video export with zero large media in git.
 */
export async function generateSyntheticUavVideoBlob(durationSec = 6): Promise<Blob | null> {
  if (typeof document === 'undefined' || typeof MediaRecorder === 'undefined') {
    return null;
  }

  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx || typeof canvas.captureStream !== 'function') {
    return null;
  }

  const mimeCandidates = ['video/webm;codecs=vp8', 'video/webm;codecs=vp9', 'video/webm'];
  const mimeType = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m));
  if (!mimeType) return null;

  const stream = canvas.captureStream(15);
  const recorder = new MediaRecorder(stream, { mimeType });
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  return new Promise<Blob | null>((resolve) => {
    let settled = false;
    const finish = (blob: Blob | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(failsafeTimer);
      stream.getTracks().forEach((t) => t.stop());
      resolve(blob);
    };

    const failsafeTimer = window.setTimeout(
      () => {
        try {
          if (recorder.state === 'recording') {
            recorder.stop();
          }
        } catch {
          // Ignore stop error on timeout
        }
        finish(chunks.length > 0 ? new Blob(chunks, { type: mimeType }) : null);
      },
      Math.max(4000, durationSec * 1000 + 2500),
    );

    recorder.onstop = () => {
      finish(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => {
      finish(null);
    };

    try {
      recorder.start();
    } catch {
      finish(null);
      return;
    }
    const totalFrames = Math.max(15, Math.floor(durationSec * 15));
    let frame = 0;

    const drawFrame = () => {
      if (settled) return;
      const progress = frame / totalFrames;
      // Ground + floodwater background
      ctx.fillStyle = '#2d3f34';
      ctx.fillRect(0, 0, canvas.width, canvas.height);

      // Flood channel
      ctx.fillStyle = '#1e4a63';
      ctx.fillRect(0, 110, canvas.width, 165);

      // Causeway road
      ctx.fillStyle = '#64748b';
      ctx.fillRect(0, 72, canvas.width, 32);

      // Submerged rooftops
      ctx.fillStyle = '#cbd5e1';
      ctx.fillRect(110, 150, 95, 58);
      ctx.fillStyle = '#d97757';
      ctx.fillRect(360, 170, 110, 62);

      // Moving vehicle on causeway (left to right)
      const carX = 60 + progress * 340;
      ctx.fillStyle = '#f8fafc';
      ctx.fillRect(carX, 80, 42, 18);
      ctx.fillStyle = '#0f172a';
      ctx.fillRect(carX + 8, 83, 18, 12);

      // Moving boat
      const boatX = 500 - progress * 220;
      ctx.fillStyle = '#f59e0b';
      ctx.beginPath();
      ctx.moveTo(boatX, 240);
      ctx.lineTo(boatX + 48, 240);
      ctx.lineTo(boatX + 38, 256);
      ctx.lineTo(boatX + 10, 256);
      ctx.closePath();
      ctx.fill();

      // Persons on rooftops (distinct high-contrast silhouettes)
      const personPositions = [
        { x: 145 + Math.sin(progress * 6) * 4, y: 175 },
        { x: 172, y: 180 },
        { x: 410 + Math.cos(progress * 5) * 4, y: 196 },
      ];
      for (const p of personPositions) {
        ctx.fillStyle = '#ef4444';
        ctx.beginPath();
        ctx.arc(p.x, p.y - 8, 5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#f8fafc';
        ctx.fillRect(p.x - 4, p.y - 2, 8, 14);
      }

      ctx.fillStyle = 'rgba(15, 23, 42, 0.72)';
      ctx.fillRect(8, 8, 285, 22);
      ctx.fillStyle = '#fde68a';
      ctx.font = 'bold 11px monospace';
      ctx.fillText(`SIMULATED UAV STREAM  T+${(frame / 15).toFixed(1)}s`, 14, 23);

      frame += 1;
      if (frame <= totalFrames) {
        setTimeout(drawFrame, 1000 / 15);
      } else if (recorder.state === 'recording') {
        recorder.stop();
      } else {
        finish(chunks.length > 0 ? new Blob(chunks, { type: mimeType }) : null);
      }
    };

    drawFrame();
  });
}

/**
 * Builds the complete fictional flood disaster scenario bundle.
 * All coordinates are centered around an illustrative river-corridor flood zone (13.01N, 80.23E)
 * and clearly tagged SIMULATED SAMPLE.
 */
export function createDemoFloodScenario(): DemoScenarioBundle {
  const { beforeSvgDataUrl, afterSvgDataUrl, sarSvgDataUrl } = buildDemoSatelliteSvgs();

  const intrinsics: CameraIntrinsics = {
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
  };

  const telemetry: TelemetrySample[] = [
    {
      timestampSec: 0,
      lat: 13.0124,
      lon: 80.2286,
      heightM: 110,
      yawDeg: 45,
      pitchDeg: -55,
      rollDeg: 0,
      groundElevationM: 9.5,
    },
    {
      timestampSec: 3,
      lat: 13.0138,
      lon: 80.2312,
      heightM: 112,
      yawDeg: 62,
      pitchDeg: -58,
      rollDeg: 1.5,
      groundElevationM: 9.8,
    },
    {
      timestampSec: 6,
      lat: 13.0154,
      lon: 80.2345,
      heightM: 108,
      yawDeg: 85,
      pitchDeg: -65,
      rollDeg: -1.0,
      groundElevationM: 10.2,
    },
    {
      timestampSec: 9,
      lat: 13.0169,
      lon: 80.2374,
      heightM: 105,
      yawDeg: 110,
      pitchDeg: -72,
      rollDeg: 0,
      groundElevationM: 10.5,
    },
  ];

  const rawDetections: Array<{
    id: string;
    trackId: string;
    className: string;
    confidence: number;
    bbox: [number, number, number, number];
    frame: number;
    timestampSec: number;
  }> = [
    {
      id: 'DET-001',
      trackId: 'TRK-001',
      className: 'person',
      confidence: 0.91,
      bbox: [460, 210, 520, 255],
      frame: 18,
      timestampSec: 1.2,
    },
    {
      id: 'DET-002',
      trackId: 'TRK-002',
      className: 'person',
      confidence: 0.87,
      bbox: [470, 260, 530, 302],
      frame: 24,
      timestampSec: 1.6,
    },
    {
      id: 'DET-003',
      trackId: 'TRK-003',
      className: 'car',
      confidence: 0.89,
      bbox: [215, 290, 275, 365],
      frame: 36,
      timestampSec: 2.4,
    },
    {
      id: 'DET-004',
      trackId: 'TRK-004',
      className: 'boat',
      confidence: 0.84,
      bbox: [635, 595, 710, 690],
      frame: 60,
      timestampSec: 4.0,
    },
    {
      id: 'DET-005',
      trackId: 'TRK-005',
      className: 'person',
      confidence: 0.93,
      bbox: [515, 625, 575, 665],
      frame: 78,
      timestampSec: 5.2,
    },
    {
      id: 'DET-006',
      trackId: 'TRK-006',
      className: 'truck',
      confidence: 0.82,
      bbox: [230, 690, 310, 775],
      frame: 105,
      timestampSec: 7.0,
    },
  ];

  const detections: DetectionRecord[] = rawDetections.map((d) => {
    const tSample = interpolateTelemetry(telemetry, d.timestampSec)!;
    const anchor = getDetectionAnchorPixel(d.bbox, tSample.pitchDeg, 1280, 720);
    const geo = georeferencePixel({
      pixelX: anchor.pixelX,
      pixelY: anchor.pixelY,
      frameWidth: 1280,
      frameHeight: 720,
      telemetry: tSample,
      intrinsics,
    });
    return {
      ...d,
      lat: geo.lat,
      lon: geo.lon,
      elevationM: tSample.groundElevationM ?? null,
      uncertaintyM: geo.uncertaintyM ? Number(geo.uncertaintyM.toFixed(2)) : null,
      source: 'SIMULATED SAMPLE',
      georefReason: geo.reason,
    };
  });

  // Ground truth points within realistic 1.8m–4.8m offset from georeferenced predictions
  const groundTruth: GroundTruthPoint[] = detections
    .filter((d) => d.lat !== null && d.lon !== null)
    .map((d, idx) => {
      const latOffsetDeg = ((idx % 2 === 0 ? 1 : -1) * (1.8 + idx * 0.45)) / 111132;
      const lonOffsetDeg = ((idx % 3 === 0 ? -1 : 1) * (2.1 + idx * 0.35)) / 108400;
      return {
        id: d.id,
        trueLat: Number(((d.lat ?? 0) + latOffsetDeg).toFixed(6)),
        trueLon: Number(((d.lon ?? 0) + lonOffsetDeg).toFixed(6)),
      };
    });

  const damageItems: DamageAssessmentItem[] = [
    {
      id: 'DMG-001',
      className: 'bridge',
      damageLevel: 'destroyed',
      confidence: 0.94,
      box2d: [375, 495, 580, 545],
      reason: 'Central masonry deck span collapsed into swollen river channel.',
      lat: 13.0148,
      lon: 80.2334,
      zoneId: 'ZONE-A',
      timestamp: '2026-11-30T10:15:00Z',
      source: 'SIMULATED SAMPLE',
    },
    {
      id: 'DMG-002',
      className: 'building',
      damageLevel: 'major',
      confidence: 0.89,
      box2d: [120, 390, 225, 495],
      reason: 'Partial roof shear and structural debris visible across residential block.',
      lat: 13.0156,
      lon: 80.2312,
      zoneId: 'ZONE-A',
      timestamp: '2026-11-30T10:15:00Z',
      source: 'SIMULATED SAMPLE',
    },
    {
      id: 'DMG-003',
      className: 'flooded_area',
      damageLevel: 'major',
      confidence: 0.96,
      box2d: [350, 40, 740, 960],
      reason: 'Widespread muddy inundation covering low-lying south bank residential roads.',
      lat: 13.0129,
      lon: 80.2321,
      zoneId: 'ZONE-B',
      timestamp: '2026-11-30T10:15:00Z',
      source: 'SIMULATED SAMPLE',
    },
    {
      id: 'DMG-004',
      className: 'road',
      damageLevel: 'minor',
      confidence: 0.81,
      box2d: [355, 10, 395, 980],
      reason: 'Shallow standing water along northern arterial shoulder; passable with caution.',
      lat: 13.0169,
      lon: 80.2361,
      zoneId: 'ZONE-C',
      timestamp: '2026-11-30T10:15:00Z',
      source: 'SIMULATED SAMPLE',
    },
  ];

  const nodes: RoadNode[] = [
    { id: 'N-DEPOT', name: 'Central Staging Depot', lat: 13.0215, lng: 80.2235 },
    { id: 'N-NORTH-JCT', name: 'North Arterial Junction', lat: 13.0185, lng: 80.2315 },
    { id: 'N-BRIDGE-N', name: 'River Bridge North Approach', lat: 13.0162, lng: 80.2334 },
    { id: 'N-BRIDGE-S', name: 'River Bridge South Approach', lat: 13.0135, lng: 80.2334 },
    { id: 'N-EAST-BYP', name: 'East Elevated Causeway', lat: 13.0172, lng: 80.2425 },
    { id: 'N-ZONE-A', name: 'Zone A — Riverbank Ward', lat: 13.0149, lng: 80.2304 },
    { id: 'N-ZONE-B', name: 'Zone B — South Basin Colony', lat: 13.0112, lng: 80.2325 },
    { id: 'N-ZONE-C', name: 'Zone C — East Highground', lat: 13.0145, lng: 80.2412 },
    { id: 'N-ZONE-D', name: 'Zone D — West Canal Pocket', lat: 13.0118, lng: 80.2248 },
  ];

  const edges: RoadEdge[] = [
    {
      id: 'E-1',
      name: 'Depot Express Link',
      from: 'N-DEPOT',
      to: 'N-NORTH-JCT',
      distanceKm: 1.15,
      status: 'open',
    },
    {
      id: 'E-2',
      name: 'Depot West Spur',
      from: 'N-DEPOT',
      to: 'N-ZONE-D',
      distanceKm: 1.45,
      status: 'flooded',
    },
    {
      id: 'E-3',
      name: 'North Bridge Approach',
      from: 'N-NORTH-JCT',
      to: 'N-BRIDGE-N',
      distanceKm: 0.42,
      status: 'open',
    },
    {
      id: 'E-4',
      name: 'Main River Bridge',
      from: 'N-BRIDGE-N',
      to: 'N-BRIDGE-S',
      distanceKm: 0.31,
      status: 'blocked',
    },
    {
      id: 'E-5',
      name: 'West Riverbank Road',
      from: 'N-NORTH-JCT',
      to: 'N-ZONE-A',
      distanceKm: 0.55,
      status: 'flooded',
    },
    {
      id: 'E-6',
      name: 'East Elevated Bypass',
      from: 'N-NORTH-JCT',
      to: 'N-EAST-BYP',
      distanceKm: 1.35,
      status: 'open',
    },
    {
      id: 'E-7',
      name: 'East Causeway South',
      from: 'N-EAST-BYP',
      to: 'N-ZONE-C',
      distanceKm: 0.48,
      status: 'open',
    },
    {
      id: 'E-8',
      name: 'South Basin Connector',
      from: 'N-ZONE-C',
      to: 'N-BRIDGE-S',
      distanceKm: 0.96,
      status: 'flooded',
    },
    {
      id: 'E-9',
      name: 'Colony Inner Road',
      from: 'N-BRIDGE-S',
      to: 'N-ZONE-B',
      distanceKm: 0.35,
      status: 'flooded',
    },
    {
      id: 'E-10',
      name: 'Canal Embankment Track',
      from: 'N-ZONE-A',
      to: 'N-ZONE-D',
      distanceKm: 0.78,
      status: 'blocked',
    },
  ];

  const facilities: Facility[] = [
    {
      id: 'FAC-HOSP-1',
      name: 'Kaveri Trauma & General Hospital',
      type: 'hospital',
      lat: 13.0191,
      lng: 80.2295,
      capacity: 180,
      status: 'operational',
      nodeId: 'N-NORTH-JCT',
    },
    {
      id: 'FAC-SHLT-1',
      name: 'Govt Higher Secondary Relief Shelter',
      type: 'shelter',
      lat: 13.0151,
      lng: 80.2418,
      capacity: 650,
      status: 'operational',
      nodeId: 'N-ZONE-C',
    },
    {
      id: 'FAC-SCHL-1',
      name: 'South Basin Municipal School',
      type: 'school',
      lat: 13.0119,
      lng: 80.2331,
      capacity: 320,
      status: 'damaged',
      nodeId: 'N-ZONE-B',
    },
    {
      id: 'FAC-BRDG-1',
      name: 'Central Arterial Bridge',
      type: 'bridge',
      lat: 13.0148,
      lng: 80.2334,
      capacity: 0,
      status: 'damaged',
      nodeId: 'N-BRIDGE-N',
    },
    {
      id: 'FAC-DEPOT-1',
      name: 'State SDRF/NDRF Forward Depot',
      type: 'depot',
      lat: 13.0215,
      lng: 80.2235,
      capacity: 500,
      status: 'operational',
      nodeId: 'N-DEPOT',
    },
  ];

  const baseZones: ZoneInfo[] = [
    {
      id: 'ZONE-A',
      name: 'Zone A — Riverbank Ward',
      polygon: [
        { lat: 13.0165, lng: 80.2282 },
        { lat: 13.0165, lng: 80.2328 },
        { lat: 13.0137, lng: 80.2328 },
        { lat: 13.0137, lng: 80.2282 },
      ],
      centroid: { lat: 13.0149, lng: 80.2304 },
      population: 4800,
      damageScoreRaw: 0.88,
      peopleDetectedCount: 3,
      facilityProximityRaw: 0.85,
      accessDifficultyRaw: 0.78,
      floodedAccessOnly: true,
      nearestNodeId: 'N-ZONE-A',
      priorityScore: 0,
      contributions: {
        damage: 0,
        populationExposure: 0,
        peopleDetected: 0,
        criticalFacilityProximity: 0,
        accessDifficulty: 0,
      },
      evidenceIds: ['DET-001', 'DET-002', 'DMG-001', 'DMG-002'],
      source: 'SIMULATED SAMPLE',
    },
    {
      id: 'ZONE-B',
      name: 'Zone B — South Basin Colony',
      polygon: [
        { lat: 13.0132, lng: 80.2298 },
        { lat: 13.0132, lng: 80.2355 },
        { lat: 13.0098, lng: 80.2355 },
        { lat: 13.0098, lng: 80.2298 },
      ],
      centroid: { lat: 13.0112, lng: 80.2325 },
      population: 6400,
      damageScoreRaw: 0.79,
      peopleDetectedCount: 2,
      facilityProximityRaw: 0.74,
      accessDifficultyRaw: 0.92,
      floodedAccessOnly: true,
      nearestNodeId: 'N-ZONE-B',
      priorityScore: 0,
      contributions: {
        damage: 0,
        populationExposure: 0,
        peopleDetected: 0,
        criticalFacilityProximity: 0,
        accessDifficulty: 0,
      },
      evidenceIds: ['DET-004', 'DET-005', 'DMG-003', 'FAC-SCHL-1'],
      source: 'SIMULATED SAMPLE',
    },
    {
      id: 'ZONE-C',
      name: 'Zone C — East Highground',
      polygon: [
        { lat: 13.0166, lng: 80.2385 },
        { lat: 13.0166, lng: 80.2442 },
        { lat: 13.0128, lng: 80.2442 },
        { lat: 13.0128, lng: 80.2385 },
      ],
      centroid: { lat: 13.0145, lng: 80.2412 },
      population: 3100,
      damageScoreRaw: 0.34,
      peopleDetectedCount: 1,
      facilityProximityRaw: 0.65,
      accessDifficultyRaw: 0.2,
      floodedAccessOnly: false,
      nearestNodeId: 'N-ZONE-C',
      priorityScore: 0,
      contributions: {
        damage: 0,
        populationExposure: 0,
        peopleDetected: 0,
        criticalFacilityProximity: 0,
        accessDifficulty: 0,
      },
      evidenceIds: ['DET-006', 'DMG-004', 'FAC-SHLT-1'],
      source: 'SIMULATED SAMPLE',
    },
    {
      id: 'ZONE-D',
      name: 'Zone D — West Canal Pocket',
      polygon: [
        { lat: 13.0135, lng: 80.2225 },
        { lat: 13.0135, lng: 80.2275 },
        { lat: 13.0102, lng: 80.2275 },
        { lat: 13.0102, lng: 80.2225 },
      ],
      centroid: { lat: 13.0118, lng: 80.2248 },
      population: 2200,
      damageScoreRaw: 0.62,
      peopleDetectedCount: 0,
      facilityProximityRaw: 0.4,
      accessDifficultyRaw: 0.72,
      floodedAccessOnly: true,
      nearestNodeId: 'N-ZONE-D',
      priorityScore: 0,
      contributions: {
        damage: 0,
        populationExposure: 0,
        peopleDetected: 0,
        criticalFacilityProximity: 0,
        accessDifficulty: 0,
      },
      evidenceIds: ['DMG-003'],
      source: 'SIMULATED SAMPLE',
    },
  ];

  const resources: ResourceStock[] = [
    {
      id: 'RES-BOAT',
      name: 'Inflatable Rescue Boats (Motorized)',
      type: 'rescue_boat',
      totalAvailable: 4,
      unitLabel: 'boats',
      requiresPassableRoad: false,
      supportsFloodedAccess: true,
      speedKmh: 16,
      homeNodeId: 'N-DEPOT',
    },
    {
      id: 'RES-AMB',
      name: 'ALS Emergency Ambulances',
      type: 'ambulance',
      totalAvailable: 3,
      unitLabel: 'vehicles',
      requiresPassableRoad: true,
      supportsFloodedAccess: false,
      speedKmh: 42,
      homeNodeId: 'N-DEPOT',
    },
    {
      id: 'RES-NDRF',
      name: 'NDRF Urban Flood Response Teams',
      type: 'ndrf_team',
      totalAvailable: 3,
      unitLabel: 'teams',
      requiresPassableRoad: false,
      supportsFloodedAccess: true,
      speedKmh: 20,
      homeNodeId: 'N-DEPOT',
    },
    {
      id: 'RES-DRONE',
      name: 'Tactical Recon & Drop Drones',
      type: 'drone',
      totalAvailable: 2,
      unitLabel: 'UAVs',
      requiresPassableRoad: false,
      supportsFloodedAccess: true,
      speedKmh: 55,
      homeNodeId: 'N-DEPOT',
    },
    {
      id: 'RES-MED',
      name: 'Emergency Trauma & Cholera Kits',
      type: 'medical_kit',
      totalAvailable: 24,
      unitLabel: 'kits',
      requiresPassableRoad: false,
      supportsFloodedAccess: true,
      speedKmh: 22,
      homeNodeId: 'N-DEPOT',
    },
    {
      id: 'RES-FOOD',
      name: 'Ready-to-Eat Flood Relief Packs',
      type: 'food_pack',
      totalAvailable: 30,
      unitLabel: 'crates',
      requiresPassableRoad: false,
      supportsFloodedAccess: true,
      speedKmh: 22,
      homeNodeId: 'N-DEPOT',
    },
    {
      id: 'RES-WATER',
      name: 'Potable Water Purification Units',
      type: 'water_unit',
      totalAvailable: 12,
      unitLabel: 'units',
      requiresPassableRoad: false,
      supportsFloodedAccess: true,
      speedKmh: 22,
      homeNodeId: 'N-DEPOT',
    },
  ];

  const zones = scoreZones(baseZones);

  return {
    missionName: 'Adyar-Corridor Flood Exercise (Simulated)',
    beforeImageDataUrl: beforeSvgDataUrl,
    afterImageDataUrl: afterSvgDataUrl,
    sarPreviewDataUrl: sarSvgDataUrl,
    intrinsics,
    telemetry,
    detections,
    damageItems,
    zones,
    facilities,
    nodes,
    edges,
    resources,
    groundTruth,
    gsdMetersPerPixel: 0.45,
  };
}
