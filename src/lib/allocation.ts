import type {
  AllocationRecommendation,
  ResourceStock,
  RoadEdge,
  RoadNode,
  UnmetNeed,
  ZoneInfo,
} from '../../shared/types.ts';
import { computeShortestRoute } from './routing.ts';

export interface AllocationPlanResult {
  recommendations: AllocationRecommendation[];
  unmetNeeds: UnmetNeed[];
  remainingStock: Record<string, number>;
}

/**
 * Allocates emergency resources to prioritized zones deterministically within available stock.
 * - Never exceeds available resource inventory.
 * - Flooded-access-only zones require flood-capable resources (e.g. rescue boats, drones).
 * - Wheeled ambulances are dispatched only when a passable dry road route exists.
 */
export function allocateResources(
  prioritizedZones: ZoneInfo[],
  resources: ResourceStock[],
  nodes: RoadNode[],
  edges: RoadEdge[],
): AllocationPlanResult {
  const remaining = new Map<string, number>();
  for (const res of resources) {
    remaining.set(res.id, Math.max(0, Math.floor(res.totalAvailable)));
  }

  const recommendations: AllocationRecommendation[] = [];
  const unmetNeeds: UnmetNeed[] = [];
  let recCounter = 1;

  const sortedZones = [...prioritizedZones].sort((a, b) => b.priorityScore - a.priorityScore);

  for (const zone of sortedZones) {
    const needSeverity = zone.priorityScore >= 65 ? 2 : 1;
    let zoneServedCount = 0;

    // 1. Primary rescue mobility: boats for flooded zones, NDRF/ambulances for passable roads
    const rescueCandidates = resources.filter((r) => {
      if (zone.floodedAccessOnly) {
        return r.supportsFloodedAccess && (r.type === 'rescue_boat' || r.type === 'ndrf_team');
      }
      return r.type === 'ndrf_team' || r.type === 'ambulance' || r.type === 'rescue_boat';
    });

    for (const res of rescueCandidates) {
      const stock = remaining.get(res.id) ?? 0;
      if (stock <= 0) continue;

      const route = computeShortestRoute(nodes, edges, res.homeNodeId, zone.nearestNodeId, {
        allowFlooded: res.supportsFloodedAccess,
        speedKmh: res.speedKmh,
      });

      if (!route.reachable) {
        continue;
      }

      if (res.requiresPassableRoad && route.usedFloodedEdge) {
        continue;
      }

      const unitsToAssign = Math.min(stock, needSeverity);
      if (unitsToAssign <= 0) continue;

      remaining.set(res.id, stock - unitsToAssign);
      zoneServedCount += 1;

      recommendations.push({
        id: `REC-${String(recCounter++).padStart(3, '0')}`,
        resourceId: res.id,
        resourceName: res.name,
        resourceType: res.type,
        unitsAssigned: unitsToAssign,
        zoneId: zone.id,
        zoneName: zone.name,
        routeNodes: route.routeNodes,
        routeCoords: route.routeCoords,
        distanceKm: route.distanceKm,
        etaMinutes: route.etaMinutes,
        speedAssumptionKmh: route.speedAssumptionKmh,
        reachable: true,
        reason: `${zone.name} priority ${zone.priorityScore.toFixed(1)} (${zone.peopleDetectedCount} people detected, ${zone.population.toLocaleString()} pop). ${route.reason}.`,
        decisionStatus: 'pending',
        source: 'COMPUTED',
      });
    }

    // 2. Relief supplies (food, water, medical kits) if a valid route exists
    const supplyCandidates = resources.filter(
      (r) => r.type === 'medical_kit' || r.type === 'food_pack' || r.type === 'water_unit',
    );
    for (const supply of supplyCandidates) {
      const stock = remaining.get(supply.id) ?? 0;
      if (stock <= 0) continue;

      const route = computeShortestRoute(nodes, edges, supply.homeNodeId, zone.nearestNodeId, {
        allowFlooded: supply.supportsFloodedAccess || zone.floodedAccessOnly,
        speedKmh: supply.speedKmh,
      });

      // Supplies without flood capability can still ride with boats if a flood-capable rescue unit reached the zone
      const canDeliver =
        route.reachable &&
        (!supply.requiresPassableRoad || !route.usedFloodedEdge || zoneServedCount > 0);

      if (!canDeliver) continue;

      const desiredUnits = Math.max(1, Math.min(stock, Math.ceil(zone.population / 500)));
      if (desiredUnits <= 0) continue;

      remaining.set(supply.id, stock - desiredUnits);
      recommendations.push({
        id: `REC-${String(recCounter++).padStart(3, '0')}`,
        resourceId: supply.id,
        resourceName: supply.name,
        resourceType: supply.type,
        unitsAssigned: desiredUnits,
        zoneId: zone.id,
        zoneName: zone.name,
        routeNodes: route.routeNodes,
        routeCoords: route.routeCoords,
        distanceKm: route.distanceKm,
        etaMinutes: route.etaMinutes,
        speedAssumptionKmh: route.speedAssumptionKmh,
        reachable: route.reachable,
        reason: `Relief staging for ${zone.name} (${desiredUnits} ${supply.unitLabel}). ${route.reason}.`,
        decisionStatus: 'pending',
        source: 'COMPUTED',
      });
    }

    if (zoneServedCount === 0) {
      const dryRouteCheck = computeShortestRoute(
        nodes,
        edges,
        resources[0]?.homeNodeId ?? zone.nearestNodeId,
        zone.nearestNodeId,
        { allowFlooded: false, speedKmh: 30 },
      );
      const boatRouteCheck = computeShortestRoute(
        nodes,
        edges,
        resources[0]?.homeNodeId ?? zone.nearestNodeId,
        zone.nearestNodeId,
        { allowFlooded: true, speedKmh: 18 },
      );

      let unmetReason = 'No compatible rescue inventory remaining after higher-priority zones.';
      if (!boatRouteCheck.reachable) {
        unmetReason = 'No route exists: all connecting road corridors are blocked.';
      } else if (zone.floodedAccessOnly && !dryRouteCheck.reachable) {
        unmetReason =
          'Flooded access only and rescue boat inventory is exhausted; ambulances cannot cross flooded roads.';
      }

      unmetNeeds.push({
        zoneId: zone.id,
        zoneName: zone.name,
        reason: unmetReason,
      });
    }
  }

  const remainingStock: Record<string, number> = {};
  for (const [k, v] of remaining.entries()) {
    remainingStock[k] = v;
  }

  return {
    recommendations,
    unmetNeeds,
    remainingStock,
  };
}
