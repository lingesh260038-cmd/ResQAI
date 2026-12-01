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
      <div className="no-print">
        <h1 className="text-2xl font-bold tracking-tight">Reports &amp; Geospatial Exports</h1>
        <p className="text-sm text-slate-600 dark:text-slate-400">
          Export RFC 7946 GeoJSON ([longitude, latitude]), formula-safe CSV detection tables, operator decision logs, and multilingual printable situation reports with Read-Aloud briefing.
        </p>
      </div>

      {/* Geospatial & Decision Exports */}
      <section className="no-print rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <h2 className="text-base font-semibold">Structured Data Exports</h2>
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
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-40 min-h-[40px]"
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
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 min-h-[40px]"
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
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-40 min-h-[40px]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>Export Decision Log CSV ({decisionLog.length})</span>
          </button>

          {!scenarioLoaded && (
            <button
              type="button"
              onClick={() => void loadDemoScenario()}
              className="px-4 py-2 text-xs font-semibold rounded-lg border border-sky-600 text-sky-600 dark:text-sky-400 min-h-[40px]"
            >
              Load Demo Scenario
            </button>
          )}
        </div>
      </section>

      {/* Multilingual Situation Report */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
        <div className="no-print flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <FileText className="h-4 w-4 text-sky-600 dark:text-sky-400" aria-hidden="true" />
            <h2 className="text-base font-semibold">Multilingual Situation Report &amp; Voice Briefing</h2>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label htmlFor="report-lang-select" className="sr-only">
              Situation report language
            </label>
            <select
              id="report-lang-select"
              value={language}
              onChange={(e) => setLanguage(e.target.value as ReportLanguage)}
              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
            >
              <option value="en">English (en)</option>
              <option value="ta">தமிழ் / Tamil (ta)</option>
              <option value="hi">हिन्दी / Hindi (hi)</option>
            </select>

            <button
              type="button"
              onClick={() => void handleGenerateReport()}
              disabled={generating || zones.length === 0}
              className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-40 min-h-[40px]"
            >
              {generating ? 'Generating...' : 'Generate Situation Report'}
            </button>

            <button
              type="button"
              onClick={handleReadAloud}
              disabled={zones.length === 0}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 min-h-[40px]"
            >
              <Volume2 className="h-4 w-4" aria-hidden="true" />
              <span>{speaking ? 'Speaking...' : 'Read Aloud'}</span>
            </button>

            {speaking && (
              <button
                type="button"
                onClick={handleStopSpeech}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-red-600 text-white min-h-[40px]"
              >
                <Square className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Stop Speech</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => window.print()}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 min-h-[40px]"
            >
              <Printer className="h-4 w-4" aria-hidden="true" />
              <span>Print</span>
            </button>
          </div>
        </div>

        {reportError && (
          <div role="alert" className="text-xs text-red-600 dark:text-red-400">
            {reportError}
          </div>
        )}

        <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-5 space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-amber-700 dark:text-amber-300">
              AI draft, verify before use
            </span>
            <SourceTag source={reportSource} />
          </div>
          <div
            lang={language}
            className="text-sm whitespace-pre-wrap leading-relaxed text-slate-900 dark:text-slate-100"
          >
            {reportText ||
              'Select English, Tamil, or Hindi and click "Generate Situation Report" to draft a printable field briefing.'}
          </div>
        </div>
      </section>
    </div>
  );
}
