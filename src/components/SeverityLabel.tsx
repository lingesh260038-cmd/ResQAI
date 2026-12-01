import {
  AlertOctagon,
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  ShieldAlert,
  Waves,
  XCircle,
} from 'lucide-react';
import type {DamageLevel, DataSourceLabel, RoadStatus} from '../../shared/types.ts';

/**
 * Displays data provenance cleanly as unboxed typographic metadata (no pill capsules).
 */
export function SourceTag({source}: {source: DataSourceLabel}) {
  const toneClass =
    source === 'LIVE AI'
      ? 'text-sky-700 dark:text-sky-300'
      : source === 'ON-DEVICE'
        ? 'text-emerald-700 dark:text-emerald-300'
        : source === 'COMPUTED'
          ? 'text-indigo-700 dark:text-indigo-300'
          : 'text-amber-700 dark:text-amber-300';

  return (
    <span className={`font-mono text-xs font-semibold tracking-tight ${toneClass}`}>
      [{source}]
    </span>
  );
}

/**
 * Displays damage severity using color + icon + explicit text label (WCAG non-color cue).
 */
export function DamageSeverityIndicator({level}: {level: DamageLevel}) {
  switch (level) {
    case 'destroyed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
          <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Destroyed</span>
        </span>
      );
    case 'major':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-700 dark:text-amber-400">
          <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Major</span>
        </span>
      );
    case 'minor':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-yellow-700 dark:text-yellow-300">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Minor</span>
        </span>
      );
    case 'none':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>None</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-600 dark:text-slate-300">
          <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Uncertain</span>
        </span>
      );
  }
}

/**
 * Displays road corridor status using color + icon + text label.
 */
export function RoadStatusIndicator({status}: {status: RoadStatus}) {
  if (status === 'open') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Open</span>
      </span>
    );
  }
  if (status === 'flooded') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 dark:text-sky-400">
        <Waves className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Flooded (Boats only)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
      <ShieldAlert className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>Blocked</span>
    </span>
  );
}

/**
 * Displays overall pass/fail or info indicator with icon + text.
 */
export function VerificationIndicator({
  passed,
  passText = 'PASS',
  failText = 'FAIL',
}: {
  passed: boolean;
  passText?: string;
  failText?: string;
}) {
  return passed ? (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 dark:text-emerald-400">
      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{passText}</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-red-700 dark:text-red-400">
      <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{failText}</span>
    </span>
  );
}
