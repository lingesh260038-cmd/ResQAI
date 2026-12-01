import React, {useMemo, useState} from 'react';
import {Activity, Download, Upload} from 'lucide-react';
import {SourceTag, VerificationIndicator} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';
import {evaluateAccuracy} from '../lib/haversine.ts';
import {runMonteCarloSensitivity} from '../lib/monteCarlo.ts';
import {SAMPLE_TEMPLATES, parseGroundTruthCsv} from '../lib/parsers.ts';

function downloadCsv(filename: string, content: string) {
  const blob = new Blob([content], {type: 'text/csv'});
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function AccuracyLabPage() {
  const {detections, groundTruth, setGroundTruth, telemetry, intrinsics, loadDemoScenario} =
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
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Georeferencing Accuracy Lab</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Evaluate georeferenced predictions against ground truth coordinates (PASS target: mean Haversine error ≤ 10.0 m) plus Monte Carlo sensitivity simulation.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => downloadCsv('ground_truth_template.csv', SAMPLE_TEMPLATES.groundTruthCsv)}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 min-h-[40px]"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Template CSV</span>
          </button>

          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 cursor-pointer min-h-[40px]">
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
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/60 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {uploadError}
        </div>
      )}

      {/* Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-6 gap-4">
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Target (≤ 10 m)</p>
          <div className="mt-2">
            <VerificationIndicator
              passed={evalResult.matchedCount > 0 && evalResult.passed}
              passText="PASS"
              failText={evalResult.matchedCount === 0 ? 'NO DATA' : 'FAIL'}
            />
          </div>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Matched Records</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">{evalResult.matchedCount}</p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Mean Error</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">
            {evalResult.meanErrorM.toFixed(2)} m
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">Median Error</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">
            {evalResult.medianErrorM.toFixed(2)} m
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">RMSE</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">
            {evalResult.rmseM.toFixed(2)} m
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4">
          <p className="text-xs text-slate-500 dark:text-slate-400">95th Percentile</p>
          <p className="mt-1 text-xl font-bold font-mono tabular-nums">
            {evalResult.p95ErrorM.toFixed(2)} m
          </p>
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
        {/* Per-Record Ground Truth Comparison */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
            <h2 className="text-base font-semibold">Matched Haversine Residuals</h2>
            <SourceTag source="COMPUTED" />
          </div>
          {evalResult.records.length === 0 ? (
            <div className="p-8 text-center space-y-3">
              <p className="text-sm text-slate-500">No matched ground truth records yet.</p>
              <button
                type="button"
                onClick={() => void loadDemoScenario()}
                className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white min-h-[38px]"
              >
                Load Demo Scenario
              </button>
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
                  <tr>
                    <th className="py-2.5 px-4">ID</th>
                    <th className="py-2.5 px-4">Class</th>
                    <th className="py-2.5 px-4 text-right">Predicted</th>
                    <th className="py-2.5 px-4 text-right">Ground Truth</th>
                    <th className="py-2.5 px-4 text-right">Error (m)</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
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
                      <td className="py-2.5 px-4 text-right font-bold">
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
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Activity className="h-4 w-4 text-amber-500" aria-hidden="true" />
              <h2 className="text-base font-semibold">Monte Carlo Sensitivity Test</h2>
            </div>
            <SourceTag source="SIMULATED SAMPLE" />
          </div>

          <p className="text-xs text-amber-800 dark:text-amber-300">
            Notice: Synthetic perturbation study — not field survey accuracy. Evaluates flat-ground ENU error propagation under sensor noise.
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
            className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[38px]"
          >
            Re-run Simulation
          </button>

          {monteCarlo && (
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2 border-t border-slate-200 dark:border-slate-800 text-xs font-mono tabular-nums">
              <div>
                <p className="text-slate-500 dark:text-slate-400 font-sans">Sim Mean</p>
                <p className="text-base font-bold">{monteCarlo.meanErrorM} m</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400 font-sans">Sim Median</p>
                <p className="text-base font-bold">{monteCarlo.medianErrorM} m</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400 font-sans">Sim P95</p>
                <p className="text-base font-bold">{monteCarlo.p95ErrorM} m</p>
              </div>
              <div>
                <p className="text-slate-500 dark:text-slate-400 font-sans">≤ 10 m Rate</p>
                <p className="text-base font-bold">{monteCarlo.within10mPct}%</p>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
