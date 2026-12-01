import React, { useState } from 'react';
import { CheckCircle2, Download, FileWarning, Satellite, Upload } from 'lucide-react';
import { SourceTag } from '../components/SeverityLabel.tsx';
import { useMission } from '../context/MissionContext.tsx';
import { MAX_NMEA_FILE_BYTES, SIMULATED_NAVIC_NMEA_LOG, parseNmeaLog } from '../lib/nmea.ts';
import {
  SAMPLE_TEMPLATES,
  applyZonePopulations,
  parseIntrinsicsJson,
  parseNetworkGeoJson,
  parseResourcesAndZonesCsv,
  parseTelemetryText,
} from '../lib/parsers.ts';
import { scoreZones } from '../lib/scoring.ts';

function triggerDownload(filename: string, content: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export default function DataIntakePage() {
  const {
    beforeImageUrl,
    afterImageUrl,
    sarPreviewUrl,
    uavVideoUrl,
    setBeforeImageUrl,
    setAfterImageUrl,
    setSarPreviewUrl,
    setUavVideoUrl,
    gsdMetersPerPixel,
    setGsdMetersPerPixel,
    intrinsics,
    setIntrinsics,
    telemetry,
    setTelemetry,
    nmeaFixes,
    setNmeaFixes,
    nmeaRawText,
    setNmeaRawText,
    nmeaNeedsDate,
    setNmeaNeedsDate,
    nmeaManualDate,
    setNmeaManualDate,
    nmeaStatusSummary,
    setNmeaStatusSummary,
    fuseNmeaPositionIntoTelemetry,
    facilities,
    setFacilities,
    nodes,
    setNodes,
    edges,
    setEdges,
    resources,
    setResources,
    zones,
    setZones,
    priorityWeights,
    setIsSimulatedDemo,
  } = useMission();

  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const readImageAsDataUrl = (file: File, onReady: (url: string) => void) => {
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) {
      setErrorMessage('Image upload rejected: only JPEG, PNG, or WebP images are supported.');
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setErrorMessage('Image exceeds 6 MB maximum upload size.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        setErrorMessage(null);
        setIsSimulatedDemo(false);
        onReady(reader.result);
        setStatusMessage(
          `Loaded image ${file.name} (${Math.round(file.size / 1024)} KB) in memory.`,
        );
      }
    };
    reader.readAsDataURL(file);
  };

  const handleVideoUpload = (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('video/')) {
      setErrorMessage('UAV video upload must be a valid browser-playable video file (MP4/WebM).');
      return;
    }
    setErrorMessage(null);
    setIsSimulatedDemo(false);
    const url = URL.createObjectURL(file);
    setUavVideoUrl(url);
    setStatusMessage(
      `Loaded UAV video "${file.name}" locally in browser memory (never uploaded to server).`,
    );
  };

  const handleTelemetryFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = parseTelemetryText(text);
    if (res.error) {
      setErrorMessage(res.error);
      return;
    }
    setErrorMessage(null);
    setIsSimulatedDemo(false);
    setTelemetry(res.samples);
    setStatusMessage(`Validated and loaded ${res.samples.length} UAV telemetry samples.`);
  };

  const handleIntrinsicsFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = parseIntrinsicsJson(text);
    if (res.error || !res.intrinsics) {
      setErrorMessage(res.error ?? 'Failed to parse intrinsics.');
      return;
    }
    setErrorMessage(null);
    setIsSimulatedDemo(false);
    setIntrinsics(res.intrinsics);
    setStatusMessage(
      `Loaded camera intrinsics (${res.intrinsics.calibrationWidth}x${res.intrinsics.calibrationHeight}).`,
    );
  };

  const handleGeoJsonFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = parseNetworkGeoJson(text);
    if (res.error) {
      setErrorMessage(res.error);
      return;
    }
    setErrorMessage(null);
    setIsSimulatedDemo(false);
    if (res.facilities.length > 0) setFacilities(res.facilities);
    if (res.nodes.length > 0) setNodes(res.nodes);
    if (res.edges.length > 0) setEdges(res.edges);
    setStatusMessage(
      `Loaded GeoJSON network: ${res.facilities.length} facilities, ${res.nodes.length} nodes, ${res.edges.length} road edges.`,
    );
  };

  const handleResourcesCsv = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    const text = await file.text();
    const res = parseResourcesAndZonesCsv(text);
    if (res.error) {
      setErrorMessage(res.error);
      return;
    }
    setErrorMessage(null);
    setIsSimulatedDemo(false);
    if (res.resources.length > 0) setResources(res.resources);
    if (res.zonePopulations.length > 0 && zones.length > 0) {
      const updated = applyZonePopulations(zones, res.zonePopulations);
      setZones(scoreZones(updated, priorityWeights));
    }
    setStatusMessage(
      `Loaded ${res.resources.length} resource stocks and ${res.zonePopulations.length} zone population updates.`,
    );
  };

  const applyParsedNmeaText = (rawText: string, isSimulated: boolean, explicitDate?: string) => {
    const result = parseNmeaLog(rawText, {
      fallbackDate: explicitDate || nmeaManualDate || undefined,
      sourceLabel: isSimulated ? 'SIMULATED SAMPLE' : 'COMPUTED',
    });

    if (result.errors.length > 0 && result.fixes.length === 0) {
      setErrorMessage(result.errors[0]);
      setNmeaFixes([]);
      setNmeaNeedsDate(false);
      setNmeaStatusSummary(null);
      return;
    }

    setErrorMessage(null);
    setNmeaRawText(rawText);
    setNmeaFixes(result.fixes);
    setNmeaNeedsDate(result.needsDateInput);
    const labelSummary = Array.from(new Set(result.fixes.map((f) => f.navicStatus))).join(', ');
    const checksumNote =
      result.checksumFailureCount > 0
        ? ` (${result.checksumFailureCount} line(s) rejected for invalid checksum)`
        : '';
    const summary = `Parsed ${result.fixes.length} NMEA position fixes (${labelSummary})${checksumNote}.${result.needsDateInput ? ' Date missing from GGA — enter UTC mission date below.' : ''}`;
    setNmeaStatusSummary(summary);
    setStatusMessage(`${isSimulated ? '[SIMULATED SAMPLE] ' : ''}${summary}`);

    if (telemetry.length > 0) {
      const fusion = fuseNmeaPositionIntoTelemetry(result.fixes, telemetry);
      if (fusion.ok) {
        setStatusMessage(`${isSimulated ? '[SIMULATED SAMPLE] ' : ''}${summary} ${fusion.message}`);
      }
    }
  };

  const handleNmeaFile = async (ev: React.ChangeEvent<HTMLInputElement>) => {
    const file = ev.target.files?.[0];
    if (!file) return;
    if (!/\.(nmea|txt)$/i.test(file.name)) {
      setErrorMessage('NMEA upload rejected: please upload a .nmea or .txt NMEA 0183 log file.');
      return;
    }
    if (file.size > MAX_NMEA_FILE_BYTES) {
      setErrorMessage(
        `NMEA file exceeds the ${(MAX_NMEA_FILE_BYTES / 1024).toFixed(0)} KB upload size limit.`,
      );
      return;
    }
    const text = await file.text();
    setIsSimulatedDemo(false);
    applyParsedNmeaText(text, false);
  };

  const handleLoadSimulatedNmea = () => {
    applyParsedNmeaText(SIMULATED_NAVIC_NMEA_LOG, true);
  };

  const handleApplyManualNmeaDate = () => {
    if (!nmeaRawText || !nmeaManualDate) return;
    applyParsedNmeaText(nmeaRawText, nmeaFixes[0]?.source === 'SIMULATED SAMPLE', nmeaManualDate);
  };

  return (
    <div className="space-y-6">
      <div className="atlas-panel-elevated atlas-header-contours px-5 py-5 space-y-1">
        <span className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
          01 Intake · Field Imagery, Telemetry &amp; NMEA Logs
        </span>
        <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
          Load Imagery, Sensors &amp; Road Data
        </h1>
        <p className="text-sm text-[var(--atlas-muted)] max-w-3xl">
          Upload satellite imagery, UAV video, NavIC/GNSS logs, camera calibration, road networks,
          and relief stocks. Everything stays grounded in your actual files.
        </p>
      </div>

      {errorMessage && (
        <div
          role="alert"
          aria-live="assertive"
          className="rounded-[3px] border border-[var(--atlas-critical)] bg-[var(--atlas-critical-wash)] px-4 py-3 text-sm text-[var(--atlas-ink)] flex items-center gap-2"
        >
          <FileWarning
            className="h-4 w-4 shrink-0 text-[var(--atlas-critical)]"
            aria-hidden="true"
          />
          <span>{errorMessage}</span>
        </div>
      )}

      {statusMessage && (
        <div
          aria-live="polite"
          className="rounded-[3px] border border-[var(--atlas-safe)] bg-[var(--atlas-safe-wash)] px-4 py-3 text-sm text-[var(--atlas-ink)] flex items-center gap-2"
        >
          <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--atlas-safe)]" aria-hidden="true" />
          <span>{statusMessage}</span>
        </div>
      )}

      {/* Imagery Uploads */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="atlas-panel p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            Satellite Before-Event Image
          </h2>
          <p className="text-xs text-[var(--atlas-muted)]">
            Accepts JPEG, PNG, or WebP up to 6 MB. Used as multi-temporal baseline.
          </p>
          <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
            <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
            <span>Upload Before Image</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readImageAsDataUrl(f, setBeforeImageUrl);
              }}
            />
          </label>
          {beforeImageUrl && (
            <img
              src={beforeImageUrl}
              alt="Before-disaster satellite baseline preview"
              className="w-full h-36 object-cover rounded-[2px] border border-[var(--atlas-rule-strong)]"
            />
          )}
        </div>

        <div className="atlas-panel p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            Satellite / UAV After-Event Image
          </h2>
          <p className="text-xs text-[var(--atlas-muted)]">
            Accepts JPEG, PNG, or WebP up to 6 MB. Used for Gemini Damage &amp; Change Detection.
          </p>
          <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
            <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
            <span>Upload After Image</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readImageAsDataUrl(f, setAfterImageUrl);
              }}
            />
          </label>
          {afterImageUrl && (
            <img
              src={afterImageUrl}
              alt="Post-disaster satellite imagery preview"
              className="w-full h-36 object-cover rounded-[2px] border border-[var(--atlas-rule-strong)]"
            />
          )}
        </div>

        <div className="atlas-panel p-5 space-y-3">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            SAR &amp; Hyperspectral Pre-Rendered Preview
          </h2>
          <p className="text-xs text-[var(--atlas-muted)]">
            SAR and hyperspectral imagery are accepted only as pre-rendered preview images
            (JPEG/PNG/WebP), not raw Level-1 SLC/ENVI cubes.
          </p>
          <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
            <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
            <span>Upload SAR/Hyperspectral Preview</span>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) readImageAsDataUrl(f, setSarPreviewUrl);
              }}
            />
          </label>
          {sarPreviewUrl && (
            <img
              src={sarPreviewUrl}
              alt="Pre-rendered SAR backscatter preview"
              className="w-full h-36 object-cover rounded-[2px] border border-[var(--atlas-rule-strong)]"
            />
          )}
        </div>
      </section>

      {/* Structured Data & Video Intake */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <div className="atlas-panel p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">
              UAV Video &amp; Ground Resolution
            </h2>
            <span className="text-xs font-mono text-[var(--atlas-muted)]">
              {uavVideoUrl ? 'Video Ready (Browser-Local)' : 'No Video'}
            </span>
          </div>
          <p className="text-xs text-[var(--atlas-muted)]">
            Videos stay strictly inside your browser for on-device MediaPipe detection and are never
            uploaded to the server.
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
              <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
              <span>Select UAV Video (MP4/WebM)</span>
              <input
                type="file"
                accept="video/*"
                className="sr-only"
                onChange={handleVideoUpload}
              />
            </label>

            <label className="flex items-center gap-2 text-xs">
              <span>Ground Resolution (m/px):</span>
              <input
                type="number"
                step="0.05"
                min="0"
                value={gsdMetersPerPixel ?? ''}
                onChange={(e) => {
                  const val = e.target.value === '' ? null : Number(e.target.value);
                  setGsdMetersPerPixel(
                    val !== null && Number.isFinite(val) && val > 0 ? val : null,
                  );
                }}
                className="w-24 rounded-[2px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-2 py-1.5 font-mono text-xs"
              />
            </label>
          </div>
        </div>

        <div className="atlas-panel p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">Camera Intrinsics JSON</h2>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  'camera_intrinsics_template.json',
                  SAMPLE_TEMPLATES.intrinsicsJson,
                  'application/json',
                )
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--atlas-teal)] hover:underline min-h-[36px]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Template JSON</span>
            </button>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
              <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
              <span>Upload Intrinsics JSON</span>
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => void handleIntrinsicsFile(e)}
              />
            </label>
            {intrinsics && (
              <span className="text-xs font-mono text-[var(--atlas-muted)]">
                fx={intrinsics.fx}, fy={intrinsics.fy}, {intrinsics.calibrationWidth}x
                {intrinsics.calibrationHeight}
              </span>
            )}
          </div>
        </div>

        <div className="atlas-panel p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">
              UAV Telemetry (CSV or JSON)
            </h2>
            <button
              type="button"
              onClick={() =>
                triggerDownload(
                  'uav_telemetry_template.csv',
                  SAMPLE_TEMPLATES.telemetryCsv,
                  'text/csv',
                )
              }
              className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--atlas-teal)] hover:underline min-h-[36px]"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Template CSV</span>
            </button>
          </div>
          <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
            <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
            <span>Upload Telemetry CSV/JSON</span>
            <input
              type="file"
              accept=".csv,.json"
              className="sr-only"
              onChange={(e) => void handleTelemetryFile(e)}
            />
          </label>
        </div>

        <div className="atlas-panel p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-bold text-[var(--atlas-ink)]">
              Roads &amp; Facilities GeoJSON + Resources CSV
            </h2>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    'network_template.geojson',
                    SAMPLE_TEMPLATES.networkGeoJson,
                    'application/geo+json',
                  )
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--atlas-teal)] hover:underline min-h-[36px]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>GeoJSON</span>
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    'resources_template.csv',
                    SAMPLE_TEMPLATES.resourcesCsv,
                    'text/csv',
                  )
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--atlas-teal)] hover:underline min-h-[36px]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>CSV</span>
              </button>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
              <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
              <span>Upload GeoJSON</span>
              <input
                type="file"
                accept=".geojson,.json"
                className="sr-only"
                onChange={(e) => void handleGeoJsonFile(e)}
              />
            </label>
            <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
              <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
              <span>Upload Resources/Pop CSV</span>
              <input
                type="file"
                accept=".csv"
                className="sr-only"
                onChange={(e) => void handleResourcesCsv(e)}
              />
            </label>
          </div>
          <p className="text-xs font-mono text-[var(--atlas-muted)]">
            Active graph: {nodes.length} nodes · {edges.length} edges · {facilities.length}{' '}
            facilities · {resources.length} resource pools
          </p>
        </div>

        <div className="atlas-panel-elevated p-5 space-y-4 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Satellite className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
              <h2 className="text-base font-bold text-[var(--atlas-ink)]">
                NavIC / GNSS NMEA Receiver Log (.nmea / .txt)
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={handleLoadSimulatedNmea}
                className="atlas-btn-primary px-3 py-1.5 text-xs font-semibold min-h-[36px]"
              >
                Load Simulated Sample NMEA Log
              </button>
              <button
                type="button"
                onClick={() =>
                  triggerDownload(
                    'sample_navic_simulated.nmea',
                    SAMPLE_TEMPLATES.nmeaLog,
                    'text/plain',
                  )
                }
                className="inline-flex items-center gap-1 text-xs font-semibold text-[var(--atlas-teal)] hover:underline min-h-[36px]"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Sample .nmea</span>
              </button>
            </div>
          </div>

          <p className="text-xs text-[var(--atlas-muted)] leading-relaxed">
            Supports{' '}
            <strong className="text-[var(--atlas-ink)]">NMEA receiver log processing</strong> for
            GGA, RMC, GSA, and GSV with strict XOR checksum validation, 1 MB / 5,000-line limits,
            and standard degrees-minutes conversion. A GI satellite-in-view (GSV) message shows
            visibility only, not fix usage; GN talkers alone are not proof of NavIC. NMEA supplies
            drone position only — pitch, roll, yaw, and height above ground must come from separate
            attitude telemetry and are never invented. No live NavIC hardware testing is claimed.
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <label className="atlas-btn-secondary inline-flex items-center gap-2 px-3 py-2 text-xs font-semibold cursor-pointer min-h-[40px]">
              <Upload className="h-4 w-4 text-[var(--atlas-teal)]" aria-hidden="true" />
              <span>Upload NMEA Log (.nmea / .txt)</span>
              <input
                type="file"
                accept=".nmea,.txt,text/plain"
                className="sr-only"
                onChange={(e) => void handleNmeaFile(e)}
              />
            </label>

            {nmeaFixes.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  const res = fuseNmeaPositionIntoTelemetry();
                  if (res.ok) {
                    setErrorMessage(null);
                    setStatusMessage(res.message);
                  } else {
                    setErrorMessage(res.message);
                  }
                }}
                className="rounded-[3px] border border-[var(--atlas-teal)] text-[var(--atlas-teal)] hover:bg-[var(--atlas-teal-wash)] px-3 py-2 text-xs font-semibold min-h-[40px]"
              >
                Fuse NMEA Positions with Attitude/AGL Telemetry
              </button>
            )}
          </div>

          {nmeaNeedsDate && (
            <div className="rounded-[3px] border border-[var(--atlas-high)] bg-[var(--atlas-high-wash)] p-3 flex flex-wrap items-center gap-3 text-xs">
              <span className="font-medium text-[var(--atlas-ink)]">
                GGA records have no date and no RMC date was found. Supply mission UTC date:
              </span>
              <input
                type="date"
                aria-label="Mission UTC date for GGA fixes"
                value={nmeaManualDate}
                onChange={(e) => setNmeaManualDate(e.target.value)}
                className="rounded-[2px] border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] px-2 py-1 text-xs"
              />
              <button
                type="button"
                onClick={handleApplyManualNmeaDate}
                disabled={!nmeaManualDate}
                className="atlas-btn-primary px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
              >
                Apply Date
              </button>
            </div>
          )}

          {nmeaStatusSummary && (
            <p className="text-xs font-mono text-[var(--atlas-muted)]">{nmeaStatusSummary}</p>
          )}

          {nmeaFixes.length > 0 && (
            <div className="overflow-x-auto border border-[var(--atlas-rule-strong)] rounded-[3px]">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-[var(--atlas-rule)] text-[var(--atlas-muted)] font-mono">
                  <tr>
                    <th className="py-2 px-3">UTC Time / Date</th>
                    <th className="py-2 px-3 text-right">Lat / Lon (deg)</th>
                    <th className="py-2 px-3">Talker</th>
                    <th className="py-2 px-3">NavIC Verification</th>
                    <th className="py-2 px-3 text-right">NavIC Used / In-View</th>
                    <th className="py-2 px-3">Source</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[var(--atlas-rule)] font-mono tabular-nums">
                  {nmeaFixes.map((fix) => (
                    <tr key={`${fix.index}-${fix.utcTime}`}>
                      <td className="py-2 px-3">{fix.utcIso ?? `${fix.utcTime} (date missing)`}</td>
                      <td className="py-2 px-3 text-right">
                        {fix.lat.toFixed(6)}, {fix.lon.toFixed(6)}
                      </td>
                      <td className="py-2 px-3">{fix.talker}</td>
                      <td className="py-2 px-3 font-sans">
                        <span
                          className={`inline-block px-2 py-0.5 border rounded-[2px] font-semibold text-[11px] ${
                            fix.navicStatus === 'NavIC only'
                              ? 'border-[var(--atlas-safe)] bg-[var(--atlas-safe-wash)] text-[var(--atlas-safe)]'
                              : fix.navicStatus === 'Mixed GNSS including NavIC'
                                ? 'border-[var(--atlas-teal)] bg-[var(--atlas-teal-wash)] text-[var(--atlas-teal)]'
                                : 'border-[var(--atlas-high)] bg-[var(--atlas-high-wash)] text-[var(--atlas-high)]'
                          }`}
                        >
                          {fix.navicStatus}
                        </span>
                      </td>
                      <td className="py-2 px-3 text-right">
                        {fix.navicSatellitesUsed} used / {fix.navicSatellitesInView} GSV view
                      </td>
                      <td className="py-2 px-3 font-sans">
                        <SourceTag source={fix.source} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </section>

      {/* Timestamped Telemetry Preview Table */}
      <section className="atlas-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--atlas-rule)]">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            Telemetry Preview with Timestamps
          </h2>
        </div>
        {telemetry.length === 0 ? (
          <p className="p-5 text-sm text-[var(--atlas-muted)]">
            No telemetry rows loaded yet. Load the demo scenario or upload a telemetry CSV/JSON
            file.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-[var(--atlas-rule)] text-[var(--atlas-muted)] font-mono">
                <tr>
                  <th className="py-2.5 px-4">Timestamp (s)</th>
                  <th className="py-2.5 px-4 text-right">Latitude</th>
                  <th className="py-2.5 px-4 text-right">Longitude</th>
                  <th className="py-2.5 px-4 text-right">Height (m)</th>
                  <th className="py-2.5 px-4 text-right">Yaw (°)</th>
                  <th className="py-2.5 px-4 text-right">Pitch (°)</th>
                  <th className="py-2.5 px-4 text-right">Roll (°)</th>
                  <th className="py-2.5 px-4">Pos. Source / NavIC</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--atlas-rule)] font-mono tabular-nums">
                {telemetry.map((t, i) => (
                  <tr key={`${t.timestampSec}-${i}`}>
                    <td className="py-2.5 px-4">{t.timestampSec.toFixed(2)}</td>
                    <td className="py-2.5 px-4 text-right">{t.lat.toFixed(6)}</td>
                    <td className="py-2.5 px-4 text-right">{t.lon.toFixed(6)}</td>
                    <td className="py-2.5 px-4 text-right">{t.heightM.toFixed(1)}</td>
                    <td className="py-2.5 px-4 text-right">{t.yawDeg.toFixed(1)}</td>
                    <td className="py-2.5 px-4 text-right">{t.pitchDeg.toFixed(1)}</td>
                    <td className="py-2.5 px-4 text-right">{t.rollDeg.toFixed(1)}</td>
                    <td className="py-2.5 px-4 font-sans">
                      {t.positionSource === 'nmea_log'
                        ? `NMEA (${t.navicStatus ?? 'verified'})`
                        : 'Telemetry CSV/JSON'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
