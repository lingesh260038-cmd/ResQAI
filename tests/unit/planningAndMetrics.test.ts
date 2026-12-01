import { describe, expect, it } from 'vitest';
import type { DetectionRecord, RoadEdge, RoadNode } from '../../shared/types.ts';
import { allocateResources } from '../../src/lib/allocation.ts';
import {
  detectChangeRegionsFromBuffers,
  solveAffineFromThreePoints,
} from '../../src/lib/changeDetection.ts';
import { createDemoFloodScenario } from '../../src/lib/demoGenerator.ts';
import {
  buildDetectionsCsv,
  buildDetectionsGeoJson,
  sanitizeCsvTextCell,
} from '../../src/lib/exports.ts';
import { evaluateAccuracy, haversineDistanceM } from '../../src/lib/haversine.ts';
import { IoUTracker } from '../../src/lib/iouTracker.ts';
import { computeShortestRoute } from '../../src/lib/routing.ts';
import { scoreZones } from '../../src/lib/scoring.ts';

describe('Haversine & Accuracy Metrics', () => {
  it('computes mean, median, RMSE, p95 and PASS against 10m threshold', () => {
    const preds: DetectionRecord[] = [
      {
        id: 'D1',
        trackId: 'T1',
        className: 'person',
        confidence: 0.9,
        bbox: [0, 0, 100, 100],
        frame: 1,
        timestampSec: 0.1,
        lat: 13.0,
        lon: 80.0,
        elevationM: 10,
        uncertaintyM: 3,
        source: 'ON-DEVICE',
      },
      {
        id: 'D2',
        trackId: 'T2',
        className: 'car',
        confidence: 0.85,
        bbox: [0, 0, 100, 100],
        frame: 2,
        timestampSec: 0.2,
        lat: 13.001,
        lon: 80.001,
        elevationM: 10,
        uncertaintyM: 4,
        source: 'ON-DEVICE',
      },
    ];
    const gt = [
      { id: 'D1', trueLat: 13.0 + 4 / 111132, trueLon: 80.0 },
      { id: 'D2', trueLat: 13.001 + 6 / 111132, trueLon: 80.001 },
    ];
    const res = evaluateAccuracy(preds, gt, 10);
    expect(res.matchedCount).toBe(2);
    expect(res.meanErrorM).toBeCloseTo(5.0, 0);
    expect(res.medianErrorM).toBeCloseTo(5.0, 0);
    expect(res.rmseM).toBeGreaterThan(4.5);
    expect(res.p95ErrorM).toBeLessThan(6.5);
    expect(res.passed).toBe(true);
    expect(haversineDistanceM(13.0, 80.0, 13.0, 80.0)).toBe(0);
  });
});

describe('Zone Scoring, Dijkstra Routing & Resource Allocation', () => {
  it('scores zones deterministically and never over-allocates inventory', () => {
    const demo = createDemoFloodScenario();
    const scored = scoreZones(demo.zones);
    expect(scored[0].priorityScore).toBeGreaterThanOrEqual(scored[1].priorityScore);

    const plan = allocateResources(scored, demo.resources, demo.nodes, demo.edges);
    const assignedByRes = new Map<string, number>();
    for (const rec of plan.recommendations) {
      assignedByRes.set(
        rec.resourceId,
        (assignedByRes.get(rec.resourceId) ?? 0) + rec.unitsAssigned,
      );
      // Ambulances must never use flooded edges
      if (rec.resourceType === 'ambulance') {
        expect(rec.reason).not.toContain('Flood-capable');
      }
    }
    for (const stock of demo.resources) {
      expect(assignedByRes.get(stock.id) ?? 0).toBeLessThanOrEqual(stock.totalAvailable);
    }
  });

  it('excludes blocked edges in Dijkstra routing and detects unreachable nodes', () => {
    const nodes: RoadNode[] = [
      { id: 'A', name: 'A', lat: 13.0, lng: 80.0 },
      { id: 'B', name: 'B', lat: 13.01, lng: 80.0 },
      { id: 'C', name: 'C', lat: 13.02, lng: 80.0 },
    ];
    const edges: RoadEdge[] = [
      { id: 'E1', name: 'A-B', from: 'A', to: 'B', distanceKm: 1.0, status: 'blocked' },
      { id: 'E2', name: 'B-C', from: 'B', to: 'C', distanceKm: 1.0, status: 'flooded' },
    ];
    const blocked = computeShortestRoute(nodes, edges, 'A', 'B', {
      allowFlooded: true,
      speedKmh: 20,
    });
    expect(blocked.reachable).toBe(false);

    const dryOnly = computeShortestRoute(nodes, edges, 'B', 'C', {
      allowFlooded: false,
      speedKmh: 40,
    });
    expect(dryOnly.reachable).toBe(false);

    const boatRoute = computeShortestRoute(nodes, edges, 'B', 'C', {
      allowFlooded: true,
      speedKmh: 20,
    });
    expect(boatRoute.reachable).toBe(true);
    expect(boatRoute.usedFloodedEdge).toBe(true);
  });
});

describe('Change Detection, IoU Tracking & Safe Exports', () => {
  it('solves 3-point affine transform and detects connected change blocks', () => {
    const affine = solveAffineFromThreePoints(
      [
        { x: 10, y: 10 },
        { x: 100, y: 10 },
        { x: 10, y: 100 },
      ],
      [
        { x: 15, y: 12 },
        { x: 105, y: 12 },
        { x: 15, y: 102 },
      ],
    );
    expect(affine.c).toBeCloseTo(-5, 3);
    expect(affine.f).toBeCloseTo(-2, 3);

    const w = 64;
    const h = 64;
    const before = new Uint8ClampedArray(w * h * 4).fill(50);
    const after = new Uint8ClampedArray(w * h * 4).fill(50);
    // Paint a bright 32x32 changed quadrant
    for (let y = 0; y < 32; y++) {
      for (let x = 0; x < 32; x++) {
        const idx = (y * w + x) * 4;
        after[idx] = 220;
        after[idx + 1] = 220;
        after[idx + 2] = 220;
      }
    }

    const res = detectChangeRegionsFromBuffers(before, after, w, h, {
      sensitivity: 0.7,
      minAreaPixels: 256,
      gsdMetersPerPixel: 0.5,
      tileSize: 16,
    });
    expect(res.regions.length).toBeGreaterThan(0);
    expect(res.regions[0].areaSqM).toBeGreaterThan(0);
  });

  it('tracks overlapping boxes across frames with one trackId', () => {
    const tracker = new IoUTracker(0.3, 10);
    const f1 = tracker.update(
      [{ className: 'person', confidence: 0.9, bbox: [100, 100, 200, 200] }],
      1,
      0.1,
    );
    const f2 = tracker.update(
      [{ className: 'person', confidence: 0.88, bbox: [105, 108, 205, 208] }],
      2,
      0.2,
    );
    expect(f1[0].trackId).toBe(f2[0].trackId);
  });

  it('exports GeoJSON in [longitude, latitude] order and blocks CSV formula injection without altering coordinates', () => {
    const det: DetectionRecord = {
      id: '=CMD|calc',
      trackId: 'TRK-1',
      className: '+person',
      confidence: 0.9,
      bbox: [10, 20, 30, 40],
      frame: 5,
      timestampSec: 1.5,
      lat: 13.012345,
      lon: -80.234567,
      elevationM: 12.5,
      uncertaintyM: 3.1,
      source: 'ON-DEVICE',
    };

    const gj = buildDetectionsGeoJson([det]);
    expect(gj.name).toBe('ResQAI Detections');
    expect(gj.features[0].geometry?.coordinates).toEqual([-80.234567, 13.012345]);

    const csv = buildDetectionsCsv([det]);
    expect(sanitizeCsvTextCell('=1+1')).toBe(`"'=1+1"`);
    expect(csv).toContain(`"'=CMD|calc"`);
    expect(csv).toContain(`"'+person"`);
    // Negative numeric coordinate remains unquoted & unprefixed
    expect(csv).toContain(',13.012345,-80.234567,');
  });
});
