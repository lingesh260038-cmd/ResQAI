import {useState} from 'react';
import {Download, FileText, Printer, Square, Volume2} from 'lucide-react';
import {SourceTag} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';
import {
  buildDecisionLogCsv,
  buildDetectionsCsv,
  buildDetectionsGeoJson,
} from '../lib/exports.ts';
import type {ReportLanguage} from '../../shared/types.ts';

function downloadFile(filename: string, content: string, mime: string) {
  const blob = new Blob([content], {type: mime});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function ReportsAndExportPage() {
  const {
    missionName,
    lowConnectivity,
    detections,
    damageItems,
    zones,
    facilities,
    nodes,
    edges,
    resources,
    recommendations,
    decisionLog,
    scenarioLoaded,
    loadDemoScenario,
  } = useMission();

  const [language, setLanguage] = useState<ReportLanguage>('en');
  const [generating, setGenerating] = useState(false);
  const [reportText, setReportText] = useState<string>('');
  const [reportSource, setReportSource] = useState<'LIVE AI' | 'COMPUTED'>('COMPUTED');
  const [reportError, setReportError] = useState<string | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const handleGenerateReport = async () => {
    setGenerating(true);
    setReportError(null);
    try {
      const allocationsSummary = recommendations
        .map(
          (r) =>
            `${r.id}: ${r.unitsAssigned}x ${r.resourceName} -> ${r.zoneName} (${r.distanceKm ?? '?'} km, ETA ${r.etaMinutes ?? '?'} min, status=${r.decisionStatus})`,
        )
        .join('\n');

      const resp = await fetch('/api/reports/situation', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({
          language,
          allocationsSummary: allocationsSummary || 'No dispatches allocated yet.',
          mission: {
            missionName,
            lowConnectivity,
            detections: detections.map((d) => ({
              id: d.id,
              className: d.className,
              confidence: d.confidence,
              lat: d.lat,
              lon: d.lon,
              timestampSec: d.timestampSec,
              source: d.source,
            })),
            damageItems: damageItems.map((d) => ({
              id: d.id,
              className: d.className,
              damageLevel: d.damageLevel,
              confidence: d.confidence,
              reason: d.reason,
              zoneId: d.zoneId,
            })),
            zones: zones.map((z) => ({
              id: z.id,
              name: z.name,
              centroid: z.centroid,
              population: z.population,
              damageScoreRaw: z.damageScoreRaw,
              peopleDetectedCount: z.peopleDetectedCount,
              facilityProximityRaw: z.facilityProximityRaw,
              accessDifficultyRaw: z.accessDifficultyRaw,
              floodedAccessOnly: z.floodedAccessOnly,
              nearestNodeId: z.nearestNodeId,
              priorityScore: z.priorityScore,
            })),
            facilities,
            nodes,
            edges,
            resources,
          },
        }),
      });

      const body = (await resp.json()) as {
        reportText?: string;
        source?: 'LIVE AI' | 'COMPUTED';
        error?: string;
      };
      if (!resp.ok || !body.reportText) {
        throw new Error(body.error || 'Failed to generate situation report.');
      }
      setReportText(body.reportText);
      setReportSource(body.source ?? 'COMPUTED');
    } catch (err) {
      setReportError(err instanceof Error ? err.message : 'Unable to generate report.');
    } finally {
      setGenerating(false);
    }
  };

  const handleReadAloud = () => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setReportError('Browser Speech Synthesis API is not available.');
      return;
    }
    const textToRead =
      reportText ||
      `ResQAI briefing. Mission ${missionName}. Top zone ${zones[0]?.name ?? 'none'} with priority ${zones[0]?.priorityScore?.toFixed(1) ?? '0'}. ${recommendations.length} staged dispatches ready.`;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(textToRead);
    utter.lang = language === 'ta' ? 'ta-IN' : language === 'hi' ? 'hi-IN' : 'en-IN';
    utter.onend = () => setSpeaking(false);
    utter.onerror = () => setSpeaking(false);
    setSpeaking(true);
    window.speechSynthesis.speak(utter);
  };

  const handleStopSpeech = () => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  };

  return (
    <div className="space-y-6">
      <div className="no-print atlas-panel-elevated atlas-header-contours px-5 py-5 space-y-1">
        <span className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
          09 Report · Multilingual Briefings &amp; Geospatial Exports
        </span>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
          Field Situation Report &amp; Exports
        </h1>
        <p className="text-sm text-[var(--atlas-muted)] max-w-3xl">
          Draft printable English, Tamil, or Hindi situation reports, listen via Read-Aloud briefing, and export RFC 7946 GeoJSON or formula-safe CSV logs.
        </p>
      </div>

      {/* Geospatial & Decision Exports */}
      <section className="no-print atlas-panel p-5 space-y-4">
        <h2 className="text-base font-bold text-[var(--atlas-ink)]">Geospatial &amp; Decision Exports</h2>
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={detections.length === 0}
            onClick={() =>
              downloadFile(
                'resqai_detections.geojson',
                JSON.stringify(buildDetectionsGeoJson(detections), null, 2),
                'application/geo+json',
              )
            }
            className="atlas-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-40 min-h-[40px]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Detections GeoJSON ({detections.length})</span>
          </button>

          <button
            type="button"
            disabled={detections.length === 0}
            onClick={() =>
              downloadFile(
                'resqai_detections.csv',
                buildDetectionsCsv(detections),
                'text/csv',
              )
            }
            className="atlas-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-40 min-h-[40px]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Detections CSV</span>
          </button>

          <button
            type="button"
            disabled={decisionLog.length === 0}
            onClick={() =>
              downloadFile(
                'resqai_decisions.csv',
                buildDecisionLogCsv(decisionLog),
                'text/csv',
              )
            }
            className="atlas-btn-secondary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold disabled:opacity-40 min-h-[40px]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Decision Log CSV ({decisionLog.length})</span>
          </button>

          {!scenarioLoaded && (
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="rounded-[5px] border border-[var(--atlas-teal)] text-[var(--atlas-teal)] hover:bg-[var(--atlas-teal-wash)] px-4 py-2 text-xs font-semibold min-h-[40px]"
            >
              Load Demo Scenario
            </button>
          )}
        </div>
      </section>

      {/* Printed Field Report Sheet */}
      <section className="atlas-panel-elevated p-5 sm:p-7 space-y-5">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">
              Printable Situation Report &amp; Voice Briefing
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="report-lang-select" className="sr-only">
              Situation report language
            </label>
            <select
              id="report-lang-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as ReportLanguage)}
              className="rounded-[4px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-3 py-2 text-xs min-h-[40px]"
            >
              <option value="en">English (en)</option>
              <option value="ta">தமிழ் / Tamil (ta)</option>
              <option value="hi">हिन्दी / Hindi (hi)</option>
            </select>

            <button
              type="button"
              onClick={() => void handleGenerateReport()}
              disabled={generating || zones.length === 0}
              className="atlas-btn-primary px-4 py-2 text-xs font-semibold disabled:opacity-40 min-h-[40px]"
            >
              {generating ? 'Generating...' : 'Generate Situation Report'}
            </button>

            <button
              type="button"
              onClick={handleReadAloud}
              disabled={zones.length === 0}
              className="atlas-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold disabled:opacity-40 min-h-[40px]"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>{speaking ? 'Speaking...' : 'Read Aloud'}</span>
            </button>

            {speaking && (
              <button
                type="button"
                onClick={handleStopSpeech}
                className="atlas-btn-critical inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold min-h-[40px]"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop Speech</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="atlas-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold min-h-[40px]"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Print Sheet</span>
            </button>
          </div>
        </div>

        {reportError && (
          <div role="alert" className="text-xs font-semibold text-[var(--atlas-critical)]">
            {reportError}
          </div>
        )}

        {/* Broadsheet Dispatch Paper Sheet */}
        <article className="max-w-3xl mx-auto bg-[var(--atlas-surface)] border border-[var(--atlas-rule-strong)] rounded-[4px] shadow-[var(--atlas-shadow-md)] p-6 sm:p-8 space-y-5">
          <header className="border-b-2 border-[var(--atlas-ink)] pb-4 flex flex-wrap items-end justify-between gap-3">
            <div>
              <p className="font-mono text-[10px] uppercase tracking-widest text-[var(--atlas-muted)]">
                ResQAI Field Dispatch Sheet · Mission Log
              </p>
              <h3 className="font-display text-xl sm:text-2xl font-bold text-[var(--atlas-ink)] mt-0.5">
                {missionName}
              </h3>
            </div>
            <div className="flex flex-col items-end gap-1.5">
              <span className="atlas-stamp px-2.5 py-0.5 font-mono text-[10px] font-bold uppercase border-[var(--atlas-high)] text-[var(--atlas-high)] bg-[var(--atlas-high-wash)]">
                AI draft, verify before use
              </span>
              <SourceTag source={reportSource} />
            </div>
          </header>

          <div
            lang={language}
            className="text-sm sm:text-[15px] whitespace-pre-wrap leading-relaxed text-[var(--atlas-ink)] max-w-prose"
          >
            {reportText ||
              'Select English, Tamil, or Hindi and click "Generate Situation Report" to draft a printable field briefing.'}
          </div>

          <footer className="pt-4 border-t border-[var(--atlas-rule)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--atlas-muted)]">
            <span>Zones tracked: {zones.length} · Staged routes: {recommendations.length}</span>
            <span>Decision approvals logged: {decisionLog.length}</span>
          </footer>
        </article>
      </section>
    </div>
  );
}
