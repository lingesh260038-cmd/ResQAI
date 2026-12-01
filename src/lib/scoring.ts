import type { PriorityContributions, PriorityWeights, ZoneInfo } from '../../shared/types.ts';

export const DEFAULT_PRIORITY_WEIGHTS: PriorityWeights = {
  damage: 0.3,
  populationExposure: 0.25,
  peopleDetected: 0.2,
  criticalFacilityProximity: 0.15,
  accessDifficulty: 0.1,
};

function clamp01(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(1, value));
}

/**
 * Scores all zones deterministically using:
 * priority = 100 * (0.30*damage + 0.25*populationExposure + 0.20*peopleDetected + 0.15*facilityProximity + 0.10*accessDifficulty)
 * Returns zones sorted from highest to lowest priority score, with exact per-factor contributions.
 */
export function scoreZones(
  zones: ZoneInfo[],
  weights: PriorityWeights = DEFAULT_PRIORITY_WEIGHTS,
): ZoneInfo[] {
  if (zones.length === 0) return [];

  const maxPop = Math.max(1, ...zones.map((z) => z.population));
  const maxPeople = Math.max(1, ...zones.map((z) => z.peopleDetectedCount));

  const weightSum =
    weights.damage +
    weights.populationExposure +
    weights.peopleDetected +
    weights.criticalFacilityProximity +
    weights.accessDifficulty;
  const normFactor = weightSum > 0 ? 1 / weightSum : 1;

  const scored = zones.map((zone) => {
    const damageFactor = clamp01(zone.damageScoreRaw);
    const popFactor = clamp01(zone.population / maxPop);
    const peopleFactor = clamp01(zone.peopleDetectedCount / maxPeople);
    const facilityFactor = clamp01(zone.facilityProximityRaw);
    const accessFactor = clamp01(zone.accessDifficultyRaw);

    const contributions: PriorityContributions = {
      damage: Number((100 * weights.damage * normFactor * damageFactor).toFixed(2)),
      populationExposure: Number(
        (100 * weights.populationExposure * normFactor * popFactor).toFixed(2),
      ),
      peopleDetected: Number((100 * weights.peopleDetected * normFactor * peopleFactor).toFixed(2)),
      criticalFacilityProximity: Number(
        (100 * weights.criticalFacilityProximity * normFactor * facilityFactor).toFixed(2),
      ),
      accessDifficulty: Number(
        (100 * weights.accessDifficulty * normFactor * accessFactor).toFixed(2),
      ),
    };

    const priorityScore = Number(
      (
        contributions.damage +
        contributions.populationExposure +
        contributions.peopleDetected +
        contributions.criticalFacilityProximity +
        contributions.accessDifficulty
      ).toFixed(2),
    );

    return {
      ...zone,
      priorityScore,
      contributions,
    };
  });

  return scored.sort((a, b) => b.priorityScore - a.priorityScore);
}
