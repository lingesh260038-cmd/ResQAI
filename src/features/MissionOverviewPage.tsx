import {Bot, Compass, Play, Sparkles} from 'lucide-react';
import {RescueTimeline} from '../components/RescueTimeline.tsx';
import {
  DamageSeverityIndicator,
  RoadStatusIndicator,
  SourceTag,
} from '../components/SeverityLabel.tsx';
import {SurveyMapFrame} from '../components/SurveyMapFrame.tsx';
import {useMission} from '../context/MissionContext.tsx';

export default function MissionOverviewPage() {
  const {
    scenarioLoaded,
    missionName,
    zones,
    facilities,
    nodes,
    edges,
    detections,
    damageItems,
    changeRegions,
    resources,
    recommendations,
    agentTrace,
    analysisRunning,
    loadDemoScenario,
    runFullAnalysis,
    startGuidedDemo,
    setActivePage,
    runtimeConfig,
  } = useMission();

  const totalAffectedPop = zones.reduce((acc, z) => acc + z.population, 0);
  const topZone = zones[0] ?? null;
  const severeCount = damageItems.filter(
    (d) => d.damageLevel === 'destroyed' || d.damageLevel === 'major',
  ).length;
  const totalResources = resources.reduce((acc, r) => acc + r.totalAvailable, 0);
  const completedAgents = agentTrace.length;

  return (
    <div className="space-y-5">
      {/* Atlas Header */}
      <section className="atlas-panel overflow-hidden">
        <div className="atlas-header-contours px-5 py-4 border-b border-[var(--atlas-rule)] flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--atlas-muted)]">
              <span>SECTOR BRIEFING</span>
              <span aria-hidden="true">·</span>
              <span className="text-[var(--atlas-ink)] font-semibold">{missionName}</span>
              <span aria-hidden="true">·</span>
              <SourceTag source={scenarioLoaded ? 'SIMULATED SAMPLE' : 'COMPUTED'} />
            </div>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
              Mission Overview
            </h1>
            <p className="text-sm text-[var(--atlas-muted)] max-w-3xl">
              Multimodal disaster intelligence combining satellite change detection, browser-edge UAV
              object detection, ENU georeferencing, 6-agent reasoning, and deterministic emergency routing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="atlas-btn-secondary inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold min-h-[40px]"
            >
              <Compass className="h-4 w-4 text-[var(--atlas-teal)] shrink-0" aria-hidden="true" />
              <span>Load Demo Flood Scenario</span>
            </button>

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
              className="inline-flex items-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-[3px] border border-[var(--atlas-teal)] text-[var(--atlas-teal)] hover:bg-[var(--atlas-teal-wash)] transition-colors min-h-[40px]"
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>2-Min Guided Demo</span>
            </button>
          </div>
        </div>

        {/* Thin Status Ledger (replaces generic stat cards) */}
        <div
          role="region"
          aria-label="Mission status ledger"
          className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[var(--atlas-rule)] bg-[var(--atlas-surface)] text-xs"
        >
          <div className="px-4 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Impacts &amp; Objects
            </p>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-sm text-[var(--atlas-critical)]">
              {scenarioLoaded ? `${severeCount} Severe` : '—'}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)]">
              {damageItems.length} damage · {detections.length} UAV
            </p>
          </div>

          <div className="px-4 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Exposed Population
            </p>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-sm text-[var(--atlas-ink)]">
              {scenarioLoaded ? totalAffectedPop.toLocaleString() : '—'}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)]">
              {zones.length} mapped zone(s)
            </p>
          </div>

          <div className="px-4 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Top Priority Zone
            </p>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-sm text-[var(--atlas-high)] truncate">
              {topZone ? `${topZone.id} (${topZone.priorityScore.toFixed(1)})` : '—'}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)] truncate">
              {topZone ? topZone.name : 'Unscored'}
            </p>
          </div>

          <div className="px-4 py-2.5">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Staged Dispatch &amp; Stock
            </p>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-sm text-[var(--atlas-teal)]">
              {scenarioLoaded ? `${recommendations.length} Routes` : '—'}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)]">
              {totalResources} stock units · {runtimeConfig?.geminiConfigured ? 'Gemini Ready' : 'Rule Mode'}
            </p>
          </div>

          <div className="px-4 py-2.5 col-span-2 sm:col-span-1">
            <p className="font-mono text-[10px] uppercase tracking-wider text-[var(--atlas-muted)]">
              Pipeline Verification
            </p>
            <p className="mt-0.5 font-mono font-semibold tabular-nums text-sm text-[var(--atlas-safe)]">
              {completedAgents > 0
                ? `${completedAgents}/6 Agents`
                : scenarioLoaded
                  ? 'Ready to Run'
                  : 'Standby'}
            </p>
            <p className="text-[11px] text-[var(--atlas-muted)]">
              {scenarioLoaded ? 'Data staged for audit' : 'Load scenario or intake'}
            </p>
          </div>
        </div>
      </section>

      {/* Map-First Workspace: Large Field Map + Ranked Rescue Queue */}
      {!scenarioLoaded && zones.length === 0 ? (
        <section className="atlas-panel p-8 text-center space-y-3">
          <h2 className="text-lg font-bold text-[var(--atlas-ink)]">
            No Active Disaster Survey Loaded
          </h2>
          <p className="text-sm text-[var(--atlas-muted)] max-w-xl mx-auto">
            Load the fictional simulated flood scenario in one click to populate the tactical survey map,
            UAV detections, zones, road network, and rescue queue—or upload your own files in 01 Intake.
          </p>
          <div className="pt-2 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="atlas-btn-primary px-4 py-2 text-xs font-semibold min-h-[40px]"
            >
              Load Demo Flood Scenario
            </button>
            <button
              type="button"
              onClick={() => setActivePage('intake')}
              className="atlas-btn-secondary px-4 py-2 text-xs font-semibold min-h-[40px]"
            >
              Open 01 Intake
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Primary Survey Field Map */}
          <section
            aria-label="Field atlas tactical map"
            className="lg:col-span-8 atlas-panel overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--atlas-rule)] flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--atlas-ink)]">
                  Field Survey Sector Map
                </h2>
                <p className="text-xs text-[var(--atlas-muted)]">
                  Zones, road conditions, staged dispatch corridors, facilities, and ENU detections.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('map')}
                className="font-mono text-xs font-semibold text-[var(--atlas-teal)] hover:underline min-h-[32px] px-1"
              >
                Open 05 Map &amp; Bhuvan WMS →
              </button>
            </div>

            <div className="p-3 bg-[var(--atlas-bg)]">
              <SurveyMapFrame
                zones={zones}
                edges={edges}
                nodes={nodes}
                facilities={facilities}
                detections={detections}
                damageItems={damageItems}
                changeRegions={changeRegions}
                recommendations={recommendations}
                onSelectZone={() => setActivePage('priorities')}
                heightClass="h-[360px] sm:h-[430px] lg:h-[470px]"
              />
            </div>
          </section>

          {/* Ranked Rescue Queue Beside Map */}
          <section
            aria-label="Ranked Rescue Queue"
            className="lg:col-span-4 atlas-panel overflow-hidden"
          >
            <div className="px-4 py-3 border-b border-[var(--atlas-rule)] flex items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-bold text-[var(--atlas-ink)]">
                  Rescue Queue
                </h2>
                <p className="text-xs text-[var(--atlas-muted)]">
                  Ranked by weighted score <SourceTag source="COMPUTED" />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('priorities')}
                className="font-mono text-xs font-semibold text-[var(--atlas-teal)] hover:underline min-h-[32px] px-1"
              >
                07 Respond →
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
                  <li key={z.id}>
                    <button
                      type="button"
                      onClick={() => setActivePage('priorities')}
                      className="w-full text-left px-4 py-3 hover:bg-[var(--atlas-surface-alt)] transition-colors space-y-1.5"
                    >
                      <div className="flex items-baseline justify-between gap-2">
                        <div className="flex items-baseline gap-2 min-w-0">
                          <span className="font-mono text-xs font-semibold text-[var(--atlas-muted)]">
                            {String(idx + 1).padStart(2, '0')}
                          </span>
                          <span className="text-sm font-bold text-[var(--atlas-ink)] truncate">
                            {z.name}
                          </span>
                        </div>
                        <span className={`font-mono text-sm font-bold tabular-nums shrink-0 ${scoreColor}`}>
                          {z.priorityScore.toFixed(1)}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--atlas-muted)]">
                        <span>
                          {z.id} · Pop {z.population.toLocaleString()} · {z.peopleDetectedCount} seen
                        </span>
                        <span className={z.floodedAccessOnly ? 'text-[var(--atlas-teal)] font-semibold' : 'text-[var(--atlas-safe)] font-semibold'}>
                          {z.floodedAccessOnly ? 'Boat / NDRF' : 'Road Passable'}
                        </span>
                      </div>
                    </button>
                  </li>
                );
              })}
            </ol>

            <div className="px-4 py-3 border-t border-[var(--atlas-rule)] bg-[var(--atlas-surface-alt)] flex items-center justify-between text-xs">
              <span className="text-[var(--atlas-muted)]">
                {recommendations.filter((r) => r.decisionStatus === 'approved').length}/{recommendations.length} dispatches approved
              </span>
              <button
                type="button"
                onClick={() => setActivePage('agents')}
                className="inline-flex items-center gap-1 font-semibold text-[var(--atlas-teal)] hover:underline"
              >
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                <span>06 Agents</span>
              </button>
            </div>
          </section>
        </div>
      )}

      {/* Signature Feature: Rescue Timeline Replay */}
      <RescueTimeline />

      {/* Field Corridor & Damage Ledger */}
      {scenarioLoaded && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <section className="atlas-panel overflow-hidden">
            <div className="px-4 py-3 border-b border-[var(--atlas-rule)] flex items-center justify-between">
              <h2 className="text-sm font-bold text-[var(--atlas-ink)]">
                Corridor Access Ledger
              </h2>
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
      )}
    </div>
  );
}
