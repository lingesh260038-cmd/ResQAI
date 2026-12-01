import {useMemo, useState} from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  RotateCcw,
  Sliders,
  XCircle,
} from 'lucide-react';
import {RoadStatusIndicator, SourceTag} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';
import {buildDecisionLogCsv} from '../lib/exports.ts';
import {DEFAULT_PRIORITY_WEIGHTS} from '../lib/scoring.ts';
import type {RoadStatus, ZoneInfo} from '../../shared/types.ts';

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function PrioritiesAndResourcesPage() {
  const {
    zones,
    edges,
    resources,
    recommendations,
    unmetNeeds,
    decisionLog,
    detections,
    damageItems,
    facilities,
    priorityWeights,
    setPriorityWeights,
    updateEdgeStatus,
    updateResourceQuantity,
    decideRecommendation,
    loadDemoScenario,
    scenarioLoaded,
  } = useMission();

  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [baselineSnapshot, setBaselineSnapshot] = useState<Array<{
    id: string;
    score: number;
    rank: number;
  }> | null>(null);
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [editUnitsDrafts, setEditUnitsDrafts] = useState<Record<string, number>>({});

  const selectedZone: ZoneInfo | null = useMemo(
    () => zones.find((z) => z.id === selectedZoneId) ?? zones[0] ?? null,
    [zones, selectedZoneId],
  );

  const captureBaselineIfUnset = () => {
    if (!baselineSnapshot && zones.length > 0) {
      setBaselineSnapshot(
        zones.map((z, idx) => ({
          id: z.id,
          score: z.priorityScore,
          rank: idx + 1,
        })),
      );
    }
  };

  const handleEdgeChange = (edgeId: string, status: RoadStatus) => {
    captureBaselineIfUnset();
    updateEdgeStatus(edgeId, status);
  };

  const handleResourceChange = (resourceId: string, qty: number) => {
    captureBaselineIfUnset();
    updateResourceQuantity(resourceId, qty);
  };

  const handleWeightChange = (key: keyof typeof priorityWeights, val: number) => {
    captureBaselineIfUnset();
    setPriorityWeights({...priorityWeights, [key]: val});
  };

  if (!scenarioLoaded && zones.length === 0) {
    return (
      <div className="space-y-4">
        <h1 className="text-2xl font-bold tracking-tight">Priorities &amp; Resource Allocation</h1>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Load the demo flood scenario or upload GeoJSON/CSV data to rank zones and plan routes.
          </p>
          <button
            type="button"
            onClick={() => void loadDemoScenario()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 min-h-[40px]"
          >
            Load Demo Scenario
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Priorities &amp; Resource Allocation</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Formula: Priority = 100 × (0.30·Damage + 0.25·PopExposure + 0.20·PeopleDetected + 0.15·FacilityProximity + 0.10·AccessDifficulty).
        </p>
      </div>

      {/* Human-in-the-loop Dispatch Notice */}
      <div
        role="note"
        className="rounded-lg border border-sky-300 dark:border-sky-800 bg-sky-50 dark:bg-sky-950/50 px-4 py-3 text-xs text-sky-900 dark:text-sky-200"
      >
        Human-in-the-loop safeguard: Nothing is dispatched automatically without operator approval. All dispatch recommendations below are decision-support simulations.
      </div>

      {/* Zone Ranking + Why This Zone Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold">Zone Priority Breakdown</h2>
            <SourceTag source="COMPUTED" />
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-3">Rank / Zone</th>
                  <th className="py-2.5 px-3 text-right">Dmg</th>
                  <th className="py-2.5 px-3 text-right">Pop</th>
                  <th className="py-2.5 px-3 text-right">People</th>
                  <th className="py-2.5 px-3 text-right">Facil</th>
                  <th className="py-2.5 px-3 text-right">Access</th>
                  <th className="py-2.5 px-3 text-right">Score</th>
                  {baselineSnapshot && <th className="py-2.5 px-3 text-right">Before→After</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
                {zones.map((z, idx) => {
                  const base = baselineSnapshot?.find((b) => b.id === z.id);
                  const isSel = selectedZone?.id === z.id;
                  return (
                    <tr
                      key={z.id}
                      onClick={() => setSelectedZoneId(z.id)}
                      className={`cursor-pointer ${
                        isSel
                          ? 'bg-sky-50 dark:bg-sky-950/40'
                          : 'hover:bg-slate-50 dark:hover:bg-slate-800/40'
                      }`}
                    >
                      <td className="py-3 px-3 font-sans">
                        <button
                          type="button"
                          onClick={() => setSelectedZoneId(z.id)}
                          className="text-left font-semibold text-slate-900 dark:text-slate-100 hover:underline"
                        >
                          #{idx + 1} {z.name}
                        </button>
                      </td>
                      <td className="py-3 px-3 text-right">{z.contributions.damage.toFixed(1)}</td>
                      <td className="py-3 px-3 text-right">
                        {z.contributions.populationExposure.toFixed(1)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {z.contributions.peopleDetected.toFixed(1)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {z.contributions.criticalFacilityProximity.toFixed(1)}
                      </td>
                      <td className="py-3 px-3 text-right">
                        {z.contributions.accessDifficulty.toFixed(1)}
                      </td>
                      <td className="py-3 px-3 text-right font-bold text-sky-700 dark:text-sky-300">
                        {z.priorityScore.toFixed(1)}
                      </td>
                      {baselineSnapshot && (
                        <td className="py-3 px-3 text-right text-amber-700 dark:text-amber-300">
                          {base
                            ? `#${base.rank} (${base.score.toFixed(1)}) → #${idx + 1}`
                            : '—'}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>

        {/* Why This Zone? Panel */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h2 className="text-base font-semibold">Why This Zone?</h2>
          {selectedZone ? (
            <div className="space-y-3 text-xs">
              <p className="text-sm font-bold">{selectedZone.name}</p>
              <p className="text-slate-600 dark:text-slate-400">
                Score {selectedZone.priorityScore.toFixed(1)}/100 driven by{' '}
                {selectedZone.population.toLocaleString()} residents,{' '}
                {selectedZone.peopleDetectedCount} UAV-detected individuals, and{' '}
                {selectedZone.floodedAccessOnly
                  ? 'flooded access corridors requiring boats/NDRF.'
                  : 'passable highway access.'}
              </p>
              <div>
                <p className="font-semibold text-slate-500 dark:text-slate-400 mb-1.5">
                  Linked Evidence Records
                </p>
                <ul className="space-y-1.5">
                  {selectedZone.evidenceIds.map((evId) => {
                    const det = detections.find((d) => d.id === evId);
                    const dmg = damageItems.find((d) => d.id === evId);
                    const fac = facilities.find((f) => f.id === evId);
                    return (
                      <li
                        key={evId}
                        className="rounded border border-slate-200 dark:border-slate-800 px-2.5 py-1.5"
                      >
                        <span className="font-mono font-semibold">{evId}: </span>
                        {det && `${det.className} at T+${det.timestampSec}s (${(det.confidence * 100).toFixed(0)}%)`}
                        {dmg && `${dmg.className} [${dmg.damageLevel}] — ${dmg.reason}`}
                        {fac && `${fac.name} (${fac.status})`}
                        {!det && !dmg && !fac && 'Mission telemetry / GIS record'}
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Select a zone row to inspect evidence.</p>
          )}
        </section>
      </div>

      {/* What-If Simulator */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <h2 className="text-base font-semibold">What-If Simulator (Live Re-Rank &amp; Re-Route)</h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setBaselineSnapshot(null);
              setPriorityWeights(DEFAULT_PRIORITY_WEIGHTS);
              void loadDemoScenario();
            }}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 min-h-[36px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Scenario &amp; Weights</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Road Status Toggles */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Toggle Road Corridors
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {edges.map((e) => (
                <div
                  key={e.id}
                  className="flex items-center justify-between gap-2 text-xs border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium truncate">{e.name}</p>
                    <RoadStatusIndicator status={e.status} />
                  </div>
                  <select
                    aria-label={`Road status for ${e.name}`}
                    value={e.status}
                    onChange={(ev) => handleEdgeChange(e.id, ev.target.value as RoadStatus)}
                    className="rounded border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-2 py-1 text-xs min-h-[32px]"
                  >
                    <option value="open">Open</option>
                    <option value="flooded">Flooded</option>
                    <option value="blocked">Blocked</option>
                  </select>
                </div>
              ))}
            </div>
          </div>

          {/* Resource Stock Adjustments */}
          <div className="space-y-2">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Adjust Available Stock
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {resources.map((r) => (
                <div
                  key={r.id}
                  className="flex items-center justify-between gap-2 text-xs border border-slate-200 dark:border-slate-800 rounded-lg px-3 py-2"
                >
                  <span className="truncate font-medium">{r.name}</span>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    aria-label={`Quantity for ${r.name}`}
                    value={r.totalAvailable}
                    onChange={(ev) => handleResourceChange(r.id, Number(ev.target.value))}
                    className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1 text-right font-mono tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Weight Sliders */}
          <div className="space-y-2.5">
            <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              Priority Formula Weights
            </h3>
            {(
              [
                ['damage', 'Damage'],
                ['populationExposure', 'Population Exposure'],
                ['peopleDetected', 'People Detected'],
                ['criticalFacilityProximity', 'Facility Proximity'],
                ['accessDifficulty', 'Access Difficulty'],
              ] as Array<[keyof typeof priorityWeights, string]>
            ).map(([key, label]) => (
              <label key={key} className="block text-xs space-y-1">
                <div className="flex justify-between">
                  <span>{label}</span>
                  <span className="font-mono tabular-nums">{priorityWeights[key].toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min="0"
                  max="1"
                  step="0.05"
                  value={priorityWeights[key]}
                  onChange={(ev) => handleWeightChange(key, Number(ev.target.value))}
                  className="w-full"
                />
              </label>
            ))}
          </div>
        </div>
      </section>

      {/* Unmet Needs */}
      {unmetNeeds.length > 0 && (
        <section
          aria-label="Unmet zone needs"
          className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 p-4 space-y-2"
        >
          <h2 className="text-sm font-semibold text-amber-900 dark:text-amber-200 flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Unmet Needs &amp; Blocked-Route Alerts ({unmetNeeds.length})</span>
          </h2>
          <ul className="space-y-1 text-xs text-amber-900 dark:text-amber-200">
            {unmetNeeds.map((u) => (
              <li key={u.zoneId}>
                <span className="font-semibold">{u.zoneName}: </span>
                {u.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Dispatch Recommendations + HITL Gate */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold">
            Simulated Dispatch Recommendations ({recommendations.length})
          </h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Dijkstra shortest-path routing (excludes blocked roads)
          </span>
        </div>
        <div className="divide-y divide-slate-200 dark:divide-slate-800">
          {recommendations.map((rec) => {
            const draftReason = reasonDrafts[rec.id] ?? '';
            const draftUnits = editUnitsDrafts[rec.id] ?? rec.unitsAssigned;
            return (
              <div key={rec.id} className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900 dark:text-slate-100">
                      {rec.id}
                    </span>
                    <span className="text-sm font-semibold">
                      {rec.unitsAssigned}× {rec.resourceName} → {rec.zoneName}
                    </span>
                    <SourceTag source={rec.source} />
                    <span className="font-mono font-semibold uppercase text-sky-700 dark:text-sky-300">
                      Status: {rec.decisionStatus}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-300">{rec.reason}</p>
                  <p className="font-mono tabular-nums text-slate-500 dark:text-slate-400">
                    Route: {rec.routeNodes.join(' → ')} · Distance:{' '}
                    {rec.distanceKm !== null ? `${rec.distanceKm} km` : '—'} · ETA:{' '}
                    {rec.etaMinutes !== null ? `${rec.etaMinutes} min` : '—'} (assumed{' '}
                    {rec.speedAssumptionKmh} km/h)
                  </p>
                  {rec.operatorReason && (
                    <p className="text-emerald-700 dark:text-emerald-400 font-medium">
                      Operator note: {rec.operatorReason}
                    </p>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <input
                    type="number"
                    min={1}
                    max={50}
                    aria-label={`Units for ${rec.id}`}
                    value={draftUnits}
                    onChange={(e) =>
                      setEditUnitsDrafts((prev) => ({
                        ...prev,
                        [rec.id]: Number(e.target.value),
                      }))
                    }
                    className="w-16 rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2 py-1.5 text-xs font-mono tabular-nums"
                  />
                  <input
                    type="text"
                    aria-label={`Decision reason for ${rec.id}`}
                    placeholder="Reason (optional)..."
                    value={draftReason}
                    onChange={(e) =>
                      setReasonDrafts((prev) => ({...prev, [rec.id]: e.target.value}))
                    }
                    className="w-40 rounded border border-slate-300 dark:border-slate-700 bg-transparent px-2.5 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() =>
                      decideRecommendation(
                        rec.id,
                        'approved',
                        draftReason || 'Approved by commander',
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 min-h-[38px]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Approve</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      decideRecommendation(
                        rec.id,
                        'edited',
                        draftReason || `Adjusted units to ${draftUnits}`,
                        draftUnits,
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 min-h-[38px]"
                  >
                    <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      decideRecommendation(
                        rec.id,
                        'rejected',
                        draftReason || 'Rejected by operator',
                      )
                    }
                    className="inline-flex items-center gap-1 px-3 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white hover:bg-red-700 min-h-[38px]"
                  >
                    <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reject</span>
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Exportable Decision Log */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold">Human-in-the-Loop Decision Log ({decisionLog.length})</h2>
          <button
            type="button"
            disabled={decisionLog.length === 0}
            onClick={() =>
              downloadText('resqai_decision_log.csv', buildDecisionLogCsv(decisionLog), 'text/csv')
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 disabled:opacity-40 min-h-[36px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Decision CSV</span>
          </button>
        </div>
        {decisionLog.length === 0 ? (
          <p className="p-5 text-xs text-slate-500 dark:text-slate-400">
            No operator decisions recorded yet. Approve, edit, or reject any recommendation above to log it.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                <tr>
                  <th className="py-2.5 px-4">Log ID</th>
                  <th className="py-2.5 px-4">Rec ID</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Resource → Zone</th>
                  <th className="py-2.5 px-4">Reason</th>
                  <th className="py-2.5 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
                {decisionLog.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2.5 px-4 font-mono">{entry.id}</td>
                    <td className="py-2.5 px-4 font-mono">{entry.recommendationId}</td>
                    <td className="py-2.5 px-4 font-semibold uppercase">{entry.action}</td>
                    <td className="py-2.5 px-4">
                      {entry.unitsAssigned}× {entry.resourceName} → {entry.zoneName}
                    </td>
                    <td className="py-2.5 px-4">{entry.reason}</td>
                    <td className="py-2.5 px-4 font-mono">{entry.timestamp}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
