import { useState } from 'react';
import { CheckCircle2, Edit3, Navigation, Video, X, XCircle } from 'lucide-react';
import { motion } from 'motion/react';
import type {
  AllocationRecommendation,
  DamageAssessmentItem,
  DecisionStatus,
  DetectionRecord,
  Facility,
  ZoneInfo,
} from '../../shared/types.ts';
import { SourceTag } from './SeverityLabel.tsx';

interface ZoneFieldDossierProps {
  zone: ZoneInfo;
  rank: number;
  detections: DetectionRecord[];
  damageItems: DamageAssessmentItem[];
  facilities: Facility[];
  recommendations: AllocationRecommendation[];
  onClose: () => void;
  onJumpToVideo: (timestampSec: number) => void;
  onDecideRecommendation: (
    recId: string,
    status: DecisionStatus,
    reason: string,
    editedUnits?: number,
  ) => void;
}

const FACTOR_BREAKDOWN: Array<{
  key: keyof ZoneInfo['contributions'];
  label: string;
  colorVar: string;
  patternClass?: string;
}> = [
  { key: 'damage', label: 'Damage', colorVar: 'var(--atlas-critical)' },
  { key: 'populationExposure', label: 'Population', colorVar: 'var(--atlas-high)' },
  {
    key: 'peopleDetected',
    label: 'People seen',
    colorVar: 'var(--atlas-teal)',
    patternClass: 'atlas-hatch-diagonal',
  },
  { key: 'criticalFacilityProximity', label: 'Facility proximity', colorVar: 'var(--atlas-route)' },
  {
    key: 'accessDifficulty',
    label: 'Access difficulty',
    colorVar: 'var(--atlas-safe)',
    patternClass: 'atlas-hatch-vertical',
  },
];

export function ZoneFieldDossier({
  zone,
  rank,
  detections,
  damageItems,
  facilities,
  recommendations,
  onClose,
  onJumpToVideo,
  onDecideRecommendation,
}: ZoneFieldDossierProps) {
  const [reasonDrafts, setReasonDrafts] = useState<Record<string, string>>({});
  const [unitsDrafts, setUnitsDrafts] = useState<Record<string, number>>({});

  const zoneRecs = recommendations.filter((r) => r.zoneId === zone.id);
  const clampedScore = Math.max(0, Math.min(100, zone.priorityScore));
  const severityTone =
    clampedScore >= 70
      ? 'var(--atlas-critical)'
      : clampedScore >= 50
        ? 'var(--atlas-high)'
        : 'var(--atlas-teal)';
  const severityText =
    clampedScore >= 70
      ? 'Critical priority'
      : clampedScore >= 50
        ? 'High priority'
        : 'Moderate priority';

  // Water gauge fill height inside 100px tall column
  const waterHeight = Math.round((clampedScore / 100) * 92);
  const waterY = 98 - waterHeight;

  return (
    <motion.aside
      initial={{ opacity: 0, x: 24 }}
      animate={{ opacity: 1, x: 0 }}
      exit={{ opacity: 0, x: 24 }}
      transition={{ duration: 0.22, ease: 'easeOut' }}
      aria-label={`Field dossier for ${zone.name}`}
      className="atlas-floating p-5 space-y-5 max-h-[82vh] overflow-y-auto"
    >
      {/* Dossier Masthead */}
      <div className="flex items-start justify-between gap-3 pb-3 border-b border-[var(--atlas-rule)]">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-[var(--atlas-muted)]">
            <span className="font-bold text-[var(--atlas-teal)]">
              PRIORITY #{String(rank).padStart(2, '0')}
            </span>
            <span aria-hidden="true">·</span>
            <span>{zone.id}</span>
            <SourceTag source={zone.source} />
          </div>
          <h3 className="font-display text-xl font-bold text-[var(--atlas-ink)] leading-snug">
            {zone.name}
          </h3>
          <p className="text-xs text-[var(--atlas-muted)]">
            {zone.population.toLocaleString()} residents · {zone.peopleDetectedCount} people spotted
            · {zone.floodedAccessOnly ? 'Flooded access (boat / NDRF)' : 'Passable road corridor'}
          </p>
        </div>

        <button
          type="button"
          onClick={onClose}
          aria-label="Close zone field dossier"
          className="atlas-btn-secondary h-9 w-9 inline-flex items-center justify-center shrink-0"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>
      </div>

      {/* Priority Water-Level Gauge + 5-Factor Breakdown */}
      <div className="grid grid-cols-1 sm:grid-cols-12 gap-4 items-center">
        <div className="sm:col-span-4 atlas-inset p-3 flex items-center gap-3">
          <svg
            viewBox="0 0 56 108"
            className="w-12 h-24 shrink-0"
            role="img"
            aria-label={`Priority water-level gauge showing ${clampedScore.toFixed(1)} out of 100 (${severityText})`}
          >
            <rect
              x="12"
              y="6"
              width="26"
              height="94"
              rx="4"
              fill="var(--atlas-surface)"
              stroke="var(--atlas-rule-strong)"
              strokeWidth="1.5"
            />
            <rect
              x="14"
              y={waterY}
              width="22"
              height={waterHeight}
              rx="2"
              fill={severityTone}
              fillOpacity="0.86"
            />
            {/* Water surface meniscus */}
            <line
              x1="14"
              y1={waterY}
              x2="36"
              y2={waterY}
              stroke="var(--atlas-surface)"
              strokeWidth="2"
            />
            {/* Calibration ticks at 70, 50, 25 */}
            <line
              x1="39"
              y1="34"
              x2="45"
              y2="34"
              stroke="var(--atlas-critical)"
              strokeWidth="1.5"
            />
            <line x1="39" y1="53" x2="45" y2="53" stroke="var(--atlas-high)" strokeWidth="1.5" />
            <line x1="39" y1="76" x2="45" y2="76" stroke="var(--atlas-muted)" strokeWidth="1.2" />
          </svg>
          <div className="min-w-0">
            <p className="text-[11px] font-mono uppercase text-[var(--atlas-muted)]">
              Urgency gauge
            </p>
            <p
              className="font-mono text-2xl font-bold tabular-nums leading-tight"
              style={{ color: severityTone }}
            >
              {clampedScore.toFixed(1)}
            </p>
            <p className="text-[11px] font-semibold text-[var(--atlas-ink)]">{severityText}</p>
          </div>
        </div>

        {/* 5-Factor Stacked Bar & Contributions */}
        <div className="sm:col-span-8 space-y-2.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-[var(--atlas-ink)]">Why this score?</span>
            <span className="font-mono text-[11px] text-[var(--atlas-muted)]">
              5 weighted factors
            </span>
          </div>

          <div
            className="h-4 w-full border border-[var(--atlas-rule-strong)] bg-[var(--atlas-bg)] flex overflow-hidden rounded-[3px]"
            role="img"
            aria-label={`${zone.name} five-factor breakdown`}
          >
            {FACTOR_BREAKDOWN.map((f) => {
              const val = Math.max(0, zone.contributions[f.key]);
              return (
                <div
                  key={f.key}
                  className={`h-full border-r border-[var(--atlas-surface)] last:border-r-0 ${f.patternClass ?? ''}`}
                  style={{ width: `${Math.min(100, val)}%`, backgroundColor: f.colorVar }}
                  title={`${f.label}: ${val.toFixed(1)} pts`}
                />
              );
            })}
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-3 gap-y-1.5 text-[11px]">
            {FACTOR_BREAKDOWN.map((f) => (
              <div key={f.key} className="flex items-center justify-between gap-1.5">
                <span className="inline-flex items-center gap-1.5 text-[var(--atlas-muted)] truncate">
                  <span
                    className={`w-2.5 h-2.5 shrink-0 rounded-[1px] ${f.patternClass ?? ''}`}
                    style={{ backgroundColor: f.colorVar }}
                    aria-hidden="true"
                  />
                  <span className="truncate">{f.label}</span>
                </span>
                <span className="font-mono font-semibold tabular-nums text-[var(--atlas-ink)]">
                  {zone.contributions[f.key].toFixed(1)}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Linked Evidence */}
      <div className="space-y-2">
        <h4 className="text-xs font-mono uppercase tracking-wider text-[var(--atlas-muted)]">
          Linked Evidence ({zone.evidenceIds.length})
        </h4>
        {zone.evidenceIds.length === 0 ? (
          <p className="text-xs text-[var(--atlas-muted)]">No individual evidence IDs linked.</p>
        ) : (
          <ul className="space-y-1.5 text-xs">
            {zone.evidenceIds.map((evId) => {
              const det = detections.find((d) => d.id === evId);
              const dmg = damageItems.find((d) => d.id === evId);
              const fac = facilities.find((f) => f.id === evId);
              return (
                <li
                  key={evId}
                  className="atlas-inset px-3 py-2 flex flex-wrap items-center justify-between gap-2"
                >
                  <div className="min-w-0">
                    <span className="font-mono font-semibold text-[var(--atlas-teal)] mr-1.5">
                      {evId}
                    </span>
                    <span className="text-[var(--atlas-ink)]">
                      {det &&
                        `${det.className} spotted at T+${det.timestampSec.toFixed(1)}s (${(det.confidence * 100).toFixed(0)}%)`}
                      {dmg && `${dmg.className} (${dmg.damageLevel}) — ${dmg.reason}`}
                      {fac && `${fac.name} (${fac.status})`}
                      {!det && !dmg && !fac && 'Survey telemetry record'}
                    </span>
                  </div>
                  {det && (
                    <button
                      type="button"
                      onClick={() => onJumpToVideo(det.timestampSec)}
                      className="inline-flex items-center gap-1 font-mono text-[11px] font-semibold text-[var(--atlas-teal)] hover:underline shrink-0"
                    >
                      <Video className="h-3 w-3" aria-hidden="true" />
                      <span>Video</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {/* Recommended Team, Route Preview & Decision Stamps */}
      <div className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h4 className="text-xs font-mono uppercase tracking-wider text-[var(--atlas-muted)]">
            Recommended Teams &amp; Route Preview
          </h4>
          <span className="font-mono text-[10px] font-semibold uppercase px-2 py-0.5 rounded-[2px] border border-[var(--atlas-route)] text-[var(--atlas-route)] bg-[var(--atlas-route-wash)]">
            Route preview, simulated
          </span>
        </div>

        {zoneRecs.length === 0 ? (
          <p className="atlas-inset p-3 text-xs text-[var(--atlas-muted)]">
            No reachable staged dispatch route is currently assigned to this zone. Check blocked
            corridors or available units.
          </p>
        ) : (
          <div className="space-y-3">
            {zoneRecs.map((rec) => {
              const draftReason = reasonDrafts[rec.id] ?? '';
              const draftUnits = unitsDrafts[rec.id] ?? rec.unitsAssigned;
              const statusTone =
                rec.decisionStatus === 'approved'
                  ? 'border-[var(--atlas-safe)] text-[var(--atlas-safe)] bg-[var(--atlas-safe-wash)]'
                  : rec.decisionStatus === 'rejected'
                    ? 'border-[var(--atlas-critical)] text-[var(--atlas-critical)] bg-[var(--atlas-critical-wash)]'
                    : rec.decisionStatus === 'edited'
                      ? 'border-[var(--atlas-high)] text-[var(--atlas-high)] bg-[var(--atlas-high-wash)]'
                      : 'border-[var(--atlas-rule-strong)] text-[var(--atlas-muted)] bg-[var(--atlas-surface)]';

              return (
                <div key={rec.id} className="atlas-inset p-3.5 space-y-2.5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold text-[var(--atlas-ink)]">
                      {rec.unitsAssigned}× {rec.resourceName}
                    </span>
                    <span
                      className={`atlas-stamp px-2 py-0.5 font-mono text-[10px] font-bold uppercase ${statusTone}`}
                    >
                      {rec.decisionStatus}
                    </span>
                  </div>

                  <p className="text-[var(--atlas-muted)] leading-relaxed">{rec.reason}</p>

                  <p className="font-mono text-[11px] text-[var(--atlas-ink)] flex flex-wrap items-center gap-1.5">
                    <Navigation
                      className="h-3 w-3 text-[var(--atlas-route)] shrink-0"
                      aria-hidden="true"
                    />
                    <span>{rec.routeNodes.join(' → ')}</span>
                    <span aria-hidden="true">·</span>
                    <span>{rec.distanceKm ?? '—'} km</span>
                    <span aria-hidden="true">·</span>
                    <span>ETA {rec.etaMinutes ?? '—'} min (simulated)</span>
                  </p>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="number"
                      min={1}
                      max={50}
                      aria-label={`Units for ${rec.id} in dossier`}
                      value={draftUnits}
                      onChange={(e) =>
                        setUnitsDrafts((prev) => ({ ...prev, [rec.id]: Number(e.target.value) }))
                      }
                      className="w-14 rounded-[3px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-2 py-1 font-mono text-xs min-h-[34px]"
                    />
                    <input
                      type="text"
                      aria-label={`Note for ${rec.id} in dossier`}
                      placeholder="Field note (optional)..."
                      value={draftReason}
                      onChange={(e) =>
                        setReasonDrafts((prev) => ({ ...prev, [rec.id]: e.target.value }))
                      }
                      className="flex-1 min-w-[120px] rounded-[3px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-2.5 py-1 text-xs min-h-[34px]"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        onDecideRecommendation(
                          rec.id,
                          'approved',
                          draftReason || 'Approved from field dossier',
                        )
                      }
                      className="atlas-stamp inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase border-[var(--atlas-safe)] bg-[var(--atlas-safe)] text-[var(--atlas-on-accent)] min-h-[34px]"
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Approve</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDecideRecommendation(
                          rec.id,
                          'edited',
                          draftReason || `Adjusted to ${draftUnits} units`,
                          draftUnits,
                        )
                      }
                      className="atlas-stamp inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase border-[var(--atlas-high)] bg-[var(--atlas-surface)] text-[var(--atlas-high)] min-h-[34px]"
                    >
                      <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onDecideRecommendation(
                          rec.id,
                          'rejected',
                          draftReason || 'Rejected from field dossier',
                        )
                      }
                      className="atlas-stamp inline-flex items-center gap-1 px-2.5 py-1.5 text-[11px] font-mono font-bold uppercase border-[var(--atlas-critical)] bg-[var(--atlas-critical)] text-[var(--atlas-on-accent)] min-h-[34px]"
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Reject</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </motion.aside>
  );
}
