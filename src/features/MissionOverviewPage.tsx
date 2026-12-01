import {useCallback, useMemo, useState} from 'react';
import {
  AlertTriangle,
  ChevronRight,
  Layers,
  ListOrdered,
  Play,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import {motion} from 'motion/react';
import {OpeningFloodHero} from '../components/OpeningFloodHero.tsx';
import {RescueTimeline} from '../components/RescueTimeline.tsx';
import {
  DamageSeverityIndicator,
  RoadStatusIndicator,
  SourceTag,
} from '../components/SeverityLabel.tsx';
import {SurveyMapFrame, type SurveyMapLayers} from '../components/SurveyMapFrame.tsx';
import {ZoneFieldDossier} from '../components/ZoneFieldDossier.tsx';
import {useMission} from '../context/MissionContext.tsx';
import type {RoadStatus, ZoneInfo} from '../../shared/types.ts';

const NEXT_ROAD_STATUS: Record<RoadStatus, RoadStatus> = {
  open: 'flooded',
  flooded: 'blocked',
  blocked: 'open',
};

export default function MissionOverviewPage() {
  const {
    scenarioLoaded,
    isSimulatedDemo,
    missionName,
    zones,
    facilities,
    nodes,
    edges,
    baselineEdges,
    baselineRecommendations,
    resetRoadWhatIf,
    updateEdgeStatus,
    detections,
    damageItems,
    changeRegions,
    resources,
    recommendations,
    decideRecommendation,
    jumpToVideoTimestamp,
    agentTrace,
    analysisRunning,
    animationsPaused,
    toggleAnimationsPaused,
    tabHidden,
    loadDemoScenario,
    runFullAnalysis,
    startGuidedDemo,
    setActivePage,
    runtimeConfig,
  } = useMission();

  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [queueOpen, setQueueOpen] = useState(true);
  const [layersDrawerOpen, setLayersDrawerOpen] = useState(false);
  const [whatIfMode, setWhatIfMode] = useState(false);
  const [timelineHighlight, setTimelineHighlight] = useState<
    Partial<Record<keyof SurveyMapLayers, boolean>> | null
  >(null);

  const [layers, setLayers] = useState<SurveyMapLayers>({
    detections: true,
    damage: true,
    changes: true,
    zones: true,
    facilities: true,
    population: true,
    roads: true,
    routes: true,
    uncertainty: true,
  });

  const handleToggleLayer = (key: keyof SurveyMapLayers) => {
    setLayers((prev) => ({...prev, [key]: !prev[key]}));
  };

  const handleSelectZone = useCallback((zone: ZoneInfo) => {
    setSelectedZoneId((prev) => (prev === zone.id ? null : zone.id));
  }, []);

  const handleCycleRoadStatus = useCallback(
    (edgeId: string) => {
      const edge = edges.find((e) => e.id === edgeId);
      if (!edge) return;
      updateEdgeStatus(edgeId, NEXT_ROAD_STATUS[edge.status]);
    },
    [edges, updateEdgeStatus],
  );

  const selectedZone = useMemo(
    () => zones.find((z) => z.id === selectedZoneId) ?? null,
    [zones, selectedZoneId],
  );
  const selectedZoneRank = selectedZone
    ? zones.findIndex((z) => z.id === selectedZone.id) + 1
    : 0;

  const modifiedEdges = useMemo(() => {
    if (baselineEdges.length === 0) return [];
    const baseMap = new Map(baselineEdges.map((e) => [e.id, e.status]));
    return edges.filter((e) => baseMap.get(e.id) && baseMap.get(e.id) !== e.status);
  }, [edges, baselineEdges]);

  const routeDeltas = useMemo(() => {
    if (modifiedEdges.length === 0 || baselineRecommendations.length === 0) return [];
    const baseByZone = new Map(baselineRecommendations.map((r) => [r.zoneId, r]));
    return recommendations
      .map((curr) => {
        const prev = baseByZone.get(curr.zoneId);
        if (!prev) return null;
        const pathChanged = prev.routeNodes.join('->') !== curr.routeNodes.join('->');
        const reachChanged = prev.reachable !== curr.reachable;
        if (!pathChanged && !reachChanged) return null;
        return {
          zoneName: curr.zoneName,
          prevEta: prev.etaMinutes,
          currEta: curr.etaMinutes,
          prevReachable: prev.reachable,
          currReachable: curr.reachable,
          prevPath: prev.routeNodes.join(' → '),
          currPath: curr.routeNodes.join(' → '),
        };
      })
      .filter((d): d is NonNullable<typeof d> => d !== null);
  }, [modifiedEdges.length, baselineRecommendations, recommendations]);

  const totalAffectedPop = zones.reduce((acc, z) => acc + z.population, 0);
  const topZone = zones[0] ?? null;
  const severeCount = damageItems.filter(
    (d) => d.damageLevel === 'destroyed' || d.damageLevel === 'major',
  ).length;
  const totalResources = resources.reduce((acc, r) => acc + r.totalAvailable, 0);
  const completedAgents = agentTrace.length;

  // Empty state: striking split hero
  if (!scenarioLoaded && zones.length === 0) {
    return (
      <div className="space-y-6">
        <OpeningFloodHero
          onStartFloodMission={() => void loadDemoScenario()}
          onUseOwnData={() => setActivePage('intake')}
          onStartGuidedDemo={startGuidedDemo}
        />
        <RescueTimeline compact onHighlightLayersChange={setTimelineHighlight} />
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Compact Editorial Briefing Bar */}
      <section className="atlas-panel-elevated overflow-hidden">
        <div className="atlas-header-contours px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--atlas-muted)]">
              <span>SECTOR BRIEFING</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--atlas-ink)] font-semibold">{missionName}</span>
              <span aria-hidden="true">·</span>
              <SourceTag source={isSimulatedDemo ? 'SIMULATED SAMPLE' : 'COMPUTED'} />
            </div>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
              Flood Mission Overview
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void runFullAnalysis()}
              disabled={analysisRunning || !scenarioLoaded}
              className="atlas-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-50 min-h-[40px]"
            >
              <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{analysisRunning ? 'Running 6 Agents...' : 'Run Analysis'}</span>
            </button>

            <button
              type="button"
              onClick={startGuidedDemo}
              className="atlas-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold min-h-[40px]"
            >
              <Sparkles className="h-4 w-4 text-[var(--atlas-teal)] shrink-0" aria-hidden="true" />
              <span>Guided Tour</span>
            </button>
          </div>
        </div>

        {/* High-Signal Key Metrics Ribbon */}
        <div
          role="region"
          aria-label="Mission status ledger"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--atlas-rule)] border-t border-[var(--atlas-rule)] bg-[var(--atlas-surface)] text-xs"
        >
          <div className="px-4 py-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Severe Impacts
            </p>
            <p className="mt-0.5 font-mono font-bold tabular-nums text-xl text-[var(--atlas-critical)]">
              {severeCount}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)]">
              {damageItems.length} damage · {detections.length} UAV spotted
            </p>
          </div>

          <div className="px-4 py-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Residents Exposed
            </p>
            <p className="mt-0.5 font-mono font-bold tabular-nums text-xl text-[var(--atlas-ink)]">
              {totalAffectedPop.toLocaleString()}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)]">
              Across {zones.length} mapped zone(s)
            </p>
          </div>

          <div className="px-4 py-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Top Priority Zone
            </p>
            <p className="mt-0.5 font-mono font-bold tabular-nums text-xl text-[var(--atlas-high)] truncate">
              {topZone ? topZone.priorityScore.toFixed(1) : '—'}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)] truncate">
              {topZone ? topZone.name : 'Unscored'}
            </p>
          </div>

          <div className="px-4 py-3">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Staged Routes
            </p>
            <p className="mt-0.5 font-mono font-bold tabular-nums text-xl text-[var(--atlas-teal)]">
              {recommendations.filter((r) => r.reachable).length}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)]">
              {totalResources} relief units · {runtimeConfig?.geminiConfigured ? 'Gemini Ready' : 'Rule Mode'}
            </p>
          </div>

          <div className="px-4 py-3 col-span-2 sm:col-span-1">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Agent Verification
            </p>
            <p className="mt-0.5 font-mono font-bold tabular-nums text-xl text-[var(--atlas-safe)]">
              {completedAgents}/6
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)]">
              {completedAgents > 0 ? 'Trace verified' : 'Click Run Analysis'}
            </p>
          </div>
        </div>
      </section>

      {/* Hero Map-First Viewport with Floating Controls, Collapsible Queue & Slide-In Field Dossier */}
      <section aria-label="Field atlas tactical map" className="relative">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
          {/* Primary Hero Living Map */}
          <div
            className={`relative ${
              selectedZone
                ? 'lg:col-span-7'
                : queueOpen
                  ? 'lg:col-span-8'
                  : 'lg:col-span-12'
            }`}
          >
            {/* Floating Map Layer & What-If Controls */}
            <div className="absolute top-3 left-3 z-20 flex flex-wrap items-center gap-2 max-w-[calc(100%-175px)]">
              <button
                type="button"
                onClick={() => setLayersDrawerOpen((v) => !v)}
                aria-expanded={layersDrawerOpen}
                className="atlas-floating inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)] min-h-[34px]"
              >
                <Layers className="h-3.5 w-3.5 text-[var(--atlas-teal)]" aria-hidden="true" />
                <span>Layers</span>
              </button>

              <button
                type="button"
                onClick={() => setWhatIfMode((v) => !v)}
                aria-pressed={whatIfMode}
                className={`atlas-floating inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold min-h-[34px] transition-colors ${
                  whatIfMode
                    ? 'bg-[var(--atlas-critical)] text-[var(--atlas-on-accent)] border-[var(--atlas-critical)]'
                    : 'text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)]'
                }`}
              >
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>What if this road floods?</span>
              </button>

              {!queueOpen && !selectedZone && (
                <button
                  type="button"
                  onClick={() => setQueueOpen(true)}
                  className="atlas-floating inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--atlas-teal)] hover:bg-[var(--atlas-surface-alt)] min-h-[34px]"
                >
                  <ListOrdered className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Rescue Queue ({zones.length})</span>
                </button>
              )}

              {modifiedEdges.length > 0 && (
                <button
                  type="button"
                  onClick={resetRoadWhatIf}
                  className="atlas-floating inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[var(--atlas-high)] hover:bg-[var(--atlas-surface-alt)] min-h-[34px]"
                >
                  <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Reset roads ({modifiedEdges.length})</span>
                </button>
              )}
            </div>

            {/* Floating Layer Toggle Popover */}
            {layersDrawerOpen && (
              <div
                role="region"
                aria-label="Floating map layer controls"
                className="absolute top-13 left-3 z-30 atlas-floating p-3 w-60 space-y-2 text-xs"
              >
                <div className="flex items-center justify-between border-b border-[var(--atlas-rule)] pb-1.5">
                  <span className="font-mono font-semibold uppercase text-[11px] text-[var(--atlas-muted)]">
                    Map Layers
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePage('map')}
                    className="font-mono text-[11px] text-[var(--atlas-teal)] hover:underline"
                  >
                    05 Full Map →
                  </button>
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  {(
                    [
                      ['zones', 'Zones'],
                      ['roads', 'Roads'],
                      ['routes', 'Routes'],
                      ['facilities', 'Facilities'],
                      ['detections', 'UAV Spots'],
                      ['damage', 'Damage'],
                      ['population', 'Population'],
                      ['uncertainty', 'Uncertainty'],
                    ] as Array<[keyof SurveyMapLayers, string]>
                  ).map(([key, label]) => (
                    <label key={key} className="flex items-center gap-1.5 cursor-pointer py-0.5">
                      <input
                        type="checkbox"
                        checked={layers[key]}
                        onChange={() => handleToggleLayer(key)}
                        className="h-3.5 w-3.5"
                      />
                      <span className="text-[var(--atlas-ink)]">{label}</span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <SurveyMapFrame
              zones={zones}
              edges={edges}
              nodes={nodes}
              facilities={facilities}
              detections={detections}
              damageItems={damageItems}
              changeRegions={changeRegions}
              recommendations={recommendations}
              baselineRecommendations={baselineRecommendations}
              isSimulatedDemo={isSimulatedDemo}
              layers={layers}
              highlightLayers={timelineHighlight ?? undefined}
              selectedZoneId={selectedZoneId}
              focusZoneId={selectedZoneId}
              whatIfMode={whatIfMode}
              motionPaused={animationsPaused || tabHidden}
              onToggleMotionPaused={toggleAnimationsPaused}
              onToggleRoadStatus={handleCycleRoadStatus}
              onSelectZone={handleSelectZone}
              heightClass="h-[460px] sm:h-[520px] lg:h-[580px]"
            />

            {/* What-If Route Comparison Banner when roads are toggled */}
            {(whatIfMode || routeDeltas.length > 0) && (
              <div className="mt-3 atlas-panel p-3.5 space-y-2 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold text-[var(--atlas-ink)]">
                    {whatIfMode
                      ? 'Interactive Road Flood Test: Click any road segment on the map (or press its ID button) to cycle Open → Flooded → Blocked.'
                      : 'Road condition comparison active'}
                  </span>
                  {modifiedEdges.length > 0 && (
                    <button
                      type="button"
                      onClick={resetRoadWhatIf}
                      className="font-mono text-xs font-semibold text-[var(--atlas-teal)] hover:underline"
                    >
                      Restore original roads
                    </button>
                  )}
                </div>

                {routeDeltas.length > 0 && (
                  <ul className="space-y-1.5 pt-1 border-t border-[var(--atlas-rule)]">
                    {routeDeltas.map((d) => (
                      <li
                        key={d.zoneName}
                        className="flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]"
                      >
                        <span className="font-sans font-semibold text-[var(--atlas-ink)]">
                          {d.zoneName}:
                        </span>
                        <span className="text-[var(--atlas-high)]">
                          Old ({d.prevReachable ? `${d.prevEta}m` : 'blocked'}) → New (
                          {d.currReachable ? `${d.currEta}m` : 'UNREACHABLE'})
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}
          </div>

          {/* Right Panel: Slide-In Zone Field Dossier OR Collapsible Rescue Queue */}
          {selectedZone ? (
            <div className="lg:col-span-5">
              <ZoneFieldDossier
                zone={selectedZone}
                rank={selectedZoneRank}
                detections={detections}
                damageItems={damageItems}
                facilities={facilities}
                recommendations={recommendations}
                onClose={() => setSelectedZoneId(null)}
                onJumpToVideo={jumpToVideoTimestamp}
                onDecideRecommendation={decideRecommendation}
              />
            </div>
          ) : (
            queueOpen && (
              <section
                aria-label="Ranked Rescue Queue"
                className="lg:col-span-4 atlas-panel-elevated overflow-hidden"
              >
                <div className="px-4 py-3 border-b border-[var(--atlas-rule)] flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base font-bold text-[var(--atlas-ink)]">Rescue Queue</h2>
                    <p className="text-xs text-[var(--atlas-muted)]">
                      Click a zone to zoom &amp; open its dossier
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setQueueOpen(false)}
                    aria-label="Collapse Rescue Queue"
                    className="atlas-btn-secondary px-2.5 py-1 text-xs font-medium min-h-[32px]"
                  >
                    Collapse
                  </button>
                </div>

                <ol className="divide-y divide-[var(--atlas-rule)]">
                  {zones.map((z, idx) => {
                    const isCritical = z.priorityScore >= 70;
                    const isHigh = z.priorityScore >= 50 && z.priorityScore < 70;
                    const scoreColor = isCritical
                      ? 'text-[var(--atlas-critical)]'
                      : isHigh
                        ? 'text-[var(--atlas-high)]'
                        : 'text-[var(--atlas-teal)]';

                    return (
                      <motion.li key={z.id} layout transition={{duration: 0.2}}>
                        <button
                          type="button"
                          onClick={() => handleSelectZone(z)}
                          className="w-full text-left px-4 py-3.5 hover:bg-[var(--atlas-surface-alt)] transition-colors space-y-1.5 group"
                        >
                          <div className="flex items-baseline justify-between gap-2">
                            <div className="flex items-baseline gap-2.5 min-w-0">
                              <span className="font-mono text-xs font-bold text-[var(--atlas-muted)]">
                                {String(idx + 1).padStart(2, '0')}
                              </span>
                              <span className="text-sm font-bold text-[var(--atlas-ink)] truncate group-hover:underline">
                                {z.name}
                              </span>
                            </div>
                            <span
                              className={`font-mono text-base font-bold tabular-nums shrink-0 ${scoreColor}`}
                            >
                              {z.priorityScore.toFixed(1)}
                            </span>
                          </div>

                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--atlas-muted)]">
                            <span>
                              Pop {z.population.toLocaleString()} · {z.peopleDetectedCount} seen
                            </span>
                            <span className="inline-flex items-center gap-1 text-[var(--atlas-teal)] font-semibold">
                              <span>{z.floodedAccessOnly ? 'Boat / NDRF' : 'Road Passable'}</span>
                              <ChevronRight className="h-3 w-3" aria-hidden="true" />
                            </span>
                          </div>
                        </button>
                      </motion.li>
                    );
                  })}
                </ol>

                <div className="px-4 py-3 border-t border-[var(--atlas-rule)] bg-[var(--atlas-surface-alt)] flex items-center justify-between text-xs">
                  <span className="text-[var(--atlas-muted)]">
                    {recommendations.filter((r) => r.decisionStatus === 'approved').length}/
                    {recommendations.length} dispatches approved
                  </span>
                  <button
                    type="button"
                    onClick={() => setActivePage('priorities')}
                    className="font-mono text-xs font-semibold text-[var(--atlas-teal)] hover:underline"
                  >
                    07 Full Console →
                  </button>
                </div>
              </section>
            )
          )}
        </div>
      </section>

      {/* Compact Timeline Scrubber Directly Under the Map */}
      <RescueTimeline compact onHighlightLayersChange={setTimelineHighlight} />

      {/* Field Corridor & Damage Summary Ledgers */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <section className="atlas-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--atlas-rule)] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--atlas-ink)]">Corridor Access Ledger</h2>
            <span className="font-mono text-[11px] text-[var(--atlas-muted)]">
              {edges.length} segments
            </span>
          </div>
          <ul className="divide-y divide-[var(--atlas-rule)] text-xs">
            {edges.slice(0, 6).map((edge) => (
              <li key={edge.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                <span className="font-medium text-[var(--atlas-ink)] truncate">
                  <span className="font-mono text-[var(--atlas-muted)] mr-2">{edge.id}</span>
                  {edge.name}
                </span>
                <RoadStatusIndicator status={edge.status} />
              </li>
            ))}
          </ul>
        </section>

        <section className="atlas-panel overflow-hidden">
          <div className="px-4 py-3 border-b border-[var(--atlas-rule)] flex items-center justify-between">
            <h2 className="text-sm font-bold text-[var(--atlas-ink)]">
              Structural &amp; Flood Impact Ledger
            </h2>
            <button
              type="button"
              onClick={() => setActivePage('damage')}
              className="font-mono text-[11px] font-semibold text-[var(--atlas-teal)] hover:underline"
            >
              03 Assess →
            </button>
          </div>
          <ul className="divide-y divide-[var(--atlas-rule)] text-xs">
            {damageItems.length === 0 ? (
              <li className="px-4 py-4 text-[var(--atlas-muted)]">
                No damage detections logged yet.
              </li>
            ) : (
              damageItems.slice(0, 5).map((dmg) => (
                <li key={dmg.id} className="px-4 py-2.5 flex items-center justify-between gap-3">
                  <span className="font-medium text-[var(--atlas-ink)] truncate">
                    <span className="font-mono text-[var(--atlas-muted)] mr-2">{dmg.id}</span>
                    {dmg.className}
                  </span>
                  <DamageSeverityIndicator level={dmg.damageLevel} />
                </li>
              ))
            )}
          </ul>
        </section>
      </div>
    </div>
  );
}
