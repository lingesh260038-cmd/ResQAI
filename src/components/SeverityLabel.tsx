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
import type { DamageLevel, DataSourceLabel, RoadStatus } from '../../shared/types.ts';

/**
 * Displays data provenance cleanly as unboxed typographic metadata (no pill capsules).
 */
export function SourceTag({ source }: { source: DataSourceLabel }) {
  const toneClass =
    source === 'LIVE AI'
      ? 'text-[var(--atlas-teal)]'
      : source === 'ON-DEVICE'
        ? 'text-[var(--atlas-safe)]'
        : source === 'COMPUTED'
          ? 'text-[var(--atlas-route)]'
          : 'text-[var(--atlas-high)]';

  return (
    <span className={`font-mono text-xs font-semibold tracking-tight ${toneClass}`}>
      [{source}]
    </span>
  );
}

/**
 * Displays damage severity using color + icon + explicit text label (WCAG non-color cue).
 */
export function DamageSeverityIndicator({ level }: { level: DamageLevel }) {
  switch (level) {
    case 'destroyed':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-critical)]">
          <XCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Destroyed</span>
        </span>
      );
    case 'major':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-high)]">
          <AlertOctagon className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Major</span>
        </span>
      );
    case 'minor':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-route)]">
          <AlertTriangle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Minor</span>
        </span>
      );
    case 'none':
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-safe)]">
          <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>None</span>
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-muted)]">
          <HelpCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Uncertain</span>
        </span>
      );
  }
}

/**
 * Displays road corridor status using color + icon + text label.
 */
export function RoadStatusIndicator({ status }: { status: RoadStatus }) {
  if (status === 'open') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-safe)]">
        <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Open</span>
      </span>
    );
  }
  if (status === 'flooded') {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-teal)]">
        <Waves className="h-4 w-4 shrink-0" aria-hidden="true" />
        <span>Flooded (Boats only)</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-critical)]">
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
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-safe)]">
      <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{passText}</span>
    </span>
  ) : (
    <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--atlas-critical)]">
      <Info className="h-4 w-4 shrink-0" aria-hidden="true" />
      <span>{failText}</span>
    </span>
  );
}
