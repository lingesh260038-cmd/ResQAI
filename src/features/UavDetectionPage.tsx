import {useCallback, useEffect, useRef, useState} from 'react';
import {Cpu, Download, Pause, Play, RefreshCw, Video} from 'lucide-react';
import {SourceTag} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';
import {georeferencePixel, getDetectionAnchorPixel} from '../lib/georeference.ts';
import {IoUTracker} from '../lib/iouTracker.ts';
import {interpolateTelemetry} from '../lib/telemetry.ts';
import type {DetectionRecord, NormalizedBox} from '../../shared/types.ts';

const EFFICIENTDET_MODEL_URL =
  'https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite';

interface DetectorHandle {
  detectForVideo: (
    video: HTMLVideoElement,
    timestampMs: number,
  ) => {
    detections: Array<{
      boundingBox?: {originX: number; originY: number; width: number; height: number};
      categories: Array<{categoryName?: string; score?: number}>;
    }>;
  };
  close: () => void;
}

export default function UavDetectionPage() {
  const {
    uavVideoUrl,
    detections,
    setDetections,
    telemetry,
    intrinsics,
    seekVideoTimeSec,
    clearSeekVideoTime,
    loadDemoScenario,
  } = useMission();

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const detectorRef = useRef<DetectorHandle | null>(null);
  const trackerRef = useRef(new IoUTracker(0.3, 18));
  const isBusyRef = useRef(false);
  const rafRef = useRef<number | null>(null);
  const lastSampleTimeRef = useRef<number>(0);

  const [modelState, setModelState] = useState<'idle' | 'loading' | 'ready' | 'error'>('idle');
  const [delegateUsed, setDelegateUsed] = useState<'GPU' | 'CPU' | 'None'>('None');
  const [modelMessage, setModelMessage] = useState<string>(
    'Click "Load MediaPipe Detector" to initialize on-device EfficientDet-Lite0 (WASM served locally).',
  );
  const [liveDetectEnabled, setLiveDetectEnabled] = useState<boolean>(false);
  const [classFilter, setClassFilter] = useState<string>('all');
  const [confidenceThreshold, setConfidenceThreshold] = useState<number>(0.35);
  const [sampleIntervalMs, setSampleIntervalMs] = useState<number>(200);
  const [fpsReadout, setFpsReadout] = useState<number>(0);
  const [latencyReadoutMs, setLatencyReadoutMs] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [isExporting, setIsExporting] = useState<boolean>(false);

  const initMediaPipe = useCallback(async () => {
    if (detectorRef.current || modelState === 'loading') return;
    setModelState('loading');
    setModelMessage('Loading @mediapipe/tasks-vision WASM and EfficientDet-Lite0...');
    try {
      const vision = await import('@mediapipe/tasks-vision');
      const fileset = await vision.FilesetResolver.forVisionTasks('/mediapipe/wasm');
      let detector: DetectorHandle | null = null;
      let chosenDelegate: 'GPU' | 'CPU' = 'GPU';

      try {
        detector = (await vision.ObjectDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: EFFICIENTDET_MODEL_URL,
            delegate: 'GPU',
          },
          runningMode: 'VIDEO',
          scoreThreshold: 0.25,
          maxResults: 15,
        })) as unknown as DetectorHandle;
      } catch {
        chosenDelegate = 'CPU';
        detector = (await vision.ObjectDetector.createFromOptions(fileset, {
          baseOptions: {
            modelAssetPath: EFFICIENTDET_MODEL_URL,
            delegate: 'CPU',
          },
          runningMode: 'VIDEO',
          scoreThreshold: 0.25,
          maxResults: 15,
        })) as unknown as DetectorHandle;
      }

      detectorRef.current = detector;
      setDelegateUsed(chosenDelegate);
      setModelState('ready');
      setLiveDetectEnabled(true);
      setModelMessage(`MediaPipe ObjectDetector active on ${chosenDelegate} (browser edge processing).`);
    } catch (err) {
      setModelState('error');
      setModelMessage(
        err instanceof Error
          ? `Could not initialize MediaPipe in this environment (${err.message}). Existing detections remain inspectable.`
          : 'Could not initialize MediaPipe detector.',
      );
    }
  }, [modelState]);

  useEffect(() => {
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
      if (detectorRef.current) {
        detectorRef.current.close();
        detectorRef.current = null;
      }
    };
  }, []);

  // Seek video when jumped from Live Map
  useEffect(() => {
    if (seekVideoTimeSec !== null && videoRef.current) {
      videoRef.current.currentTime = seekVideoTimeSec;
      clearSeekVideoTime();
    }
  }, [seekVideoTimeSec, clearSeekVideoTime]);

  const drawOverlay = useCallback(
    (currentTimeSec: number) => {
      const video = videoRef.current;
      const canvas = canvasRef.current;
      if (!video || !canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      const w = video.videoWidth || 640;
      const h = video.videoHeight || 360;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }

      ctx.clearRect(0, 0, w, h);
      if (video.readyState >= 2) {
        ctx.drawImage(video, 0, 0, w, h);
      }

      // Draw active detections near current timestamp (or all if paused at t=0)
      const activeDets = detections.filter((d) => {
        if (d.confidence < confidenceThreshold) return false;
        if (classFilter !== 'all' && d.className !== classFilter) return false;
        return Math.abs(d.timestampSec - currentTimeSec) <= 1.25;
      });

      for (const det of activeDets) {
        const [ymin, xmin, ymax, xmax] = det.bbox;
        const x = (xmin / 1000) * w;
        const y = (ymin / 1000) * h;
        const bw = ((xmax - xmin) / 1000) * w;
        const bh = ((ymax - ymin) / 1000) * h;

        const color =
          det.className === 'person'
            ? '#ef4444'
            : det.className === 'boat'
              ? '#f59e0b'
              : '#0ea5e9';

        ctx.strokeStyle = color;
        ctx.lineWidth = 2.5;
        ctx.strokeRect(x, y, bw, bh);

        const label = `${det.trackId} ${det.className} ${(det.confidence * 100).toFixed(0)}%`;
        ctx.font = 'bold 12px monospace';
        const tw = ctx.measureText(label).width + 10;
        ctx.fillStyle = color;
        ctx.fillRect(x, Math.max(0, y - 20), tw, 20);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(label, x + 5, Math.max(14, y - 6));
      }
    },
    [detections, confidenceThreshold, classFilter],
  );

  useEffect(() => {
    const tick = (now: number) => {
      const video = videoRef.current;
      if (video && !video.paused && !video.ended) {
        drawOverlay(video.currentTime);

        if (
          liveDetectEnabled &&
          detectorRef.current &&
          !isBusyRef.current &&
          now - lastSampleTimeRef.current >= sampleIntervalMs &&
          video.videoWidth > 0
        ) {
          isBusyRef.current = true;
          lastSampleTimeRef.current = now;
          const t0 = performance.now();
          try {
            const res = detectorRef.current.detectForVideo(video, now);
            const latency = performance.now() - t0;
            setLatencyReadoutMs(Number(latency.toFixed(1)));
            setFpsReadout(Number((1000 / Math.max(1, sampleIntervalMs)).toFixed(1)));

            const w = video.videoWidth;
            const h = video.videoHeight;
            const rawFrameDets = res.detections
              .map((d) => {
                const cat = d.categories[0];
                const box = d.boundingBox;
                if (!cat || !box || (cat.score ?? 0) < confidenceThreshold) return null;
                const ymin = Math.max(0, Math.round((box.originY / h) * 1000));
                const xmin = Math.max(0, Math.round((box.originX / w) * 1000));
                const ymax = Math.min(1000, Math.round(((box.originY + box.height) / h) * 1000));
                const xmax = Math.min(1000, Math.round(((box.originX + box.width) / w) * 1000));
                return {
                  className: cat.categoryName ?? 'object',
                  confidence: cat.score ?? 0.5,
                  bbox: [ymin, xmin, ymax, xmax] as NormalizedBox,
                };
              })
              .filter((x): x is NonNullable<typeof x> => x !== null);

            if (rawFrameDets.length > 0) {
              const frameIdx = Math.round(video.currentTime * 15);
              const tracked = trackerRef.current.update(rawFrameDets, frameIdx, video.currentTime);
              const tSample = interpolateTelemetry(telemetry, video.currentTime);

              const newRecords: DetectionRecord[] = tracked.map((tr) => {
                let lat: number | null = null;
                let lon: number | null = null;
                let uncertaintyM: number | null = null;
                let georefReason: string | undefined;

                if (tSample && intrinsics) {
                  const anchor = getDetectionAnchorPixel(tr.bbox, tSample.pitchDeg, w, h);
                  const geo = georeferencePixel({
                    pixelX: anchor.pixelX,
                    pixelY: anchor.pixelY,
                    frameWidth: w,
                    frameHeight: h,
                    telemetry: tSample,
                    intrinsics,
                  });
                  lat = geo.lat;
                  lon = geo.lon;
                  uncertaintyM = geo.uncertaintyM ? Number(geo.uncertaintyM.toFixed(2)) : null;
                  georefReason = geo.reason;
                } else {
                  georefReason = 'Missing telemetry or camera intrinsics; coordinates omitted.';
                }

                return {
                  id: `DET-${tr.trackId}-${frameIdx}`,
                  trackId: tr.trackId,
                  className: tr.className,
                  confidence: Number(tr.confidence.toFixed(3)),
                  bbox: tr.bbox,
                  frame: tr.frame,
                  timestampSec: Number(tr.timestampSec.toFixed(2)),
                  lat,
                  lon,
                  elevationM: tSample?.groundElevationM ?? null,
                  uncertaintyM,
                  source: 'ON-DEVICE',
                  georefReason,
                };
              });

              setDetections((prev) => {
                // Keep unique tracks updated rather than duplicating per-frame detections
                const map = new Map<string, DetectionRecord>();
                for (const item of prev) map.set(item.trackId, item);
                for (const nr of newRecords) map.set(nr.trackId, nr);
                return Array.from(map.values());
              });
            }
          } finally {
            isBusyRef.current = false;
          }
        }
      }
      rafRef.current = requestAnimationFrame(tick);
    };

    rafRef.current = requestAnimationFrame(tick);
    return () => {
      if (rafRef.current !== null) cancelAnimationFrame(rafRef.current);
    };
  }, [
    drawOverlay,
    liveDetectEnabled,
    sampleIntervalMs,
    confidenceThreshold,
    telemetry,
    intrinsics,
    setDetections,
  ]);

  const handleTogglePlay = () => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      void v.play();
      setIsPlaying(true);
    } else {
      v.pause();
      setIsPlaying(false);
    }
  };

  useEffect(() => {
    const v = videoRef.current;
    if (v && v.readyState >= 2 && v.paused) {
      drawOverlay(v.currentTime);
    }
  }, [drawOverlay]);

  const handleExportAnnotatedVideo = async () => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    if (!video || !canvas) return;
    if (typeof MediaRecorder === 'undefined' || typeof canvas.captureStream !== 'function') {
      setExportStatus('Annotated video export is unsupported in this browser (MediaRecorder/captureStream unavailable).');
      return;
    }

    const supportedMime = [
      'video/webm;codecs=vp9',
      'video/webm;codecs=vp8',
      'video/webm',
    ].find((m) => MediaRecorder.isTypeSupported(m));

    if (!supportedMime) {
      setExportStatus('No supported WebM MediaRecorder codec found in this browser.');
      return;
    }

    setIsExporting(true);
    setExportStatus('Recording annotated bounding-box stream...');

    const stream = canvas.captureStream(15);
    const recorder = new MediaRecorder(stream, {mimeType: supportedMime});
    const chunks: BlobPart[] = [];
    recorder.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    recorder.onstop = () => {
      stream.getTracks().forEach((t) => t.stop());
      const blob = new Blob(chunks, {type: supportedMime});
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'resqai_annotated_uav.webm';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1500);
      setIsExporting(false);
      setExportStatus('Annotated video exported as resqai_annotated_uav.webm.');
    };

    video.currentTime = 0;
    await video.play();
    setIsPlaying(true);
    recorder.start();

    const stopAfterMs = Math.min(6000, Math.max(2500, (video.duration || 4) * 1000));
    setTimeout(() => {
      if (recorder.state === 'recording') {
        recorder.stop();
      }
      video.pause();
      setIsPlaying(false);
    }, stopAfterMs);
  };

  const filteredDetections = detections.filter(
    (d) =>
      d.confidence >= confidenceThreshold &&
      (classFilter === 'all' || d.className === classFilter),
  );

  const uniqueClasses = Array.from(new Set(detections.map((d) => d.className)));

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">UAV Object Detection</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            On-device MediaPipe Tasks Vision (EfficientDet-Lite0) with IoU multi-frame tracking and ENU georeferencing. Browser edge processing (not tested on embedded GPU hardware).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void initMediaPipe()}
            disabled={modelState === 'loading' || modelState === 'ready'}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 disabled:opacity-50 min-h-[40px]"
          >
            <Cpu className="h-4 w-4" aria-hidden="true" />
            <span>
              {modelState === 'ready'
                ? `Detector Ready (${delegateUsed})`
                : modelState === 'loading'
                  ? 'Loading WASM & Model...'
                  : 'Load MediaPipe Detector'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => void handleExportAnnotatedVideo()}
            disabled={!uavVideoUrl || isExporting}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50 min-h-[40px]"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{isExporting ? 'Exporting...' : 'Export Annotated Video'}</span>
          </button>
        </div>
      </div>

      <div className="rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 px-4 py-2.5 text-xs text-slate-700 dark:text-slate-300 flex flex-wrap items-center justify-between gap-3">
        <span>{modelMessage}</span>
        <div className="flex flex-wrap items-center gap-4 font-mono tabular-nums">
          <span>
            Position Source:{' '}
            {telemetry.some((t) => t.positionSource === 'nmea_log')
              ? `NMEA Receiver Log (${telemetry.find((t) => t.navicStatus)?.navicStatus ?? 'Parsed'})`
              : telemetry.length > 0
                ? 'Mission Telemetry'
                : 'None'}
          </span>
          <span>Delegate: {delegateUsed}</span>
          <span>Sample FPS: {fpsReadout}</span>
          <span>Latency: {latencyReadoutMs} ms</span>
        </div>
      </div>

      {exportStatus && (
        <div aria-live="polite" className="text-xs text-sky-700 dark:text-sky-300">
          {exportStatus}
        </div>
      )}

      {/* Video + Controls */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        <section className="xl:col-span-2 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-4">
          {!uavVideoUrl ? (
            <div className="py-16 text-center space-y-3">
              <Video className="h-8 w-8 mx-auto text-slate-400" aria-hidden="true" />
              <p className="text-sm text-slate-600 dark:text-slate-400">
                No UAV video stream loaded. Load the simulated flood scenario or upload a video in Data Intake.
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
            <>
              <div className="relative rounded-lg overflow-hidden bg-slate-950 border border-slate-800">
                <video
                  ref={videoRef}
                  src={uavVideoUrl}
                  playsInline
                  muted
                  loop
                  onLoadedData={() => drawOverlay(0)}
                  onTimeUpdate={() => {
                    if (videoRef.current) drawOverlay(videoRef.current.currentTime);
                  }}
                  className="w-full max-h-[420px] object-contain opacity-0 pointer-events-none"
                />
                <canvas
                  ref={canvasRef}
                  aria-label="UAV video playback with bounding-box detection overlay"
                  className="absolute inset-0 w-full h-full object-contain"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleTogglePlay}
                    className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 min-h-[40px]"
                  >
                    {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    <span>{isPlaying ? 'Pause' : 'Play UAV Stream'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      trackerRef.current.reset();
                      if (videoRef.current) {
                        videoRef.current.currentTime = 0;
                        drawOverlay(0);
                      }
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 min-h-[40px]"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Reset Tracker</span>
                  </button>
                </div>

                <label className="inline-flex items-center gap-2 text-xs">
                  <input
                    type="checkbox"
                    checked={liveDetectEnabled}
                    disabled={modelState !== 'ready'}
                    onChange={(e) => setLiveDetectEnabled(e.target.checked)}
                    className="h-4 w-4"
                  />
                  <span>Run Live MediaPipe Inference</span>
                </label>
              </div>
            </>
          )}
        </section>

        {/* Controls Panel */}
        <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-5">
          <h2 className="text-base font-semibold">Detector &amp; Tracking Controls</h2>

          <div className="space-y-1.5">
            <label htmlFor="uav-class-filter" className="block text-xs font-medium">
              Object Class Filter
            </label>
            <select
              id="uav-class-filter"
              value={classFilter}
              onChange={(e) => setClassFilter(e.target.value)}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
            >
              <option value="all">All Classes ({detections.length})</option>
              {uniqueClasses.map((cls) => (
                <option key={cls} value={cls}>
                  {cls}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="uav-conf-slider" className="flex justify-between text-xs font-medium">
              <span>Confidence Threshold</span>
              <span className="font-mono tabular-nums">{(confidenceThreshold * 100).toFixed(0)}%</span>
            </label>
            <input
              id="uav-conf-slider"
              type="range"
              min="0.1"
              max="0.95"
              step="0.05"
              value={confidenceThreshold}
              onChange={(e) => setConfidenceThreshold(Number(e.target.value))}
              className="w-full"
            />
          </div>

          <div className="space-y-1.5">
            <label htmlFor="uav-sample-select" className="block text-xs font-medium">
              Frame Sampling Interval
            </label>
            <select
              id="uav-sample-select"
              value={sampleIntervalMs}
              onChange={(e) => setSampleIntervalMs(Number(e.target.value))}
              className="w-full rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2 text-sm min-h-[40px]"
            >
              <option value={100}>100 ms (10 FPS max)</option>
              <option value={200}>200 ms (5 FPS max — Balanced)</option>
              <option value={500}>500 ms (2 FPS — Low CPU)</option>
            </select>
          </div>

          <div className="pt-3 border-t border-slate-200 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-400 space-y-1">
            <p className="font-semibold text-slate-900 dark:text-slate-100">IoU Multi-Frame Deduplication</p>
            <p>
              Matches objects across frames using IoU &ge; 0.30 so moving persons and vehicles keep one track ID instead of being counted multiple times.
            </p>
          </div>
        </section>
      </div>

      {/* Accessible Table Alternative for Video Overlay */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <h2 className="text-base font-semibold">Georeferenced Detection Records ({filteredDetections.length})</h2>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Flat-ground ENU projection · Click row time to seek video
          </span>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 px-4">ID / Track</th>
                <th className="py-2.5 px-4">Class</th>
                <th className="py-2.5 px-4 text-right">Conf</th>
                <th className="py-2.5 px-4 text-right">Latitude</th>
                <th className="py-2.5 px-4 text-right">Longitude</th>
                <th className="py-2.5 px-4 text-right">Uncert. (m)</th>
                <th className="py-2.5 px-4 text-right">Frame / Time</th>
                <th className="py-2.5 px-4">Source</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800 font-mono tabular-nums">
              {filteredDetections.map((det) => (
                <tr key={det.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                  <td className="py-2.5 px-4 font-sans font-medium">
                    {det.id} · {det.trackId}
                  </td>
                  <td className="py-2.5 px-4 font-sans">{det.className}</td>
                  <td className="py-2.5 px-4 text-right">{(det.confidence * 100).toFixed(0)}%</td>
                  <td className="py-2.5 px-4 text-right">{det.lat !== null ? det.lat.toFixed(6) : '—'}</td>
                  <td className="py-2.5 px-4 text-right">{det.lon !== null ? det.lon.toFixed(6) : '—'}</td>
                  <td className="py-2.5 px-4 text-right">
                    {det.uncertaintyM !== null ? `±${det.uncertaintyM.toFixed(1)}` : '—'}
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => {
                        if (videoRef.current) {
                          videoRef.current.currentTime = det.timestampSec;
                          drawOverlay(det.timestampSec);
                        }
                      }}
                      className="text-sky-600 dark:text-sky-400 hover:underline font-semibold"
                    >
                      f{det.frame} ({det.timestampSec.toFixed(1)}s)
                    </button>
                  </td>
                  <td className="py-2.5 px-4 font-sans">
                    <SourceTag source={det.source} />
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
