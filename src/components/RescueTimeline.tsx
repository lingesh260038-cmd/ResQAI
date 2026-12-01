import React, {useEffect, useMemo, useState} from 'react';
import {ChevronLeft, ChevronRight, Pause, Play, RotateCcw} from 'lucide-react';
import type {PageId} from '../../shared/types.ts';
import {useMission} from '../context/MissionContext.tsx';

interface TimelineStep {
  id: string;
  order: string;
  title: string;
  page: PageId;
  pageLabel: string;
  completed: boolean;
  timestampDisplay: string;
  summary: string;
  sourceLabel: string;
}

export function RescueTimeline() {
  const {
    scenarioLoaded,
    beforeImageUrl,
    afterImageUrl,
    telemetry,
    nmeaFixes,
    detections,
    damageItems,
    zones,
    recommendations,
    decisionLog,
    setActivePage,
  } = useMission();

  const steps: TimelineStep[] = useMemo(() => {
    const intakeReady =
      scenarioLoaded || Boolean(beforeImageUrl) || Boolean(afterImageUrl) || telemetry.length > 0 || nmeaFixes.length > 0;
    const nmeaUtc = nmeaFixes[0]?.utcIso ?? null;

    const detTimes = detections.map((d) => d.timestampSec).filter((v) => Number.isFinite(v));
    const minDet = detTimes.length > 0 ? Math.min(...detTimes) : null;
    const maxDet = detTimes.length > 0 ? Math.max(...detTimes) : null;

    const firstDamageTime = damageItems[0]?.timestamp ?? null;
    const severeCount = damageItems.filter(
      (d) => d.damageLevel === 'destroyed' || d.damageLevel === 'major',
    ).length;

    const topZone = zones[0] ?? null;
    const reachableRoutes = recommendations.filter((r) => r.reachable);
    const latestDecision = decisionLog[0] ?? null;

    return [
      {
        id: 'data-loaded',
        order: '01',
        title: 'Data & Positioning Loaded',
        page: 'intake',
        pageLabel: '01 Intake',
        completed: intakeReady,
        timestampDisplay: nmeaUtc
          ? nmeaUtc
          : intakeReady
            ? 'Step order 01 (no UTC clock in CSV)'
            : 'Not loaded',
        summary: intakeReady
          ? `${telemetry.length} telemetry samples · ${nmeaFixes.length} NMEA fixes · ${zones.length} zones`
          : 'Awaiting satellite imagery, telemetry, or NMEA log',
        sourceLabel: nmeaFixes[0]?.source ?? (scenarioLoaded ? 'SIMULATED SAMPLE' : 'COMPUTED'),
      },
      {
        id: 'detections',
        order: '02',
        title: 'UAV Detections',
        page: 'uav',
        pageLabel: '02 Detect',
        completed: detections.length > 0,
        timestampDisplay:
          minDet !== null && maxDet !== null
            ? `Video T+${minDet.toFixed(1)}s to T+${maxDet.toFixed(1)}s`
            : 'Step order 02 (no detections)',
        summary:
          detections.length > 0
            ? `${detections.length} tracked object(s) georeferenced in ENU`
            : 'Run MediaPipe detector or load demo stream',
        sourceLabel: detections[0]?.source ?? 'ON-DEVICE',
      },
      {
        id: 'damage',
        order: '03',
        title: 'Damage Assessment',
        page: 'damage',
        pageLabel: '03 Assess',
        completed: damageItems.length > 0,
        timestampDisplay: firstDamageTime ?? 'Step order 03 (awaiting scan)',
        summary:
          damageItems.length > 0
            ? `${damageItems.length} item(s) inspected (${severeCount} major/destroyed)`
            : 'Awaiting Gemini structural/flood assessment',
        sourceLabel: damageItems[0]?.source ?? 'LIVE AI',
      },
      {
        id: 'priorities',
        order: '04',
        title: 'Zone Priorities Ranked',
        page: 'priorities',
        pageLabel: '07 Respond',
        completed: zones.length > 0,
        timestampDisplay: zones.length > 0 ? 'Step order 04 (timestamp not recorded)' : 'Not ranked',
        summary: topZone
          ? `Top sector: ${topZone.id} ${topZone.name} (${topZone.priorityScore.toFixed(1)}/100)`
          : 'Awaiting zone scoring',
        sourceLabel: topZone?.source ?? 'COMPUTED',
      },
      {
        id: 'routes',
        order: '05',
        title: 'Dispatch Routes Computed',
        page: 'map',
        pageLabel: '05 Map',
        completed: recommendations.length > 0,
        timestampDisplay:
          recommendations.length > 0 ? 'Step order 05 (timestamp not recorded)' : 'Not routed',
        summary:
          recommendations.length > 0
            ? `${reachableRoutes.length}/${recommendations.length} shortest-path corridors reachable`
            : 'Awaiting Dijkstra allocation',
        sourceLabel: recommendations[0]?.source ?? 'COMPUTED',
      },
      {
        id: 'approval',
        order: '06',
        title: 'Operator Approval Log',
        page: 'priorities',
        pageLabel: '07 Respond',
        completed: decisionLog.length > 0,
        timestampDisplay: latestDecision
          ? latestDecision.timestamp
          : 'Step order 06 (awaiting approval)',
        summary: latestDecision
          ? `${decisionLog.length} logged decision(s) — latest ${latestDecision.action.toUpperCase()} (${latestDecision.recommendationId})`
          : 'No Approve / Edit / Reject stamp recorded yet',
        sourceLabel: 'HUMAN-IN-LOOP',
      },
    ];
  }, [
    scenarioLoaded,
    beforeImageUrl,
    afterImageUrl,
    telemetry.length,
    nmeaFixes,
    detections,
    damageItems,
    zones,
    recommendations,
    decisionLog,
  ]);

  const [activeIndex, setActiveIndex] = useState(0);
  const [playing, setPlaying] = useState(false);

  useEffect(() => {
    if (!playing) return;
    const timer = window.setInterval(() => {
      setActiveIndex((prev) => {
        if (prev >= steps.length - 1) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }, 1800);
    return () => window.clearInterval(timer);
  }, [playing, steps.length]);

  const handleTogglePlay = () => {
    if (!playing && activeIndex >= steps.length - 1) {
      setActiveIndex(0);
    }
    setPlaying((p) => !p);
  };

  const handleStepReset = () => {
    setPlaying(false);
    setActiveIndex(0);
  };

  const handleKeyDown = (ev: React.KeyboardEvent<HTMLElement>) => {
    if (ev.key === 'ArrowRight') {
      ev.preventDefault();
      setPlaying(false);
      setActiveIndex((prev) => Math.min(steps.length - 1, prev + 1));
    } else if (ev.key === 'ArrowLeft') {
      ev.preventDefault();
      setPlaying(false);
      setActiveIndex((prev) => Math.max(0, prev - 1));
    } else if (ev.key === 'Home') {
      ev.preventDefault();
      setPlaying(false);
      setActiveIndex(0);
    } else if (ev.key === 'End') {
      ev.preventDefault();
      setPlaying(false);
      setActiveIndex(steps.length - 1);
    }
  };

  const currentStep = steps[activeIndex] ?? steps[0];

  return (
    <section
      aria-label="Rescue Timeline Replay"
      onKeyDown={handleKeyDown}
      className="atlas-panel overflow-hidden"
    >
      <div className="px-4 py-3 border-b border-[var(--atlas-rule)] flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            Rescue Timeline Replay
          </h2>
          <p className="text-xs text-[var(--atlas-muted)]">
            Replays recorded mission stages in order; shows real timestamps where present. Use arrow keys or click any stage to open its module.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Timeline playback controls">
          <button
            type="button"
            onClick={handleTogglePlay}
            className="atlas-btn-primary inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold min-h-[36px]"
          >
            {playing ? (
              <>
                <Pause className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pause</span>
              </>
            ) : (
              <>
                <Play className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Play</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setActiveIndex((i) => Math.max(0, i - 1));
            }}
            disabled={activeIndex === 0}
            aria-label="Previous timeline step"
            className="atlas-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 min-h-[36px]"
          >
            <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Prev</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setPlaying(false);
              setActiveIndex((i) => Math.min(steps.length - 1, i + 1));
            }}
            disabled={activeIndex === steps.length - 1}
            aria-label="Next timeline step"
            className="atlas-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium disabled:opacity-40 min-h-[36px]"
          >
            <span>Next</span>
            <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
          </button>

          <button
            type="button"
            onClick={handleStepReset}
            className="atlas-btn-secondary inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium min-h-[36px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset</span>
          </button>
        </div>
      </div>

      {/* Horizontal Step Ledger */}
      <ol className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[var(--atlas-rule)]">
        {steps.map((step, idx) => {
          const isCurrent = idx === activeIndex;
          return (
            <li key={step.id}>
              <button
                type="button"
                onClick={() => {
                  setPlaying(false);
                  setActiveIndex(idx);
                  setActivePage(step.page);
                }}
                aria-current={isCurrent ? 'step' : undefined}
                className={`w-full h-full text-left p-3 transition-colors flex flex-col justify-between gap-1.5 min-h-[92px] ${
                  isCurrent
                    ? 'bg-[var(--atlas-teal-wash)] border-b-2 border-[var(--atlas-teal)]'
                    : 'hover:bg-[var(--atlas-surface-alt)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 w-full">
                  <span className="font-mono text-xs font-semibold text-[var(--atlas-teal)]">
                    {step.order}
                  </span>
                  <span
                    className={`font-mono text-[10px] font-semibold uppercase ${
                      step.completed ? 'text-[var(--atlas-safe)]' : 'text-[var(--atlas-muted)]'
                    }`}
                  >
                    {step.completed ? 'READY' : 'PENDING'}
                  </span>
                </div>
                <span className="text-xs font-semibold text-[var(--atlas-ink)] leading-snug">
                  {step.title}
                </span>
                <span className="font-mono text-[11px] text-[var(--atlas-muted)] truncate w-full">
                  {step.timestampDisplay}
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      {/* Active Step Dispatch Readout */}
      <div
        aria-live="polite"
        className="px-4 py-2.5 border-t border-[var(--atlas-rule)] bg-[var(--atlas-surface-alt)] flex flex-wrap items-center justify-between gap-2 text-xs"
      >
        <div className="min-w-0">
          <span className="font-mono font-semibold text-[var(--atlas-teal)] mr-2">
            STEP {currentStep.order} · [{currentStep.sourceLabel}]
          </span>
          <span className="font-semibold text-[var(--atlas-ink)] mr-2">{currentStep.title}:</span>
          <span className="text-[var(--atlas-muted)]">{currentStep.summary}</span>
        </div>
        <button
          type="button"
          onClick={() => setActivePage(currentStep.page)}
          className="font-mono text-xs font-semibold text-[var(--atlas-teal)] hover:underline shrink-0 min-h-[32px] px-1"
        >
          Open {currentStep.pageLabel} →
        </button>
      </div>
    </section>
  );
}
