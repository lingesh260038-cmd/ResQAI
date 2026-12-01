import {
  Activity,
  Bot,
  Compass,
  Play,
  ShieldAlert,
  Sparkles,
  Users,
  Waves,
} from 'lucide-react';
import {
  DamageSeverityIndicator,
  RoadStatusIndicator,
  SourceTag,
} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';

export default function MissionOverviewPage() {
  const {
    scenarioLoaded,
    missionName,
    zones,
    damageItems,
    detections,
    edges,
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
    <div className="space-y-6">
      {/* Header Banner */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>Command Centre</span>
              <span aria-hidden="true">·</span>
              <span>{missionName}</span>
              <span aria-hidden="true">·</span>
              <SourceTag source={scenarioLoaded ? 'SIMULATED SAMPLE' : 'COMPUTED'} />
            </div>
            <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
              Mission Overview
            </h1>
            <p className="text-sm text-slate-600 dark:text-slate-400 max-w-2xl">
              Multimodal disaster intelligence combining satellite change detection, browser-edge UAV
              object detection, ENU georeferencing, 6-agent reasoning, and deterministic emergency routing.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-slate-900 dark:text-slate-100 hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors min-h-[42px]"
            >
              <Compass className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>Load Demo Flood Scenario</span>
            </button>

            <button
              type="button"
              onClick={() => void runFullAnalysis()}
              disabled={analysisRunning || !scenarioLoaded}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 transition-colors min-h-[42px]"
            >
              <Play className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{analysisRunning ? 'Running 6 Agents...' : 'Run Analysis'}</span>
            </button>

            <button
              type="button"
              onClick={startGuidedDemo}
              className="inline-flex items-center gap-2 px-4 py-2.5 text-sm font-semibold rounded-lg border border-sky-600 text-sky-700 dark:text-sky-300 hover:bg-sky-50 dark:hover:bg-sky-950/50 transition-colors min-h-[42px]"
            >
              <Sparkles className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>2-Min Guided Demo</span>
            </button>
          </div>
        </div>

        {/* Step Progress Strip */}
        <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
          <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-400 mb-2">
            <span>Pipeline Readiness &amp; Agent Execution Progress</span>
            <span className="font-mono tabular-nums">
              {completedAgents > 0
                ? `${completedAgents}/6 Agents Completed`
                : scenarioLoaded
                  ? 'Scenario Ready — Click Run Analysis'
                  : 'Awaiting Data Intake or Demo Load'}
            </span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-6 gap-2">
            {[
              '1. Data Loaded',
              '2. UAV Georef',
              '3. Damage Scan',
              '4. Spatial Access',
              '5. Priority & Plan',
              '6. Critic Audit',
            ].map((stepLabel, idx) => {
              const done =
                (idx === 0 && scenarioLoaded) ||
                (idx === 1 && detections.length > 0) ||
                (idx === 2 && damageItems.length > 0) ||
                completedAgents > idx;
              return (
                <div
                  key={stepLabel}
                  className={`rounded-lg border px-3 py-2 text-xs font-medium ${
                    done
                      ? 'border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200'
                      : 'border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {stepLabel}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 4-Column KPI Strip */}
      <section aria-label="Mission key metrics" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Severity &amp; Impacts</span>
            <ShieldAlert className="h-4 w-4 text-red-600 dark:text-red-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {scenarioLoaded ? `${severeCount} Severe` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {damageItems.length} damage assessments · {detections.length} UAV objects
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Affected Population</span>
            <Users className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {scenarioLoaded ? totalAffectedPop.toLocaleString() : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Across {zones.length} mapped operational zones
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Top Priority Zone</span>
            <Activity className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums truncate">
            {topZone ? `${topZone.id} (${topZone.priorityScore.toFixed(1)})` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400 truncate">
            {topZone ? topZone.name : 'No zones scored yet'}
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5">
          <div className="flex items-center justify-between text-xs text-slate-500 dark:text-slate-400">
            <span>Resource Readiness</span>
            <Waves className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
          </div>
          <p className="mt-2 text-2xl font-bold tabular-nums">
            {scenarioLoaded ? `${recommendations.length} Dispatches` : '—'}
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            {totalResources} total stock units ·{' '}
            {runtimeConfig?.geminiConfigured ? 'Gemini Ready' : 'Rule Fallback Mode'}
          </p>
        </div>
      </section>

      {/* Empty State or Populated Operational Tables */}
      {!scenarioLoaded ? (
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 text-center">
          <h2 className="text-lg font-semibold">No Active Disaster Dataset Loaded</h2>
          <p className="mt-2 text-sm text-slate-600 dark:text-slate-400 max-w-xl mx-auto">
            Load the fictional simulated flood scenario in one click to populate satellite imagery,
            synthetic UAV video, telemetry, zones, road networks, and resources—or upload your own
            imagery and CSV/GeoJSON files in Data Intake.
          </p>
          <div className="mt-5 flex flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="px-4 py-2.5 text-sm font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 min-h-[42px]"
            >
              Load Demo Flood Scenario
            </button>
            <button
              type="button"
              onClick={() => setActivePage('intake')}
              className="px-4 py-2.5 text-sm font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[42px]"
            >
              Open Data Intake
            </button>
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
          {/* Priority Zones Table */}
          <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold">Priority Zones</h2>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Deterministic weighted score <SourceTag source="COMPUTED" />
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('priorities')}
                className="text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline min-h-[36px] px-2"
              >
                Open Priorities &amp; What-If →
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-xs text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-3 px-4 font-medium">Zone</th>
                    <th className="py-3 px-4 font-medium text-right">Population</th>
                    <th className="py-3 px-4 font-medium text-right">People Seen</th>
                    <th className="py-3 px-4 font-medium">Access</th>
                    <th className="py-3 px-4 font-medium text-right">Priority</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                  {zones.map((z) => (
                    <tr key={z.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/50">
                      <td className="py-3 px-4">
                        <p className="font-semibold text-slate-900 dark:text-slate-100">{z.name}</p>
                        <p className="text-xs font-mono text-slate-500 dark:text-slate-400">{z.id}</p>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {z.population.toLocaleString()}
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums">
                        {z.peopleDetectedCount}
                      </td>
                      <td className="py-3 px-4 text-xs">
                        {z.floodedAccessOnly ? 'Flooded (Boat/NDRF)' : 'Passable Road'}
                      </td>
                      <td className="py-3 px-4 text-right font-mono font-bold tabular-nums text-sky-700 dark:text-sky-300">
                        {z.priorityScore.toFixed(1)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          {/* Corridor & Damage Summary */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
              <h2 className="text-base font-semibold">Corridor &amp; Damage Snapshot</h2>
              <button
                type="button"
                onClick={() => setActivePage('agents')}
                className="inline-flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline min-h-[36px] px-2"
              >
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Agents</span>
              </button>
            </div>
            <div className="p-4 space-y-4">
              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  Critical Road Edges
                </h3>
                <ul className="space-y-2 text-xs">
                  {edges.slice(0, 5).map((edge) => (
                    <li
                      key={edge.id}
                      className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0"
                    >
                      <span className="truncate font-medium">{edge.name}</span>
                      <RoadStatusIndicator status={edge.status} />
                    </li>
                  ))}
                </ul>
              </div>

              <div>
                <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2">
                  Top Structural Impacts
                </h3>
                <ul className="space-y-2 text-xs">
                  {damageItems.slice(0, 4).map((dmg) => (
                    <li
                      key={dmg.id}
                      className="flex items-center justify-between gap-2 py-1 border-b border-slate-100 dark:border-slate-800 last:border-0"
                    >
                      <span className="truncate font-medium">
                        {dmg.id} · {dmg.className}
                      </span>
                      <DamageSeverityIndicator level={dmg.damageLevel} />
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
