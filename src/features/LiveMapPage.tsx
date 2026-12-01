import { Suspense, lazy, useCallback, useMemo, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  CheckCircle2,
  Eye,
  MapPin,
  Play,
  RotateCcw,
  Video,
} from 'lucide-react';
import type { BhuvanTileState, MapPopupSelection } from '../components/LeafletBhuvanMap.tsx';
import { RoadStatusIndicator, SourceTag } from '../components/SeverityLabel.tsx';
import { SurveyMapFrame } from '../components/SurveyMapFrame.tsx';
import { ZoneFieldDossier } from '../components/ZoneFieldDossier.tsx';
import { useMission } from '../context/MissionContext.tsx';
import { escapeHtmlText } from '../lib/exports.ts';
import type { RoadStatus, ZoneInfo } from '../../shared/types.ts';

const LeafletBhuvanMap = lazy(() => import('../components/LeafletBhuvanMap.tsx'));

const NEXT_ROAD_STATUS: Record<RoadStatus, RoadStatus> = {
  open: 'flooded',
  flooded: 'blocked',
  blocked: 'open',
};

export default function LiveMapPage() {
  const {
    theme,
    runtimeConfig,
    detections,
    damageItems,
    changeRegions,
    zones,
    facilities,
    nodes,
    edges,
    baselineEdges,
    baselineRecommendations,
    updateEdgeStatus,
    resetRoadWhatIf,
    recommendations,
    decideRecommendation,
    jumpToVideoTimestamp,
    loadDemoScenario,
    scenarioLoaded,
    isSimulatedDemo,
    animationsPaused,
    toggleAnimationsPaused,
    tabHidden,
  } = useMission();

  const [layers, setLayers] = useState({
    detections: true,
    damage: true,
    changes: true,
    zones: true,
    facilities: true,
    population: true,
    roads: true,
    routes: true,
    uncertainty: true,
  });

  const [useSvgFallback, setUseSvgFallback] = useState(false);
  const [bhuvanTileState, setBhuvanTileState] = useState<BhuvanTileState>('connecting');
  const [bhuvanNotice, setBhuvanNotice] = useState<string | null>(null);
  const [selectedPopup, setSelectedPopup] = useState<MapPopupSelection | null>(null);
  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [whatIfMode, setWhatIfMode] = useState(false);

  const selectedZone = useMemo(
    () => zones.find((z) => z.id === selectedZoneId) ?? null,
    [zones, selectedZoneId],
  );
  const selectedZoneRank = selectedZone ? zones.findIndex((z) => z.id === selectedZone.id) + 1 : 0;
  const modifiedCount = useMemo(() => {
    if (baselineEdges.length === 0) return 0;
    const baseMap = new Map(baselineEdges.map((e) => [e.id, e.status]));
    return edges.filter((e) => baseMap.get(e.id) && baseMap.get(e.id) !== e.status).length;
  }, [edges, baselineEdges]);

  const handleCycleRoad = useCallback(
    (edgeId: string) => {
      const edge = edges.find((e) => e.id === edgeId);
      if (!edge) return;
      updateEdgeStatus(edgeId, NEXT_ROAD_STATUS[edge.status]);
    },
    [edges, updateEdgeStatus],
  );

  const handleSelectZone = useCallback((z: ZoneInfo) => {
    setSelectedZoneId((prev) => (prev === z.id ? null : z.id));
  }, []);

  const bhuvanConfigured = Boolean(
    runtimeConfig?.bhuvanConfigured && runtimeConfig.bhuvanWmsUrl && runtimeConfig.bhuvanWmsLayer,
  );
  const showLeafletBhuvan = bhuvanConfigured && !useSvgFallback;
  const bhuvanActuallyActive = showLeafletBhuvan && bhuvanTileState === 'loaded';

  const handleTileStatusChange = useCallback((status: BhuvanTileState, notice?: string) => {
    setBhuvanTileState(status);
    if (status === 'loaded') {
      setBhuvanNotice(null);
    } else if (status === 'failed') {
      setBhuvanNotice(
        notice ??
          'ISRO / NRSC Bhuvan WMS tiles failed to load; switched automatically to the built-in SVG map.',
      );
      setUseSvgFallback(true);
    }
  }, []);

  const toggleLayer = (key: keyof typeof layers) => {
    setLayers((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const activeFallbackNotice =
    bhuvanNotice ??
    runtimeConfig?.bhuvanConfigError ??
    (!bhuvanConfigured
      ? 'ISRO / NRSC Bhuvan WMS is not configured (BHUVAN_WMS_URL and BHUVAN_WMS_LAYER unset); built-in SVG map is active.'
      : useSvgFallback
        ? 'Operator selected built-in SVG map view.'
        : null);

  return (
    <div className="space-y-6">
      <div className="atlas-panel-elevated atlas-header-contours px-5 py-4 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <span className="font-mono text-xs uppercase tracking-wider text-[var(--atlas-muted)]">
            05 Map · Survey Grid &amp; Optional Bhuvan WMS
          </span>
          <h1 className="text-2xl lg:text-3xl font-bold tracking-tight text-[var(--atlas-ink)]">
            Live Flood Survey Map
          </h1>
          <p className="text-sm text-[var(--atlas-muted)]">
            {bhuvanActuallyActive
              ? 'Leaflet map with active ISRO / NRSC Bhuvan WMS base layer (tiles verified loaded). Google Maps disabled.'
              : showLeafletBhuvan
                ? 'Connecting to ISRO / NRSC Bhuvan WMS via Leaflet (waiting for tile load verification)... Google Maps disabled.'
                : 'Built-in SVG Tactical Map active with all zones, markers, corridors, and routes. Google Maps disabled.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!showLeafletBhuvan && (
            <button
              type="button"
              onClick={() => setWhatIfMode((v) => !v)}
              aria-pressed={whatIfMode}
              className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold rounded-[5px] border min-h-[40px] ${
                whatIfMode
                  ? 'bg-[var(--atlas-critical)] text-[var(--atlas-on-accent)] border-[var(--atlas-critical)]'
                  : 'atlas-btn-secondary'
              }`}
            >
              <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
              <span>What if this road floods?</span>
            </button>
          )}
          {modifiedCount > 0 && (
            <button
              type="button"
              onClick={resetRoadWhatIf}
              className="atlas-btn-secondary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold min-h-[40px]"
            >
              <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Reset roads ({modifiedCount})</span>
            </button>
          )}
          {bhuvanConfigured && (
            <button
              type="button"
              onClick={() => {
                setBhuvanNotice(null);
                setUseSvgFallback((v) => !v);
              }}
              className="atlas-btn-secondary px-3 py-2 text-xs font-semibold min-h-[40px] shrink-0"
            >
              {useSvgFallback ? 'Try Bhuvan WMS (Leaflet)' : 'Switch to Built-in SVG Map'}
            </button>
          )}
        </div>
      </div>

      {bhuvanActuallyActive ? (
        <div className="rounded-[3px] border border-[var(--atlas-safe)] bg-[var(--atlas-safe-wash)] px-4 py-2.5 text-xs text-[var(--atlas-ink)] flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2
              className="h-4 w-4 shrink-0 text-[var(--atlas-safe)]"
              aria-hidden="true"
            />
            <span>Bhuvan WMS active — map tiles loaded from {runtimeConfig?.bhuvanWmsOrigin}.</span>
          </span>
          <span className="font-mono text-[var(--atlas-muted)]">
            Source attribution: ISRO / NRSC Bhuvan
          </span>
        </div>
      ) : (
        activeFallbackNotice && (
          <div
            role="status"
            className="rounded-[3px] border border-[var(--atlas-high)] bg-[var(--atlas-high-wash)] px-4 py-2.5 text-xs text-[var(--atlas-ink)] flex flex-wrap items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle
                className="h-4 w-4 shrink-0 text-[var(--atlas-high)]"
                aria-hidden="true"
              />
              <span>{activeFallbackNotice}</span>
            </span>
            <span className="font-mono text-[var(--atlas-muted)]">
              Attribution: ResQAI Built-in SVG Vector Map (not official survey data)
            </span>
          </div>
        )
      )}

      {/* Layer Controls */}
      <section
        aria-label="Map layer toggles"
        className="atlas-panel p-4 flex flex-wrap items-center gap-2"
      >
        <span className="font-mono text-xs uppercase text-[var(--atlas-muted)] mr-1">Layers:</span>
        {(
          [
            ['zones', 'Zones'],
            ['population', 'Population'],
            ['roads', 'Road Graph'],
            ['routes', 'Dispatch Routes'],
            ['facilities', 'Facilities'],
            ['detections', 'UAV Detections'],
            ['damage', 'Damage'],
            ['changes', 'Change Regions'],
            ['uncertainty', 'Uncertainty Circles'],
          ] as Array<[keyof typeof layers, string]>
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => toggleLayer(key)}
            aria-pressed={layers[key]}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-[3px] border min-h-[34px] transition-colors ${
              layers[key]
                ? 'border-[var(--atlas-teal)] bg-[var(--atlas-teal-wash)] text-[var(--atlas-ink)] font-semibold'
                : 'border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] text-[var(--atlas-muted)]'
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </section>

      {!scenarioLoaded && zones.length === 0 ? (
        <div className="atlas-panel p-10 text-center space-y-3">
          <MapPin className="h-8 w-8 mx-auto text-[var(--atlas-muted)]" aria-hidden="true" />
          <p className="text-sm text-[var(--atlas-muted)]">
            Load the simulated flood scenario or upload GeoJSON/detections to inspect the live map.
          </p>
          <button
            type="button"
            onClick={() => void loadDemoScenario()}
            className="atlas-btn-primary px-4 py-2 text-xs font-semibold min-h-[40px]"
          >
            Load Demo Scenario
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-4 gap-6 items-start">
          {/* Map Viewport */}
          <div className="xl:col-span-3 atlas-panel overflow-hidden relative">
            {showLeafletBhuvan && runtimeConfig?.bhuvanWmsUrl && runtimeConfig.bhuvanWmsLayer ? (
              <Suspense
                fallback={
                  <div className="h-[500px] flex items-center justify-center text-sm text-[var(--atlas-muted)]">
                    Loading Leaflet Bhuvan WMS layer...
                  </div>
                }
              >
                <LeafletBhuvanMap
                  wmsUrl={runtimeConfig.bhuvanWmsUrl}
                  wmsLayer={runtimeConfig.bhuvanWmsLayer}
                  theme={theme}
                  layers={layers}
                  zones={zones}
                  edges={edges}
                  nodes={nodes}
                  facilities={facilities}
                  detections={detections}
                  damageItems={damageItems}
                  changeRegions={changeRegions}
                  recommendations={recommendations}
                  onTileStatusChange={handleTileStatusChange}
                  onSelectPopup={setSelectedPopup}
                />
              </Suspense>
            ) : (
              <SurveyMapFrame
                zones={zones}
                edges={edges}
                nodes={nodes}
                facilities={facilities}
                detections={detections}
                damageItems={damageItems}
                changeRegions={changeRegions}
                recommendations={recommendations}
                baselineRecommendations={baselineRecommendations}
                isSimulatedDemo={isSimulatedDemo}
                layers={layers}
                selectedZoneId={selectedZoneId}
                focusZoneId={selectedZoneId}
                whatIfMode={whatIfMode}
                motionPaused={animationsPaused || tabHidden}
                onToggleMotionPaused={toggleAnimationsPaused}
                onToggleRoadStatus={handleCycleRoad}
                onSelectZone={handleSelectZone}
                onSelectPopup={setSelectedPopup}
                heightClass="h-[480px] lg:h-[560px]"
              />
            )}

            {/* Selected Popup Details Drawer */}
            {selectedPopup && (
              <div
                role="dialog"
                aria-label="Selected map record details"
                className="border-t border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface-alt)] p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <p className="font-display text-sm font-bold text-[var(--atlas-ink)]">
                    {escapeHtmlText(selectedPopup.title)}
                  </p>
                  <p className="text-[var(--atlas-ink)]">
                    {escapeHtmlText(selectedPopup.classLabel)}
                    {selectedPopup.confidence !== undefined
                      ? ` · Confidence ${(selectedPopup.confidence * 100).toFixed(0)}%`
                      : ''}
                  </p>
                  <p className="font-mono text-[var(--atlas-muted)]">
                    Lat {selectedPopup.lat.toFixed(6)}, Lon {selectedPopup.lon.toFixed(6)}
                    {selectedPopup.boxText ? ` · Box ${selectedPopup.boxText}` : ''}
                    {selectedPopup.uncertaintyM
                      ? ` · ±${selectedPopup.uncertaintyM.toFixed(1)} m`
                      : ''}
                    {' · '}
                    {selectedPopup.timestamp} · [{selectedPopup.source}]
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {selectedPopup.seekTimestampSec !== undefined && (
                    <button
                      type="button"
                      onClick={() => jumpToVideoTimestamp(selectedPopup.seekTimestampSec!)}
                      className="atlas-btn-primary inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold min-h-[38px]"
                    >
                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Seek Video to Frame</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedPopup(null)}
                    className="atlas-btn-secondary px-3 py-2 text-xs font-medium min-h-[38px]"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Drawer: Selected Zone Field Dossier OR Survey Key */}
          {selectedZone ? (
            <ZoneFieldDossier
              zone={selectedZone}
              rank={selectedZoneRank}
              detections={detections}
              damageItems={damageItems}
              facilities={facilities}
              recommendations={recommendations}
              onClose={() => setSelectedZoneId(null)}
              onJumpToVideo={jumpToVideoTimestamp}
              onDecideRecommendation={decideRecommendation}
            />
          ) : (
            <aside className="atlas-panel p-5 space-y-4">
              <h2 className="text-base font-bold text-[var(--atlas-ink)]">Survey Key</h2>
              <ul className="space-y-2.5 text-xs text-[var(--atlas-ink)]">
                <li className="flex items-center gap-2.5">
                  <span className="h-3 w-3 rounded-full bg-[var(--atlas-critical)] border border-[var(--atlas-surface)] inline-block shrink-0" />
                  <span>Person Detection / Critical Zone</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-3 w-3 rotate-45 bg-[var(--atlas-high)] border border-[var(--atlas-surface)] inline-block shrink-0" />
                  <span>Vehicle / Boat Detection</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span
                    className="inline-block w-3 h-3 bg-[var(--atlas-critical)] shrink-0"
                    style={{ clipPath: 'polygon(50% 0%, 0% 100%, 100% 100%)' }}
                  />
                  <span>Structural / Bridge Damage</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-3 w-3 bg-[var(--atlas-teal)] rounded-[2px] inline-block shrink-0" />
                  <span>Critical Facility</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-0.5 w-6 bg-[var(--atlas-safe)] inline-block shrink-0" />
                  <span>Open Passable Road</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-0.5 w-6 border-t-2 border-dashed border-[var(--atlas-teal)] inline-block shrink-0" />
                  <span>Flooded Corridor (Boats)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-0.5 w-6 border-t-2 border-dotted border-[var(--atlas-critical)] inline-block shrink-0" />
                  <span>Blocked Corridor (Barrier)</span>
                </li>
                <li className="flex items-center gap-2.5">
                  <span className="h-0.5 w-6 border-t-2 border-dashed border-[var(--atlas-route)] inline-block shrink-0" />
                  <span>Route preview, simulated</span>
                </li>
              </ul>

              <div className="pt-3 border-t border-[var(--atlas-rule)] space-y-2">
                <h3 className="font-mono text-xs uppercase text-[var(--atlas-muted)]">
                  Road Conditions
                </h3>
                {edges.slice(0, 6).map((e) => (
                  <div key={e.id} className="flex items-center justify-between gap-2 text-xs">
                    <span className="truncate text-[var(--atlas-ink)]">{e.name}</span>
                    <RoadStatusIndicator status={e.status} />
                  </div>
                ))}
              </div>
            </aside>
          )}
        </div>
      )}

      {/* Accessible List View of Map Records */}
      <section className="atlas-panel overflow-hidden">
        <div className="px-5 py-4 border-b border-[var(--atlas-rule)]">
          <h2 className="text-base font-bold text-[var(--atlas-ink)]">
            Accessible Map Record List
          </h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-[var(--atlas-rule)] text-[var(--atlas-muted)] font-mono">
              <tr>
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Class / Type</th>
                <th className="py-2.5 px-4 text-right">Lat / Lon</th>
                <th className="py-2.5 px-4 text-right">Uncertainty</th>
                <th className="py-2.5 px-4">Source</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--atlas-rule)]">
              {detections.map((d) => (
                <tr key={d.id}>
                  <td className="py-2.5 px-4 font-mono">{d.id}</td>
                  <td className="py-2.5 px-4 font-medium">{d.className}</td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {d.lat !== null && d.lon !== null
                      ? `${d.lat.toFixed(5)}, ${d.lon.toFixed(5)}`
                      : 'N/A'}
                  </td>
                  <td className="py-2.5 px-4 text-right font-mono tabular-nums">
                    {d.uncertaintyM ? `±${d.uncertaintyM.toFixed(1)} m` : '—'}
                  </td>
                  <td className="py-2.5 px-4">
                    <SourceTag source={d.source} />
                  </td>
                  <td className="py-2.5 px-4 text-right">
                    <button
                      type="button"
                      onClick={() => jumpToVideoTimestamp(d.timestampSec)}
                      className="inline-flex items-center gap-1 text-[var(--atlas-teal)] hover:underline font-semibold"
                    >
                      <Play className="h-3 w-3" aria-hidden="true" />
                      <span>Seek {d.timestampSec.toFixed(1)}s</span>
                    </button>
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
