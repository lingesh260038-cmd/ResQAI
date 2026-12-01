import { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  Edit3,
  RotateCcw,
  Sliders,
  XCircle,
} from 'lucide-react';
import { RoadStatusIndicator, SourceTag } from '../components/SeverityLabel.tsx';
import { useMission } from '../context/MissionContext.tsx';
import { buildDecisionLogCsv } from '../lib/exports.ts';
import { DEFAULT_PRIORITY_WEIGHTS } from '../lib/scoring.ts';
import type { RoadStatus, ZoneInfo } from '../../shared/types.ts';

function downloadText(filename: string, content: string, mime: string) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

const FACTOR_META: Array<{
  key: keyof ZoneInfo['contributions'];
  label: string;
  shortLabel: string;
  colorVar: string;
  patternClass?: string;
}> = [
  { key: 'damage', label: 'Damage', shortLabel: 'Dmg', colorVar: 'var(--atlas-critical)' },
  {
    key: 'populationExposure',
    label: 'Population',
    shortLabel: 'Pop',
    colorVar: 'var(--atlas-high)',
  },
  {
    key: 'peopleDetected',
    label: 'People Seen',
    shortLabel: 'UAV',
    colorVar: 'var(--atlas-teal)',
    patternClass: 'atlas-hatch-diagonal',
  },
  {
    key: 'criticalFacilityProximity',
    label: 'Facility Prox.',
    shortLabel: 'Facil',
    colorVar: 'var(--atlas-route)',
  },
  {
    key: 'accessDifficulty',
    label: 'Access Diff.',
    shortLabel: 'Access',
    colorVar: 'var(--atlas-safe)',
    patternClass: 'atlas-hatch-vertical',
  },
];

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
    setPriorityWeights({ ...priorityWeights, [key]: val });
  };

  if (!scenarioLoaded && zones.length === 0) {
    return (
      <div className="space-y-4">
        <div className="atlas-panel-elevated atlas-header-contours p-5">
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
            Prioritize Zones &amp; Dispatch Teams
          </h1>
        </div>
        <div className="atlas-panel-elevated p-10 text-center space-y-3">
          <p className="text-sm text-[var(--atlas-muted)]">
            Load the demo flood scenario or upload GeoJSON/CSV data to rank zones and plan routes.
          </p>
          <button
            type="button"
            onClick={() => void loadDemoScenario()}
            className="atlas-btn-primary px-4 py-2 text-xs font-semibold min-h-[40px]"
          >
            Load Demo Scenario
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="atlas-panel-elevated atlas-header-contours px-5 py-5 space-y-1">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
            07 Respond · Field Dossiers &amp; Dispatch Stamps
          </span>
          <SourceTag source="COMPUTED" />
        </div>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
          Prioritize Zones &amp; Dispatch Teams
        </h1>
        <p className="text-xs font-mono text-[var(--atlas-muted)]">
          Priority = 100 × (0.30·Damage + 0.25·PopExposure + 0.20·PeopleDetected +
          0.15·FacilityProximity + 0.10·AccessDifficulty)
        </p>
      </div>

      {/* Human-in-the-loop Dispatch Notice */}
      <div
        role="note"
        className="rounded-[3px] border border-[var(--atlas-teal)] bg-[var(--atlas-teal-wash)] px-4 py-3 text-xs text-[var(--atlas-ink)]"
      >
        <span className="font-mono font-semibold text-[var(--atlas-teal)] mr-2">SAFEGUARD:</span>
        Human-in-the-loop required: Nothing is dispatched automatically without an operator stamp.
        All dispatch recommendations below are decision-support simulations.
      </div>

      {/* Numbered Field Dossiers + Why This Zone Panel */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-start">
        <section
          aria-label="Numbered zone field dossiers"
          className="xl:col-span-2 atlas-panel-elevated overflow-hidden"
        >
          <div className="px-5 py-3.5 border-b border-[var(--atlas-rule)] flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-base font-bold text-[var(--atlas-ink)]">
                Zone Field Dossiers ({zones.length})
              </h2>
              <p className="text-xs text-[var(--atlas-muted)]">
                Each dossier bar decomposes the total score across all five weighted factors.
              </p>
            </div>
            {/* 5-factor legend */}
            <ul className="flex flex-wrap items-center gap-3 text-[11px] font-mono text-[var(--atlas-muted)]">
              {FACTOR_META.map((f) => (
                <li key={f.key} className="inline-flex items-center gap-1.5">
                  <span
                    className={`inline-block w-3 h-3 border border-[var(--atlas-rule-strong)] ${f.patternClass ?? ''}`}
                    style={{ backgroundColor: f.colorVar }}
                    aria-hidden="true"
                  />
                  <span>{f.shortLabel}</span>
                </li>
              ))}
            </ul>
          </div>

          <div className="divide-y divide-[var(--atlas-rule)]">
            {zones.map((z, idx) => {
              const base = baselineSnapshot?.find((b) => b.id === z.id);
              const isSel = selectedZone?.id === z.id;
              const dossierNum = String(idx + 1).padStart(2, '0');
              return (
                <article
                  key={z.id}
                  className={`p-4 transition-colors ${
                    isSel ? 'bg-[var(--atlas-teal-wash)]' : 'hover:bg-[var(--atlas-surface-alt)]'
                  }`}
                >
                  <div className="flex flex-wrap items-baseline justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setSelectedZoneId(z.id)}
                      className="text-left group flex items-baseline gap-2.5 min-h-[32px]"
                    >
                      <span className="font-mono text-sm font-bold text-[var(--atlas-teal)] border border-[var(--atlas-rule-strong)] px-1.5 py-0.5 bg-[var(--atlas-surface)]">
                        {dossierNum}
                      </span>
                      <span className="font-display text-base font-bold text-[var(--atlas-ink)] group-hover:underline">
                        {z.name}
                      </span>
                      <span className="font-mono text-xs text-[var(--atlas-muted)]">{z.id}</span>
                    </button>

                    <div className="flex items-baseline gap-3 font-mono tabular-nums">
                      {baselineSnapshot && base && (
                        <span className="text-xs font-semibold text-[var(--atlas-high)]">
                          Was #{base.rank} ({base.score.toFixed(1)}) → #{idx + 1}
                        </span>
                      )}
                      <span className="text-lg font-bold text-[var(--atlas-ink)]">
                        {z.priorityScore.toFixed(1)}
                        <span className="text-xs font-normal text-[var(--atlas-muted)]">
                          {' '}
                          / 100
                        </span>
                      </span>
                    </div>
                  </div>

                  {/* 5-Factor Segmented Score Bar */}
                  <div
                    className="mt-3 h-4 w-full border border-[var(--atlas-rule-strong)] bg-[var(--atlas-bg)] flex overflow-hidden rounded-[2px]"
                    role="img"
                    aria-label={`${z.name} five-factor score breakdown totaling ${z.priorityScore.toFixed(1)} out of 100`}
                  >
                    {FACTOR_META.map((factor) => {
                      const val = Math.max(0, z.contributions[factor.key]);
                      return (
                        <div
                          key={factor.key}
                          className={`h-full border-r border-[var(--atlas-surface)] last:border-r-0 ${factor.patternClass ?? ''}`}
                          style={{
                            width: `${Math.min(100, val)}%`,
                            backgroundColor: factor.colorVar,
                          }}
                          title={`${factor.label}: ${val.toFixed(1)} pts`}
                        />
                      );
                    })}
                  </div>

                  {/* Explicit 5-Factor Numeric Readout */}
                  <div className="mt-2.5 grid grid-cols-5 gap-2 text-[11px] font-mono tabular-nums">
                    {FACTOR_META.map((factor) => (
                      <div key={factor.key} className="border-t border-[var(--atlas-rule)] pt-1">
                        <span className="block text-[var(--atlas-muted)]">{factor.shortLabel}</span>
                        <span className="font-semibold text-[var(--atlas-ink)]">
                          {z.contributions[factor.key].toFixed(1)}
                        </span>
                      </div>
                    ))}
                  </div>
                </article>
              );
            })}
          </div>
        </section>

        {/* Why This Zone? Evidence Docket */}
        <section className="atlas-panel p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">Why This Zone?</h2>
          {selectedZone ? (
            <div className="space-y-3 text-xs">
              <div className="pb-2 border-b border-[var(--atlas-rule)]">
                <p className="font-display text-base font-bold text-[var(--atlas-ink)]">
                  {selectedZone.name}
                </p>
                <p className="font-mono text-[11px] text-[var(--atlas-muted)]">{selectedZone.id}</p>
              </div>
              <p className="text-[var(--atlas-ink)] leading-relaxed">
                Score{' '}
                <span className="font-mono font-bold">
                  {selectedZone.priorityScore.toFixed(1)}/100
                </span>{' '}
                driven by {selectedZone.population.toLocaleString()} residents,{' '}
                {selectedZone.peopleDetectedCount} UAV-detected individuals, and{' '}
                {selectedZone.floodedAccessOnly
                  ? 'flooded access corridors requiring boats/NDRF.'
                  : 'passable highway access.'}
              </p>
              <div>
                <p className="font-mono text-[11px] uppercase tracking-wider text-[var(--atlas-muted)] mb-2">
                  Linked Evidence Records
                </p>
                <ul className="space-y-1.5">
                  {selectedZone.evidenceIds.map((evId) => {
                    const det = detections.find((d) => d.id === evId);
                    const dmg = damageItems.find((d) => d.id === evId);
                    const fac = facilities.find((f) => f.id === evId);
                    return (
                      <li key={evId} className="atlas-inset px-2.5 py-2 text-[var(--atlas-ink)]">
                        <span className="font-mono font-semibold text-[var(--atlas-teal)]">
                          {evId}:{' '}
                        </span>
                        {det &&
                          `${det.className} at T+${det.timestampSec}s (${(det.confidence * 100).toFixed(0)}%)`}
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
            <p className="text-xs text-[var(--atlas-muted)]">
              Select a zone dossier to inspect evidence.
            </p>
          )}
        </section>
      </div>

      {/* What-If Simulator */}
      <section className="atlas-panel p-5 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-[var(--atlas-rule)]">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">
              What-If Simulator (Live Re-Rank &amp; Re-Route)
            </h2>
          </div>
          <button
            type="button"
            onClick={() => {
              setBaselineSnapshot(null);
              setPriorityWeights(DEFAULT_PRIORITY_WEIGHTS);
              void loadDemoScenario();
            }}
            className="atlas-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium min-h-[36px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Scenario &amp; Weights</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Road Status Toggles */}
          <div className="space-y-2">
            <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
              Toggle Road Corridors
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {edges.map((e) => (
                <div
                  key={e.id}
                  className="atlas-inset flex items-center justify-between gap-2 text-xs px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="font-medium text-[var(--atlas-ink)] truncate">{e.name}</p>
                    <RoadStatusIndicator status={e.status} />
                  </div>
                  <select
                    aria-label={`Road status for ${e.name}`}
                    value={e.status}
                    onChange={(ev) => handleEdgeChange(e.id, ev.target.value as RoadStatus)}
                    className="rounded-[2px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-2 py-1 text-xs min-h-[34px]"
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
            <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
              Adjust Available Stock
            </h3>
            <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
              {resources.map((r) => (
                <div
                  key={r.id}
                  className="atlas-inset flex items-center justify-between gap-2 text-xs px-3 py-2"
                >
                  <span className="truncate font-medium text-[var(--atlas-ink)]">{r.name}</span>
                  <input
                    type="number"
                    min={0}
                    max={999}
                    aria-label={`Quantity for ${r.name}`}
                    value={r.totalAvailable}
                    onChange={(ev) => handleResourceChange(r.id, Number(ev.target.value))}
                    className="w-16 rounded-[2px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-2 py-1 text-right font-mono tabular-nums"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Weight Sliders */}
          <div className="space-y-2.5">
            <h3 className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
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
                  <span className="text-[var(--atlas-ink)]">{label}</span>
                  <span className="font-mono tabular-nums text-[var(--atlas-ink)]">
                    {priorityWeights[key].toFixed(2)}
                  </span>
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
          className="rounded-[3px] border border-[var(--atlas-high)] bg-[var(--atlas-high-wash)] p-4 space-y-2"
        >
          <h2 className="text-sm font-bold text-[var(--atlas-ink)] flex items-center gap-2">
            <AlertTriangle
              className="h-4 w-4 shrink-0 text-[var(--atlas-high)]"
              aria-hidden="true"
            />
            <span>Unmet Needs &amp; Blocked-Route Alerts ({unmetNeeds.length})</span>
          </h2>
          <ul className="space-y-1 text-xs text-[var(--atlas-ink)]">
            {unmetNeeds.map((u) => (
              <li key={u.zoneId}>
                <span className="font-semibold">{u.zoneName}: </span>
                {u.reason}
              </li>
            ))}
          </ul>
        </section>
      )}

      {/* Dispatch Recommendations + Decision Stamps */}
      <section className="atlas-panel-elevated overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--atlas-rule)] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            Simulated Dispatch Recommendations ({recommendations.length})
          </h2>
          <span className="font-mono text-xs text-[var(--atlas-muted)]">
            Dijkstra shortest-path routing (excludes blocked roads)
          </span>
        </div>
        <div className="divide-y divide-[var(--atlas-rule)]">
          {recommendations.map((rec) => {
            const draftReason = reasonDrafts[rec.id] ?? '';
            const draftUnits = editUnitsDrafts[rec.id] ?? rec.unitsAssigned;
            const statusTone =
              rec.decisionStatus === 'approved'
                ? 'border-[var(--atlas-safe)] text-[var(--atlas-safe)] bg-[var(--atlas-safe-wash)]'
                : rec.decisionStatus === 'rejected'
                  ? 'border-[var(--atlas-critical)] text-[var(--atlas-critical)] bg-[var(--atlas-critical-wash)]'
                  : rec.decisionStatus === 'edited'
                    ? 'border-[var(--atlas-high)] text-[var(--atlas-high)] bg-[var(--atlas-high-wash)]'
                    : 'border-[var(--atlas-rule-strong)] text-[var(--atlas-muted)] bg-[var(--atlas-surface-alt)]';

            return (
              <div
                key={rec.id}
                className="p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
              >
                <div className="space-y-1.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2.5">
                    <span className="font-mono font-bold text-[var(--atlas-ink)]">{rec.id}</span>
                    <span className="text-sm font-bold text-[var(--atlas-ink)]">
                      {rec.unitsAssigned}× {rec.resourceName} → {rec.zoneName}
                    </span>
                    <SourceTag source={rec.source} />
                    <span
                      className={`atlas-stamp px-2 py-0.5 font-mono text-[11px] font-bold uppercase ${statusTone}`}
                    >
                      {rec.decisionStatus}
                    </span>
                  </div>
                  <p className="text-[var(--atlas-ink)]">{rec.reason}</p>
                  <p className="font-mono tabular-nums text-[var(--atlas-muted)]">
                    Route: {rec.routeNodes.join(' → ')} · Distance:{' '}
                    {rec.distanceKm !== null ? `${rec.distanceKm} km` : '—'} · ETA:{' '}
                    {rec.etaMinutes !== null ? `${rec.etaMinutes} min` : '—'} (assumed{' '}
                    {rec.speedAssumptionKmh} km/h)
                  </p>
                  {rec.operatorReason && (
                    <p className="text-[var(--atlas-safe)] font-semibold">
                      Operator log note: {rec.operatorReason}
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
                    className="w-16 rounded-[2px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-2 py-1.5 text-xs font-mono tabular-nums min-h-[38px]"
                  />
                  <input
                    type="text"
                    aria-label={`Decision reason for ${rec.id}`}
                    placeholder="Reason (optional)..."
                    value={draftReason}
                    onChange={(e) =>
                      setReasonDrafts((prev) => ({ ...prev, [rec.id]: e.target.value }))
                    }
                    className="w-40 rounded-[2px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-2.5 py-1.5 text-xs min-h-[38px]"
                  />
                  {/* Decision Stamps (real labelled buttons) */}
                  <button
                    type="button"
                    onClick={() =>
                      decideRecommendation(
                        rec.id,
                        'approved',
                        draftReason || 'Approved by commander',
                      )
                    }
                    className="atlas-stamp inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-bold uppercase border-[var(--atlas-safe)] bg-[var(--atlas-safe)] text-[var(--atlas-on-accent)] hover:brightness-95 min-h-[38px]"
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
                    className="atlas-stamp inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-bold uppercase border-[var(--atlas-high)] bg-[var(--atlas-high-wash)] text-[var(--atlas-high)] hover:bg-[var(--atlas-surface-alt)] min-h-[38px]"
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
                    className="atlas-stamp inline-flex items-center gap-1.5 px-3 py-2 text-xs font-mono font-bold uppercase border-[var(--atlas-critical)] bg-[var(--atlas-critical)] text-[var(--atlas-on-accent)] hover:brightness-95 min-h-[38px]"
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
      <section className="atlas-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--atlas-rule)] flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            Human-in-the-Loop Decision Log ({decisionLog.length})
          </h2>
          <button
            type="button"
            disabled={decisionLog.length === 0}
            onClick={() =>
              downloadText('resqai_decision_log.csv', buildDecisionLogCsv(decisionLog), 'text/csv')
            }
            className="atlas-btn-secondary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold disabled:opacity-40 min-h-[36px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Export Decision CSV</span>
          </button>
        </div>
        {decisionLog.length === 0 ? (
          <p className="p-5 text-xs text-[var(--atlas-muted)]">
            No operator decisions recorded yet. Approve, edit, or reject any recommendation above to
            log it.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--atlas-rule)] text-[var(--atlas-muted)] font-mono">
                <tr>
                  <th className="py-2.5 px-4">Log ID</th>
                  <th className="py-2.5 px-4">Rec ID</th>
                  <th className="py-2.5 px-4">Action</th>
                  <th className="py-2.5 px-4">Resource → Zone</th>
                  <th className="py-2.5 px-4">Reason</th>
                  <th className="py-2.5 px-4">Timestamp</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--atlas-rule)]">
                {decisionLog.map((entry) => (
                  <tr key={entry.id}>
                    <td className="py-2.5 px-4 font-mono">{entry.id}</td>
                    <td className="py-2.5 px-4 font-mono">{entry.recommendationId}</td>
                    <td className="py-2.5 px-4 font-mono font-bold uppercase text-[var(--atlas-teal)]">
                      {entry.action}
                    </td>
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
