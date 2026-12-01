import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {AlertTriangle, Crosshair, GitCompare, RotateCcw, Sparkles} from 'lucide-react';
import {SourceTag} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';
import {
  IDENTITY_AFFINE,
  solveAffineFromThreePoints,
  type AffineMatrix,
  type ChangeTileGridResult,
  type Point2D,
} from '../lib/changeDetection.ts';
import type {ChangeRegion} from '../../shared/types.ts';

async function loadImageToCanvasBuffer(
  url: string,
  targetW = 480,
  targetH = 312,
): Promise<{canvas: HTMLCanvasElement; buffer: ArrayBuffer}> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = targetW;
      canvas.height = targetH;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Canvas context unavailable'));
        return;
      }
      ctx.drawImage(img, 0, 0, targetW, targetH);
      const imageData = ctx.getImageData(0, 0, targetW, targetH);
      resolve({canvas, buffer: imageData.data.buffer.slice(0)});
    };
    img.onerror = () => reject(new Error('Failed to render image into canvas'));
    img.src = url;
  });
}

function cropRegionAsJpeg(
  canvas: HTMLCanvasElement,
  bbox: [number, number, number, number],
): string {
  const [ymin, xmin, ymax, xmax] = bbox;
  const sx = Math.max(0, Math.floor((xmin / 1000) * canvas.width));
  const sy = Math.max(0, Math.floor((ymin / 1000) * canvas.height));
  const sw = Math.max(24, Math.ceil(((xmax - xmin) / 1000) * canvas.width));
  const sh = Math.max(24, Math.ceil(((ymax - ymin) / 1000) * canvas.height));

  const out = document.createElement('canvas');
  out.width = Math.min(256, sw);
  out.height = Math.min(256, sh);
  const ctx = out.getContext('2d');
  if (ctx) {
    ctx.drawImage(canvas, sx, sy, sw, sh, 0, 0, out.width, out.height);
  }
  return out.toDataURL('image/jpeg', 0.85);
}

export default function ChangeDetectionPage() {
  const {
    beforeImageUrl,
    afterImageUrl,
    gsdMetersPerPixel,
    changeRegions,
    setChangeRegions,
    lowConnectivity,
    loadDemoScenario,
  } = useMission();

  const workerRef = useRef<Worker | null>(null);
  const beforeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const afterCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const [swipePct, setSwipePct] = useState(50);
  const [sensitivity, setSensitivity] = useState(0.55);
  const [debouncedSens, setDebouncedSens] = useState(0.55);
  const [minAreaPx, setMinAreaPx] = useState(512);
  const [showHeatmap, setShowHeatmap] = useState(true);
  const [zoomLevel, setZoomLevel] = useState(1);

  const [alignMode, setAlignMode] = useState(false);
  const [beforePts, setBeforePts] = useState<Point2D[]>([]);
  const [afterPts, setAfterPts] = useState<Point2D[]>([]);
  const [affine, setAffine] = useState<AffineMatrix>(IDENTITY_AFFINE);

  const [gridResult, setGridResult] = useState<ChangeTileGridResult | null>(null);
  const [computing, setComputing] = useState(false);
  const [classifying, setClassifying] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSens(sensitivity), 180);
    return () => clearTimeout(t);
  }, [sensitivity]);

  useEffect(() => {
    workerRef.current = new Worker(
      new URL('../workers/changeDetection.worker.ts', import.meta.url),
      {type: 'module'},
    );
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (beforePts.length === 3 && afterPts.length === 3) {
      const solved = solveAffineFromThreePoints(
        [beforePts[0], beforePts[1], beforePts[2]],
        [afterPts[0], afterPts[1], afterPts[2]],
      );
      setAffine(solved);
    }
  }, [beforePts, afterPts]);

  const runChangeWorker = useCallback(async () => {
    if (!beforeImageUrl || !afterImageUrl || !workerRef.current) return;
    setComputing(true);
    setErrorText(null);
    try {
      const targetW = 480;
      const targetH = 312;
      const [bData, aData] = await Promise.all([
        loadImageToCanvasBuffer(beforeImageUrl, targetW, targetH),
        loadImageToCanvasBuffer(afterImageUrl, targetW, targetH),
      ]);
      beforeCanvasRef.current = bData.canvas;
      afterCanvasRef.current = aData.canvas;

      const worker = workerRef.current;
      const result = await new Promise<ChangeTileGridResult>((resolve) => {
        worker.onmessage = (ev: MessageEvent<ChangeTileGridResult>) => resolve(ev.data);
        worker.postMessage(
          {
            beforeBuffer: bData.buffer,
            afterBuffer: aData.buffer,
            width: targetW,
            height: targetH,
            sensitivity: debouncedSens,
            minAreaPixels: minAreaPx,
            gsdMetersPerPixel,
            affine,
          },
          [bData.buffer, aData.buffer],
        );
      });

      setGridResult(result);
      const mappedRegions: ChangeRegion[] = result.regions.map((reg) => ({
        id: reg.id,
        bbox: reg.bbox,
        pixelCount: reg.pixelCount,
        areaSqM: reg.areaSqM,
        meanDiff: reg.meanDiff,
        severity: reg.severity,
        classification:
          reg.severity === 'high'
            ? 'Major surface/water change (pending Gemini label)'
            : 'Moderate texture change (pending Gemini label)',
        reason: `Normalized tile delta ${reg.meanDiff} across ${reg.pixelCount} px`,
        lat: 13.0145 - ((reg.bbox[0] + reg.bbox[2]) / 2 / 1000 - 0.5) * 0.008,
        lon: 80.233 + ((reg.bbox[1] + reg.bbox[3]) / 2 / 1000 - 0.5) * 0.012,
        source: 'COMPUTED',
      }));
      setChangeRegions(mappedRegions);
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Change detection worker failed.');
    } finally {
      setComputing(false);
    }
  }, [
    beforeImageUrl,
    afterImageUrl,
    debouncedSens,
    minAreaPx,
    gsdMetersPerPixel,
    affine,
    setChangeRegions,
  ]);

  useEffect(() => {
    if (beforeImageUrl && afterImageUrl) {
      void runChangeWorker();
    }
  }, [beforeImageUrl, afterImageUrl, runChangeWorker]);

  const handleClassifyTopCrops = async () => {
    if (
      changeRegions.length === 0 ||
      !beforeCanvasRef.current ||
      !afterCanvasRef.current
    ) {
      return;
    }

    setClassifying(true);
    setErrorText(null);
    try {
      const topCrops = changeRegions.slice(0, 3).map((reg) => ({
        id: reg.id,
        beforeBase64: cropRegionAsJpeg(beforeCanvasRef.current!, reg.bbox),
        afterBase64: cropRegionAsJpeg(afterCanvasRef.current!, reg.bbox),
        mimeType: 'image/jpeg' as const,
        areaSqM: reg.areaSqM,
        meanDiff: reg.meanDiff,
      }));

      const resp = await fetch('/api/change/classify', {
        method: 'POST',
        headers: {'Content-Type': 'application/json'},
        body: JSON.stringify({crops: topCrops, lowConnectivity}),
      });
      const body = (await resp.json()) as {
        classifications?: Array<{
          id: string;
          classification: string;
          severity: 'low' | 'moderate' | 'high';
          reason: string;
        }>;
        source?: 'LIVE AI' | 'COMPUTED';
        error?: string;
      };
      if (!resp.ok || !body.classifications) {
        throw new Error(body.error || 'Failed to classify change regions.');
      }

      const classMap = new Map(body.classifications.map((c) => [c.id, c]));
      setChangeRegions((prev) =>
        prev.map((reg) => {
          const match = classMap.get(reg.id);
          return match
            ? {
                ...reg,
                classification: match.classification,
                severity: match.severity,
                reason: match.reason,
                source: body.source ?? 'LIVE AI',
              }
            : reg;
        }),
      );
    } catch (err) {
      setErrorText(err instanceof Error ? err.message : 'Unable to classify change crops.');
    } finally {
      setClassifying(false);
    }
  };

  const handlePointClick = (target: 'before' | 'after', ev: React.MouseEvent<HTMLDivElement>) => {
    if (!alignMode) return;
    const rect = ev.currentTarget.getBoundingClientRect();
    const x = ((ev.clientX - rect.left) / rect.width) * 480;
    const y = ((ev.clientY - rect.top) / rect.height) * 312;
    if (target === 'before' && beforePts.length < 3) {
      setBeforePts((prev) => [...prev, {x, y}]);
    } else if (target === 'after' && afterPts.length < 3) {
      setAfterPts((prev) => [...prev, {x, y}]);
    }
  };

  const heatmapRects = useMemo(() => {
    if (!gridResult || !showHeatmap) return [];
    const rects: Array<{x: number; y: number; w: number; h: number; opacity: number}> = [];
    const wPct = (gridResult.tileSize / gridResult.width) * 1000;
    const hPct = (gridResult.tileSize / gridResult.height) * 1000;
    for (let r = 0; r < gridResult.rows; r++) {
      for (let c = 0; c < gridResult.cols; c++) {
        const val = gridResult.heatmapValues[r * gridResult.cols + c];
        if (val > 0.22) {
          rects.push({
            x: c * wPct,
            y: r * hPct,
            w: wPct,
            h: hPct,
            opacity: Math.min(0.65, val * 0.7),
          });
        }
      }
    }
    return rects;
  }, [gridResult, showHeatmap]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Multi-Temporal Change Detection</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Web Worker pipeline: resize, 3-point affine registration, brightness normalization, tile color/structural delta, noise filtering, connected regions, and Gemini crop classification.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAlignMode((v) => !v)}
            aria-pressed={alignMode}
            className={`inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold rounded-lg border min-h-[40px] ${
              alignMode
                ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            <Crosshair className="h-4 w-4" aria-hidden="true" />
            <span>{alignMode ? 'Exit 3-Point Align' : '3-Point Affine Align'}</span>
          </button>

          <button
            type="button"
            onClick={() => {
              setBeforePts([]);
              setAfterPts([]);
              setAffine(IDENTITY_AFFINE);
            }}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 min-h-[40px]"
          >
            <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reset Alignment</span>
          </button>

          <button
            type="button"
            onClick={() => void handleClassifyTopCrops()}
            disabled={classifying || changeRegions.length === 0}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 min-h-[40px]"
          >
            <Sparkles className="h-4 w-4" aria-hidden="true" />
            <span>{classifying ? 'Classifying...' : 'Classify Top Crops with Gemini'}</span>
          </button>
        </div>
      </div>

      {/* Explicit Limitation Notice */}
      <div
        role="note"
        className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-3 text-xs text-amber-900 dark:text-amber-200 flex items-start gap-2"
      >
        <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
        <span>
          Limitation: Changes smaller than a few pixels, or caused by image misalignment, cloud/building shadows, or seasonal vegetation shifts, cannot be reliably judged from automated tile differences alone.
        </span>
      </div>

      {errorText && (
        <div role="alert" className="rounded-lg border border-red-300 bg-red-50 dark:bg-red-950/50 px-4 py-3 text-sm text-red-800 dark:text-red-200">
          {errorText}
        </div>
      )}

      {!beforeImageUrl || !afterImageUrl ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <GitCompare className="h-8 w-8 mx-auto text-slate-400" aria-hidden="true" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Load the demo flood scenario or upload Before and After images in Data Intake to run change detection.
          </p>
          <button
            type="button"
            onClick={() => void loadDemoScenario()}
            className="px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 min-h-[40px]"
          >
            Load Demo Scenario
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6">
          {/* Swipe / Alignment Viewport */}
          <section className="xl:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
            {alignMode ? (
              <div className="space-y-2">
                <p className="text-xs font-medium text-sky-700 dark:text-sky-300">
                  Click 3 matching landmarks on Before ({beforePts.length}/3) and After ({afterPts.length}/3) to compute the affine registration transform.
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div
                    className="relative cursor-crosshair border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden"
                    onClick={(e) => handlePointClick('before', e)}
                  >
                    <img src={beforeImageUrl} alt="Before landmark picker" className="w-full h-auto block" />
                    {beforePts.map((pt, idx) => (
                      <span
                        key={idx}
                        style={{left: `${(pt.x / 480) * 100}%`, top: `${(pt.y / 312) * 100}%`}}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-emerald-500 text-white text-[10px] font-bold flex items-center justify-center border border-white"
                      >
                        {idx + 1}
                      </span>
                    ))}
                  </div>
                  <div
                    className="relative cursor-crosshair border border-slate-300 dark:border-slate-700 rounded-lg overflow-hidden"
                    onClick={(e) => handlePointClick('after', e)}
                  >
                    <img src={afterImageUrl} alt="After landmark picker" className="w-full h-auto block" />
                    {afterPts.map((pt, idx) => (
                      <span
                        key={idx}
                        style={{left: `${(pt.x / 480) * 100}%`, top: `${(pt.y / 312) * 100}%`}}
                        className="absolute -translate-x-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center border border-white"
                      >
                        {idx + 1}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ) : (
              <div className="overflow-auto rounded-lg border border-slate-200 dark:border-slate-800">
                <div
                  className="relative w-full origin-top-left transition-transform"
                  style={{transform: `scale(${zoomLevel})`, width: `${100 / 1}%`}}
                >
                  <img src={afterImageUrl} alt="After-disaster imagery" className="w-full h-auto block" />
                  <div
                    className="absolute inset-0 overflow-hidden"
                    style={{clipPath: `inset(0 ${100 - swipePct}% 0 0)`}}
                  >
                    <img src={beforeImageUrl} alt="Before-disaster baseline imagery" className="w-full h-auto block" />
                  </div>

                  {/* Heatmap & Bounding Boxes */}
                  <svg
                    viewBox="0 0 1000 1000"
                    preserveAspectRatio="none"
                    className="absolute inset-0 w-full h-full pointer-events-none"
                    aria-hidden="true"
                  >
                    {heatmapRects.map((hr, idx) => (
                      <rect
                        key={idx}
                        x={hr.x}
                        y={hr.y}
                        width={hr.w}
                        height={hr.h}
                        fill="#f97316"
                        fillOpacity={hr.opacity}
                      />
                    ))}
                    {changeRegions.map((reg) => {
                      const [ymin, xmin, ymax, xmax] = reg.bbox;
                      return (
                        <g key={reg.id}>
                          <rect
                            x={xmin}
                            y={ymin}
                            width={Math.max(4, xmax - xmin)}
                            height={Math.max(4, ymax - ymin)}
                            fill="none"
                            stroke="#fde047"
                            strokeWidth={4}
                          />
                          <text
                            x={xmin + 4}
                            y={Math.max(16, ymin + 18)}
                            fill="#fde047"
                            fontSize="16"
                            fontWeight="bold"
                            fontFamily="monospace"
                          >
                            {reg.id}
                          </text>
                        </g>
                      );
                    })}
                  </svg>

                  {/* Swipe Divider Line */}
                  <div
                    className="absolute top-0 bottom-0 w-0.5 bg-white shadow"
                    style={{left: `${swipePct}%`}}
                    aria-hidden="true"
                  />
                </div>
              </div>
            )}

            <div className="space-y-1">
              <label htmlFor="change-swipe-slider" className="flex justify-between text-xs font-medium">
                <span>Before / After Swipe Comparison</span>
                <span className="font-mono tabular-nums">{swipePct}% Before / {100 - swipePct}% After</span>
              </label>
              <input
                id="change-swipe-slider"
                type="range"
                min="0"
                max="100"
                value={swipePct}
                onChange={(e) => setSwipePct(Number(e.target.value))}
                className="w-full"
              />
            </div>
          </section>

          {/* Controls */}
          <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
            <h2 className="text-base font-semibold">Worker &amp; Filter Controls</h2>

            <div className="space-y-1.5">
              <label htmlFor="chg-sens" className="flex justify-between text-xs font-medium">
                <span>Sensitivity</span>
                <span className="font-mono tabular-nums">{(sensitivity * 100).toFixed(0)}%</span>
              </label>
              <input
                id="chg-sens"
                type="range"
                min="0.1"
                max="0.95"
                step="0.05"
                value={sensitivity}
                onChange={(e) => setSensitivity(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chg-min-area" className="flex justify-between text-xs font-medium">
                <span>Minimum Region Area</span>
                <span className="font-mono tabular-nums">{minAreaPx} px²</span>
              </label>
              <input
                id="chg-min-area"
                type="range"
                min="256"
                max="8192"
                step="256"
                value={minAreaPx}
                onChange={(e) => setMinAreaPx(Number(e.target.value))}
                className="w-full"
              />
            </div>

            <div className="space-y-1.5">
              <label htmlFor="chg-zoom" className="block text-xs font-medium">
                Viewport Zoom
              </label>
              <select
                id="chg-zoom"
                value={zoomLevel}
                onChange={(e) => setZoomLevel(Number(e.target.value))}
                className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-xs min-h-[40px]"
              >
                <option value={1}>1.0x Fit</option>
                <option value={1.5}>1.5x Zoom</option>
                <option value={2}>2.0x Zoom</option>
              </select>
            </div>

            <label className="flex items-center gap-2 text-xs font-medium">
              <input
                type="checkbox"
                checked={showHeatmap}
                onChange={(e) => setShowHeatmap(e.target.checked)}
                className="h-4 w-4"
              />
              <span>Show Tile Intensity Heatmap</span>
            </label>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
              <p>GSD: {gsdMetersPerPixel ? `${gsdMetersPerPixel} m/px` : 'Unknown (m² disabled)'}</p>
              <p>Status: {computing ? 'Worker processing...' : `${changeRegions.length} regions clustered`}</p>
            </div>
          </section>
        </div>
      )}

      {/* Regions Table */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Clustered Change Regions ({changeRegions.length})</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Classification</th>
                <th className="py-2.5 px-4">Severity</th>
                <th className="py-2.5 px-4 text-right">Area (px²)</th>
                <th className="py-2.5 px-4 text-right">Area (m²)</th>
                <th className="py-2.5 px-4">Reason</th>
                <th className="py-2.5 px-4">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
              {changeRegions.map((reg) => (
                <tr key={reg.id}>
                  <td className="py-2.5 px-4 font-mono">{reg.id}</td>
                  <td className="py-2.5 px-4 font-medium">{reg.classification}</td>
                  <td className="py-2.5 px-4 font-semibold uppercase">{reg.severity}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">{reg.pixelCount}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {reg.areaSqM !== null ? reg.areaSqM.toFixed(1) : 'Unknown GSD'}
                  </td>
                  <td className="py-2.5 px-4 text-slate-600 dark:text-slate-300">{reg.reason}</td>
                  <td className="py-2.5 px-4">
                    <SourceTag source={reg.source} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
