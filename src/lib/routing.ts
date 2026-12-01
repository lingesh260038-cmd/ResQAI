import type {RoadEdge, RoadNode} from '../../shared/types.ts';

export interface RouteOptions {
  allowFlooded: boolean;
  speedKmh: number;
}

export interface RouteResult {
  reachable: boolean;
  routeNodes: string[];
  routeCoords: Array<{lat: number; lng: number}>;
  distanceKm: number | null;
  etaMinutes: number | null;
  speedAssumptionKmh: number;
  usedFloodedEdge: boolean;
  reason: string;
}

/**
 * Computes the shortest route between two road graph nodes using Dijkstra's algorithm.
 * Always excludes `blocked` edges. Excludes `flooded` edges unless `allowFlooded` is true.
 */
export function computeShortestRoute(
  nodes: RoadNode[],
  edges: RoadEdge[],
  startNodeId: string,
  endNodeId: string,
  options: RouteOptions,
): RouteResult {
  const nodeMap = new Map<string, RoadNode>();
  for (const n of nodes) {
    nodeMap.set(n.id, n);
  }

  const startNode = nodeMap.get(startNodeId);
  const endNode = nodeMap.get(endNodeId);

  if (!startNode || !endNode) {
    return {
      reachable: false,
      routeNodes: [],
      routeCoords: [],
      distanceKm: null,
      etaMinutes: null,
      speedAssumptionKmh: options.speedKmh,
      usedFloodedEdge: false,
      reason: 'Start or destination node does not exist in road network.',
    };
  }

  if (startNodeId === endNodeId) {
    return {
      reachable: true,
      routeNodes: [startNodeId],
      routeCoords: [{lat: startNode.lat, lng: startNode.lng}],
      distanceKm: 0,
      etaMinutes: 0,
      speedAssumptionKmh: options.speedKmh,
      usedFloodedEdge: false,
      reason: 'Origin and destination are at the same staging node.',
    };
  }

  const adj = new Map<string, Array<{to: string; weight: number; edge: RoadEdge}>>();
  for (const n of nodes) {
    adj.set(n.id, []);
  }

  for (const edge of edges) {
    if (edge.status === 'blocked') continue;
    if (edge.status === 'flooded' && !options.allowFlooded) continue;
    // Slightly penalize flooded edges for watercraft/boats vs dry roads so dry paths are preferred when equal
    const effectiveWeight = edge.status === 'flooded' ? edge.distanceKm * 1.15 : edge.distanceKm;
    adj.get(edge.from)?.push({to: edge.to, weight: effectiveWeight, edge});
    adj.get(edge.to)?.push({to: edge.from, weight: effectiveWeight, edge});
  }

  const dist = new Map<string, number>();
  const actualDist = new Map<string, number>();
  const prev = new Map<string, {nodeId: string; edge: RoadEdge} | null>();
  const visited = new Set<string>();

  for (const n of nodes) {
    dist.set(n.id, Number.POSITIVE_INFINITY);
    actualDist.set(n.id, Number.POSITIVE_INFINITY);
    prev.set(n.id, null);
  }

  dist.set(startNodeId, 0);
  actualDist.set(startNodeId, 0);

  while (visited.size < nodes.length) {
    let currentId: string | null = null;
    let bestDist = Number.POSITIVE_INFINITY;

    for (const [nodeId, d] of dist.entries()) {
      if (!visited.has(nodeId) && d < bestDist) {
        bestDist = d;
        currentId = nodeId;
      }
    }

    if (currentId === null || bestDist === Number.POSITIVE_INFINITY) {
      break;
    }

    if (currentId === endNodeId) {
      break;
    }

    visited.add(currentId);

    const neighbors = adj.get(currentId) ?? [];
    for (const neighbor of neighbors) {
      if (visited.has(neighbor.to)) continue;
      const alt = bestDist + neighbor.weight;
      if (alt < (dist.get(neighbor.to) ?? Number.POSITIVE_INFINITY)) {
        dist.set(neighbor.to, alt);
        actualDist.set(
          neighbor.to,
          (actualDist.get(currentId) ?? 0) + neighbor.edge.distanceKm,
        );
        prev.set(neighbor.to, {nodeId: currentId, edge: neighbor.edge});
      }
    }
  }

  const totalDistanceKm = actualDist.get(endNodeId) ?? Number.POSITIVE_INFINITY;
  if (!Number.isFinite(totalDistanceKm)) {
    return {
      reachable: false,
      routeNodes: [],
      routeCoords: [],
      distanceKm: null,
      etaMinutes: null,
      speedAssumptionKmh: options.speedKmh,
      usedFloodedEdge: false,
      reason: options.allowFlooded
        ? 'No route exists: all connecting roads are blocked.'
        : 'No passable dry road route exists (connecting roads are flooded or blocked).',
    };
  }

  const routeNodes: string[] = [];
  let usedFloodedEdge = false;
  let curr: string | null = endNodeId;
  while (curr !== null) {
    routeNodes.unshift(curr);
    const prevEntry: {nodeId: string; edge: RoadEdge} | null = prev.get(curr) ?? null;
    if (prevEntry?.edge.status === 'flooded') {
      usedFloodedEdge = true;
    }
    curr = prevEntry ? prevEntry.nodeId : null;
  }

  const routeCoords = routeNodes
    .map((id) => nodeMap.get(id))
    .filter((n): n is RoadNode => n !== undefined)
    .map((n) => ({lat: n.lat, lng: n.lng}));

  const safeSpeed = options.speedKmh > 0 ? options.speedKmh : 20;
  const effectiveSpeed = usedFloodedEdge ? safeSpeed * 0.75 : safeSpeed;
  const etaMinutes = Number(((totalDistanceKm / effectiveSpeed) * 60).toFixed(1));

  return {
    reachable: true,
    routeNodes,
    routeCoords,
    distanceKm: Number(totalDistanceKm.toFixed(2)),
    etaMinutes,
    speedAssumptionKmh: Number(effectiveSpeed.toFixed(1)),
    usedFloodedEdge,
    reason: usedFloodedEdge
      ? `Flood-capable route via ${routeNodes.join(' -> ')} (${totalDistanceKm.toFixed(2)} km at ${effectiveSpeed.toFixed(1)} km/h)`
      : `Passable road route via ${routeNodes.join(' -> ')} (${totalDistanceKm.toFixed(2)} km at ${effectiveSpeed.toFixed(1)} km/h)`,
  };
}
