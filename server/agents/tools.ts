import { Type, type FunctionDeclaration } from '@google/genai';
import { z } from 'zod';
import type { MissionSnapshotSchema } from '../../shared/schemas.ts';
import type { ZoneInfo } from '../../shared/types.ts';
import { allocateResources } from '../../src/lib/allocation.ts';
import { haversineDistanceM } from '../../src/lib/haversine.ts';
import { computeShortestRoute } from '../../src/lib/routing.ts';
import { scoreZones } from '../../src/lib/scoring.ts';

export type MissionSnapshot = z.infer<typeof MissionSnapshotSchema>;

export const MISSION_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: 'getDetections',
    description:
      'Retrieve georeferenced object detections and damage observations, optionally filtered by className.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        className: {
          type: Type.STRING,
          description: 'Optional object class filter such as person, car, boat, building, bridge.',
        },
      },
    },
  },
  {
    name: 'findNearbyFacilities',
    description: 'Find critical facilities sorted by Haversine distance from a target coordinate.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        lat: { type: Type.NUMBER, description: 'Target latitude in decimal degrees.' },
        lon: { type: Type.NUMBER, description: 'Target longitude in decimal degrees.' },
        maxDistanceKm: { type: Type.NUMBER, description: 'Maximum search radius in kilometers.' },
      },
      required: ['lat', 'lon'],
    },
  },
  {
    name: 'computeRoute',
    description:
      'Compute shortest Dijkstra route on the road network between two node IDs, excluding blocked roads.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        startNodeId: { type: Type.STRING, description: 'Origin road node ID.' },
        endNodeId: { type: Type.STRING, description: 'Destination road node ID.' },
        allowFlooded: {
          type: Type.BOOLEAN,
          description: 'True for rescue boats/amphibious teams; false for wheeled ambulances.',
        },
        speedKmh: { type: Type.NUMBER, description: 'Assumed speed in km/h.' },
      },
      required: ['startNodeId', 'endNodeId', 'allowFlooded'],
    },
  },
  {
    name: 'scoreZones',
    description:
      'Compute deterministic priority scores and factor contributions for all disaster zones.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        topN: { type: Type.INTEGER, description: 'Optional limit on returned zones.' },
      },
    },
  },
  {
    name: 'allocateResources',
    description:
      'Run deterministic priority-ordered resource allocation respecting stock caps and road/flood constraints.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        includeUnmetNeeds: { type: Type.BOOLEAN, description: 'Include unmet need explanations.' },
      },
    },
  },
];

const GetDetectionsArgs = z.object({ className: z.string().max(60).optional() });
const FindNearbyArgs = z.object({
  lat: z.number().min(-90).max(90),
  lon: z.number().min(-180).max(180),
  maxDistanceKm: z.number().positive().max(500).optional(),
});
const ComputeRouteArgs = z.object({
  startNodeId: z.string().min(1).max(60),
  endNodeId: z.string().min(1).max(60),
  allowFlooded: z.boolean(),
  speedKmh: z.number().positive().max(150).optional(),
});
const ScoreZonesArgs = z.object({ topN: z.number().int().positive().max(50).optional() });
const AllocateArgs = z.object({ includeUnmetNeeds: z.boolean().optional() });

function snapshotZonesToFull(mission: MissionSnapshot): ZoneInfo[] {
  return mission.zones.map((z) => ({
    ...z,
    polygon: [],
    contributions: {
      damage: 0,
      populationExposure: 0,
      peopleDetected: 0,
      criticalFacilityProximity: 0,
      accessDifficulty: 0,
    },
    evidenceIds: [],
    source: 'COMPUTED',
  }));
}

/**
 * Executes an allow-listed server tool strictly validated by Zod against mission data.
 */
export function executeAllowListedTool(
  toolName: string,
  rawArgs: unknown,
  mission: MissionSnapshot,
): { ok: true; result: unknown; summary: string } | { ok: false; error: string } {
  const argsObj = typeof rawArgs === 'object' && rawArgs !== null ? rawArgs : {};

  switch (toolName) {
    case 'getDetections': {
      const parsed = GetDetectionsArgs.safeParse(argsObj);
      if (!parsed.success) return { ok: false, error: 'Invalid arguments for getDetections.' };
      const filter = parsed.data.className?.toLowerCase();
      const dets = filter
        ? mission.detections.filter((d) => d.className.toLowerCase().includes(filter))
        : mission.detections;
      const dmg = filter
        ? mission.damageItems.filter((d) => d.className.toLowerCase().includes(filter))
        : mission.damageItems;
      return {
        ok: true,
        result: { detections: dets.slice(0, 30), damageItems: dmg.slice(0, 30) },
        summary: `Returned ${dets.length} detections and ${dmg.length} damage records`,
      };
    }

    case 'findNearbyFacilities': {
      const parsed = FindNearbyArgs.safeParse(argsObj);
      if (!parsed.success)
        return { ok: false, error: 'Invalid arguments for findNearbyFacilities.' };
      const maxKm = parsed.data.maxDistanceKm ?? 50;
      const nearby = mission.facilities
        .map((f) => ({
          ...f,
          distanceKm: Number(
            (haversineDistanceM(parsed.data.lat, parsed.data.lon, f.lat, f.lng) / 1000).toFixed(2),
          ),
        }))
        .filter((f) => f.distanceKm <= maxKm)
        .sort((a, b) => a.distanceKm - b.distanceKm);
      return {
        ok: true,
        result: { facilities: nearby },
        summary: `Found ${nearby.length} facilities within ${maxKm} km`,
      };
    }

    case 'computeRoute': {
      const parsed = ComputeRouteArgs.safeParse(argsObj);
      if (!parsed.success) return { ok: false, error: 'Invalid arguments for computeRoute.' };
      const res = computeShortestRoute(
        mission.nodes,
        mission.edges,
        parsed.data.startNodeId,
        parsed.data.endNodeId,
        {
          allowFlooded: parsed.data.allowFlooded,
          speedKmh: parsed.data.speedKmh ?? (parsed.data.allowFlooded ? 18 : 38),
        },
      );
      return {
        ok: true,
        result: res,
        summary: res.reachable
          ? `Route ${res.routeNodes.join('->')} (${res.distanceKm} km, ${res.etaMinutes} min)`
          : res.reason,
      };
    }

    case 'scoreZones': {
      const parsed = ScoreZonesArgs.safeParse(argsObj);
      if (!parsed.success) return { ok: false, error: 'Invalid arguments for scoreZones.' };
      const scored = scoreZones(snapshotZonesToFull(mission));
      const sliced = parsed.data.topN ? scored.slice(0, parsed.data.topN) : scored;
      return {
        ok: true,
        result: sliced.map((z) => ({
          id: z.id,
          name: z.name,
          priorityScore: z.priorityScore,
          contributions: z.contributions,
          floodedAccessOnly: z.floodedAccessOnly,
          population: z.population,
          peopleDetectedCount: z.peopleDetectedCount,
        })),
        summary: `Scored ${scored.length} zones; top=${sliced[0]?.id ?? 'none'} (${sliced[0]?.priorityScore ?? 0})`,
      };
    }

    case 'allocateResources': {
      const parsed = AllocateArgs.safeParse(argsObj);
      if (!parsed.success) return { ok: false, error: 'Invalid arguments for allocateResources.' };
      const scored = scoreZones(snapshotZonesToFull(mission));
      const plan = allocateResources(scored, mission.resources, mission.nodes, mission.edges);
      return {
        ok: true,
        result: {
          recommendations: plan.recommendations.map((r) => ({
            id: r.id,
            resourceName: r.resourceName,
            unitsAssigned: r.unitsAssigned,
            zoneId: r.zoneId,
            distanceKm: r.distanceKm,
            etaMinutes: r.etaMinutes,
            routeNodes: r.routeNodes,
          })),
          unmetNeeds: parsed.data.includeUnmetNeeds === false ? [] : plan.unmetNeeds,
        },
        summary: `Allocated ${plan.recommendations.length} dispatches (${plan.unmetNeeds.length} unmet)`,
      };
    }

    default:
      return { ok: false, error: `Tool '${toolName}' is not on the server allowlist.` };
  }
}
