import React, { useMemo, useState } from 'react';
import { Activity, Download, Upload } from 'lucide-react';
import { SourceTag, VerificationIndicator } from '../components/SeverityLabel.tsx';
import { useMission } from '../context/MissionContext.tsx';
import { evaluateAccuracy } from '../lib/haversine.ts';
import { runMonteCarloSensitivity } from '../lib/monteCarlo.ts';
import { SAMPLE_TEMPLATES, parseGroundTruthCsv } from '../lib/parsers.ts';

function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], { type: 'text/csv' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AccuracyLabPage() {
  const { detections, groundTruth, setGroundTruth, telemetry, intrinsics, loadDemoScenario } =
    useMission();

  const [uploadError, setUploadError] = useState<string | null>(null);
  const [gnssSigmaM, setGnssSigmaM] = useState(2.5);
  const [altitudeSigmaM, setAltitudeSigmaM] = useState(1.8);
  const [angleSigmaDeg, setAngleSigmaDeg] = useState(1.2);
  const [trials, setTrials] = useState(250);
  const [mcSeed, setMcSeed] = useState(1);

  const evalResult = useMemo(
    () => evaluateAccuracy(detections, groundTruth, 10),
    [detections, groundTruth],
  );

  const monteCarlo = useMemo(() => {
    void mcSeed;
    if (telemetry.length === 0 || !intrinsics) return null;
    return runMonteCarloSensitivity({
      telemetry: telemetry[0],
      intrinsics,
      frameWidth: 1280,
      frameHeight: 720,
      pixelX: 640,
      pixelY: 360,
      gnssSigmaM,
      altitudeSigmaM,
      angleSigmaDeg,
      trials,
    });
  }, [telemetry, intrinsics, gnssSigmaM, altitudeSigmaM, angleSigmaDeg, trials, mcSeed]);

  const handleGroundTruthUpload = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = parseGroundTruthCsv(text);
    if (res.error) {
      setUploadError(res.error);
      return;
    }
    setUploadError(null);
    setGroundTruth(res.points);
  };

  return (
    <div className="space-y-6">
      <div className="atlas-panel-elevated atlas-header-contours px-5 py-5 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
            08 Verify · Haversine Residual &amp; Sensitivity Audit
          </span>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
            Verify Map Location Accuracy
          </h1>
          <p className="text-sm text-[var(--atlas-muted)] max-w-2xl">
            Compare georeferenced coordinates against ground-truth survey markers (PASS target: mean
            error ≤ 10.0 m) and test sensor noise sensitivity.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() =>
              downloadCsv('ground_truth_template.csv', SAMPLE_TEMPLATES.groundTruthCsv)
            }
            className="atlas-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold min-h-[40px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Template CSV</span>
          </button>

          <label className="atlas-btn-primary inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
            <Upload className="h-4 w-4" aria-hidden="true" />
            <span>Upload Ground Truth CSV</span>
            <input
              type="file"
              accept=".csv"
              className="sr-only"
              onChange={(e) => void handleGroundTruthUpload(e)}
            />
          </label>
        </div>
      </div>

      {uploadError && (
        <div
          role="alert"
          className="rounded-[3px] border border-[var(--atlas-critical)] bg-[var(--atlas-critical-wash)] px-4 py-3 text-sm text-[var(--atlas-ink)]"
        >
          {uploadError}
        </div>
      )}

      {/* Ruled Accuracy Metrics Ledger */}
      <section
        aria-label="Georeferencing accuracy metrics"
        className="atlas-panel-elevated grid grid-cols-2 lg:grid-cols-6 divide-y sm:divide-y-0 sm:divide-x divide-[var(--atlas-rule)]"
      >
        <div className="p-4">
          <p className="font-mono text-[11px] uppercase text-[var(--atlas-muted)]">
            Target (≤ 10 m)
          </p>
          <div className="mt-1.5">
            <VerificationIndicator
              passed={evalResult.matchedCount > 0 && evalResult.passed}
              passText="PASS"
              failText={evalResult.matchedCount === 0 ? 'NO DATA' : 'FAIL'}
            />
          </div>
        </div>
        <div className="p-4">
          <p className="font-mono text-[11px] uppercase text-[var(--atlas-muted)]">Matched</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--atlas-ink)]">
            {evalResult.matchedCount}
          </p>
        </div>
        <div className="p-4">
          <p className="font-mono text-[11px] uppercase text-[var(--atlas-muted)]">Mean Error</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--atlas-ink)]">
            {evalResult.meanErrorM.toFixed(2)} m
          </p>
        </div>
        <div className="p-4">
          <p className="font-mono text-[11px] uppercase text-[var(--atlas-muted)]">Median Error</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--atlas-ink)]">
            {evalResult.medianErrorM.toFixed(2)} m
          </p>
        </div>
        <div className="p-4">
          <p className="font-mono text-[11px] uppercase text-[var(--atlas-muted)]">RMSE</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--atlas-ink)]">
            {evalResult.rmseM.toFixed(2)} m
          </p>
        </div>
        <div className="p-4">
          <p className="font-mono text-[11px] uppercase text-[var(--atlas-muted)]">95th Pct.</p>
          <p className="mt-1 text-lg font-bold font-mono tabular-nums text-[var(--atlas-ink)]">
            {evalResult.p95ErrorM.toFixed(2)} m
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6 items-start">
        {/* Per-Record Ground Truth Comparison */}
        <section className="atlas-panel overflow-hidden">
          <div className="px-5 py-4 border-b border-[var(--atlas-rule)] flex items-center justify-between">
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">
              Matched Haversine Residuals
            </h2>
            <SourceTag source="COMPUTED" />
          </div>
          {evalResult.records.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-[var(--atlas-muted)]">
                No matched ground truth records yet.
              </p>
              <button
                type="button"
                onClick={() => void loadDemoScenario()}
                className="atlas-btn-primary px-4 py-2 text-xs font-semibold min-h-[38px]"
              >
                Load Demo Scenario
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--atlas-rule)] text-[var(--atlas-muted)] font-mono">
                  <tr>
                    <th className="py-2.5 px-4">ID</th>
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4 text-right">Predicted</th>
                    <th className="py-2.5 px-4 text-right">Ground Truth</th>
                    <th className="py-2.5 px-4 text-right">Error (m)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--atlas-rule)] font-mono tabular-nums">
                  {evalResult.records.map((rec) => (
                    <tr key={rec.id}>
                      <td className="py-2.5 px-4">{rec.id}</td>
                      <td className="py-2.5 px-4 font-sans">{rec.className}</td>
                      <td className="py-2.5 px-4 text-right">
                        {rec.predLat.toFixed(5)}, {rec.predLon.toFixed(5)}
                      </td>
                      <td className="py-2.5 px-4 text-right">
                        {rec.trueLat.toFixed(5)}, {rec.trueLon.toFixed(5)}
                      </td>
                      <td className="py-2.5 px-4 text-right font-bold text-[var(--atlas-teal)]">
                        {rec.errorM.toFixed(2)} m
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Monte Carlo Sensitivity Test */}
        <section className="atlas-panel p-5 space-y-4">
          <div className="flex items-center justify-between gap-2 pb-3 border-b border-[var(--atlas-rule)]">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-[var(--atlas-high)]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--atlas-ink)]">
                Monte Carlo Sensitivity Test
              </h2>
            </div>
            <SourceTag source="SIMULATED SAMPLE" />
          </div>

          <p className="text-xs text-[var(--atlas-high)] font-medium">
            Notice: Synthetic perturbation study — not field survey accuracy. Evaluates flat-ground
            ENU error propagation under sensor noise.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1">
              <div className="flex justify-between">
                <span>GNSS Horizontal σ (m)</span>
                <span className="font-mono tabular-nums">{gnssSigmaM.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="10"
                step="0.2"
                value={gnssSigmaM}
                onChange={(e) => setGnssSigmaM(Number(e.target.value))}
                className="w-full"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Altitude AGL σ (m)</span>
                <span className="font-mono tabular-nums">{altitudeSigmaM.toFixed(1)} m</span>
              </div>
              <input
                type="range"
                min="0.2"
                max="10"
                step="0.2"
                value={altitudeSigmaM}
                onChange={(e) => setAltitudeSigmaM(Number(e.target.value))}
                className="w-full"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Yaw / Pitch / Roll σ (°)</span>
                <span className="font-mono tabular-nums">{angleSigmaDeg.toFixed(1)}°</span>
              </div>
              <input
                type="range"
                min="0.1"
                max="5"
                step="0.1"
                value={angleSigmaDeg}
                onChange={(e) => setAngleSigmaDeg(Number(e.target.value))}
                className="w-full"
              />
            </label>

            <label className="space-y-1">
              <div className="flex justify-between">
                <span>Monte Carlo Trials</span>
                <span className="font-mono tabular-nums">{trials}</span>
              </div>
              <input
                type="range"
                min="50"
                max="1000"
                step="50"
                value={trials}
                onChange={(e) => setTrials(Number(e.target.value))}
                className="w-full"
              />
            </label>
          </div>

          <button
            type="button"
            onClick={() => setMcSeed((s) => s + 1)}
            disabled={!monteCarlo}
            className="atlas-btn-secondary px-4 py-2 text-xs font-semibold disabled:opacity-40 min-h-[38px]"
          >
            Re-run Simulation
          </button>

          {monteCarlo && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-3 border-t border-[var(--atlas-rule)] text-xs font-mono tabular-nums">
              <div>
                <p className="text-[var(--atlas-muted)] font-sans">Sim Mean</p>
                <p className="text-base font-bold text-[var(--atlas-ink)]">
                  {monteCarlo.meanErrorM} m
                </p>
              </div>
              <div>
                <p className="text-[var(--atlas-muted)] font-sans">Sim Median</p>
                <p className="text-base font-bold text-[var(--atlas-ink)]">
                  {monteCarlo.medianErrorM} m
                </p>
              </div>
              <div>
                <p className="text-[var(--atlas-muted)] font-sans">Sim P95</p>
                <p className="text-base font-bold text-[var(--atlas-ink)]">
                  {monteCarlo.p95ErrorM} m
                </p>
              </div>
              <div>
                <p className="text-[var(--atlas-muted)] font-sans">≤ 10 m Rate</p>
                <p className="text-base font-bold text-[var(--atlas-safe)]">
                  {monteCarlo.within10mPct}%
                </p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
