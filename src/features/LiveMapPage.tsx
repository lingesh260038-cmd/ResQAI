import {Suspense, lazy, useCallback, useMemo, useState} from 'react';
import {AlertCircle, CheckCircle2, Eye, MapPin, Play, Video} from 'lucide-react';
import type {BhuvanTileState, MapPopupSelection} from '../components/LeafletBhuvanMap.tsx';
import {RoadStatusIndicator, SourceTag} from '../components/SeverityLabel.tsx';
import {useMission} from '../context/MissionContext.tsx';
import {escapeHtmlText} from '../lib/exports.ts';
import type {
  ChangeRegion,
  DamageAssessmentItem,
  DetectionRecord,
  Facility,
  ZoneInfo,
} from '../../shared/types.ts';

const LeafletBhuvanMap = lazy(() => import('../components/LeafletBhuvanMap.tsx'));

export default function LiveMapPage() {
  const {
    runtimeConfig,
    detections,
    damageItems,
    changeRegions,
    zones,
    facilities,
    nodes,
    edges,
    recommendations,
    jumpToVideoTimestamp,
    loadDemoScenario,
    scenarioLoaded,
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
  const [svgZoom, setSvgZoom] = useState(1);

  const bhuvanConfigured = Boolean(
    runtimeConfig?.bhuvanConfigured &&
      runtimeConfig.bhuvanWmsUrl &&
      runtimeConfig.bhuvanWmsLayer,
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

  // Compute SVG map projection bounds from all geospatial entities
  const bounds = useMemo(() => {
    const pts: Array<{lat: number; lng: number}> = [
      ...nodes.map((n) => ({lat: n.lat, lng: n.lng})),
      ...facilities.map((f) => ({lat: f.lat, lng: f.lng})),
      ...zones.flatMap((z) => z.polygon),
      ...detections
        .filter((d): d is DetectionRecord & {lat: number; lon: number} => d.lat !== null && d.lon !== null)
        .map((d) => ({lat: d.lat, lng: d.lon})),
    ];
    if (pts.length === 0) {
      return {minLat: 13.008, maxLat: 13.024, minLng: 80.221, maxLng: 80.246};
    }
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const padLat = Math.max(0.002, (Math.max(...lats) - Math.min(...lats)) * 0.14);
    const padLng = Math.max(0.002, (Math.max(...lngs) - Math.min(...lngs)) * 0.14);
    return {
      minLat: Math.min(...lats) - padLat,
      maxLat: Math.max(...lats) + padLat,
      minLng: Math.min(...lngs) - padLng,
      maxLng: Math.max(...lngs) + padLng,
    };
  }, [nodes, facilities, zones, detections]);

  const projectToSvg = (lat: number, lng: number): {x: number; y: number} => {
    const w = 960;
    const h = 560;
    const x = ((lng - bounds.minLng) / Math.max(1e-6, bounds.maxLng - bounds.minLng)) * w;
    const y = h - ((lat - bounds.minLat) / Math.max(1e-6, bounds.maxLat - bounds.minLat)) * h;
    return {x, y};
  };

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const toggleLayer = (key: keyof typeof layers) => {
    setLayers((prev) => ({...prev, [key]: !prev[key]}));
  };

  const selectDetection = (d: DetectionRecord) => {
    if (d.lat === null || d.lon === null) return;
    setSelectedPopup({
      id: d.id,
      title: `${d.id} (${d.trackId})`,
      classLabel: d.className,
      boxText: `[${d.bbox.join(', ')}]`,
      confidence: d.confidence,
      lat: d.lat,
      lon: d.lon,
      timestamp: `T+${d.timestampSec.toFixed(1)}s (Frame ${d.frame})`,
      source: d.source,
      uncertaintyM: d.uncertaintyM,
      seekTimestampSec: d.timestampSec,
    });
  };

  const selectDamage = (d: DamageAssessmentItem) => {
    if (d.lat === null || d.lon === null) return;
    setSelectedPopup({
      id: d.id,
      title: `${d.id} — ${d.damageLevel.toUpperCase()}`,
      classLabel: `${d.className}: ${d.reason}`,
      boxText: `[${d.box2d.join(', ')}]`,
      confidence: d.confidence,
      lat: d.lat,
      lon: d.lon,
      timestamp: d.timestamp,
      source: d.source,
    });
  };

  const selectFacility = (f: Facility) => {
    setSelectedPopup({
      id: f.id,
      title: f.name,
      classLabel: `${f.type} · status: ${f.status} · cap: ${f.capacity}`,
      lat: f.lat,
      lon: f.lng,
      timestamp: 'Static Facility GIS',
      source: 'COMPUTED',
    });
  };

  const selectChangeRegion = (c: ChangeRegion) => {
    if (c.lat === null || c.lon === null) return;
    setSelectedPopup({
      id: c.id,
      title: `${c.id} (${c.severity})`,
      classLabel: c.classification,
      boxText: `[${c.bbox.join(', ')}]`,
      lat: c.lat,
      lon: c.lon,
      timestamp: 'Multi-temporal diff',
      source: c.source,
    });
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
      <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Live Geospatial Map</h1>
          <p className="text-sm text-slate-600 dark:text-slate-400">
            {bhuvanActuallyActive
              ? 'Leaflet map with active ISRO / NRSC Bhuvan WMS base layer (tiles verified loaded). Google Maps disabled.'
              : showLeafletBhuvan
                ? 'Connecting to ISRO / NRSC Bhuvan WMS via Leaflet (waiting for tile load verification)... Google Maps disabled.'
                : 'Built-in SVG Tactical Map active with all zones, markers, corridors, and routes. Google Maps disabled.'}
          </p>
        </div>

        {bhuvanConfigured && (
          <button
            type="button"
            onClick={() => {
              setBhuvanNotice(null);
              setUseSvgFallback((v) => !v);
            }}
            className="px-3 py-2 text-xs font-semibold rounded-lg border border-slate-300 dark:border-slate-700 min-h-[40px]"
          >
            {useSvgFallback ? 'Try Bhuvan WMS (Leaflet)' : 'Switch to Built-in SVG Map'}
          </button>
        )}
      </div>

      {bhuvanActuallyActive ? (
        <div className="rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 px-4 py-2.5 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
          <span className="inline-flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 shrink-0" aria-hidden="true" />
            <span>Bhuvan WMS active — map tiles loaded from {runtimeConfig?.bhuvanWmsOrigin}.</span>
          </span>
          <span className="font-mono">Source attribution: ISRO / NRSC Bhuvan</span>
        </div>
      ) : (
        activeFallbackNotice && (
          <div
            role="status"
            className="rounded-lg border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/40 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{activeFallbackNotice}</span>
            </span>
            <span className="font-mono">Attribution: ResQAI Built-in SVG Vector Map</span>
          </div>
        )
      )}

      {/* Layer Controls */}
      <section
        aria-label="Map layer toggles"
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 flex flex-wrap items-center gap-3"
      >
        <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 mr-1">Layers:</span>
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
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border min-h-[34px] ${
              layers[key]
                ? 'border-sky-600 bg-sky-50 dark:bg-sky-950/60 text-sky-900 dark:text-sky-200'
                : 'border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-400'
            }`}
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{label}</span>
          </button>
        ))}
      </section>

      {!scenarioLoaded && zones.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center space-y-3">
          <MapPin className="h-8 w-8 mx-auto text-slate-400" aria-hidden="true" />
          <p className="text-sm text-slate-600 dark:text-slate-400">
            Load the simulated flood scenario or upload GeoJSON/detections to inspect the live map.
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
          {/* Map Viewport */}
          <div className="xl:col-span-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden relative">
            {showLeafletBhuvan && runtimeConfig?.bhuvanWmsUrl && runtimeConfig.bhuvanWmsLayer ? (
              <Suspense
                fallback={
                  <div className="h-[500px] flex items-center justify-center text-sm text-slate-500">
                    Loading Leaflet Bhuvan WMS layer...
                  </div>
                }
              >
                <LeafletBhuvanMap
                  wmsUrl={runtimeConfig.bhuvanWmsUrl}
                  wmsLayer={runtimeConfig.bhuvanWmsLayer}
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
              <div className="relative bg-slate-950">
                <div className="absolute top-3 right-3 z-10 flex items-center gap-1 bg-slate-900/90 border border-slate-700 rounded-lg p-1">
                  <button
                    type="button"
                    onClick={() => setSvgZoom((z) => Math.max(0.8, Number((z - 0.2).toFixed(1))))}
                    className="px-2.5 py-1 text-xs text-white font-mono"
                    aria-label="Zoom out map"
                  >
                    -
                  </button>
                  <span className="text-xs font-mono text-slate-300 px-1">{svgZoom.toFixed(1)}x</span>
                  <button
                    type="button"
                    onClick={() => setSvgZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(1))))}
                    className="px-2.5 py-1 text-xs text-white font-mono"
                    aria-label="Zoom in map"
                  >
                    +
                  </button>
                </div>

                <div className="overflow-auto">
                  <svg
                    viewBox="0 0 960 560"
                    className="w-full h-[500px] block select-none"
                    style={{transform: `scale(${svgZoom})`, transformOrigin: 'center'}}
                    role="img"
                    aria-label="Built-in tactical flood disaster map showing zones, roads, routes, facilities, and detections"
                  >
                    <defs>
                      <pattern id="grid" width="48" height="48" patternUnits="userSpaceOnUse">
                        <path
                          d="M 48 0 L 0 0 0 48"
                          fill="none"
                          stroke="#1e293b"
                          strokeWidth="1"
                        />
                      </pattern>
                    </defs>
                    <rect width="960" height="560" fill="#0b1322" />
                    <rect width="960" height="560" fill="url(#grid)" />

                    {/* Zone Polygons */}
                    {layers.zones &&
                      zones.map((z: ZoneInfo) => {
                        const pts = z.polygon
                          .map((p) => {
                            const {x, y} = projectToSvg(p.lat, p.lng);
                            return `${x},${y}`;
                          })
                          .join(' ');
                        const center = projectToSvg(z.centroid.lat, z.centroid.lng);
                        const fill =
                          z.priorityScore >= 70
                            ? '#dc2626'
                            : z.priorityScore >= 50
                              ? '#d97706'
                              : '#0284c7';
                        return (
                          <g key={z.id}>
                            <polygon
                              points={pts}
                              fill={fill}
                              fillOpacity={0.2}
                              stroke={fill}
                              strokeWidth={2}
                            />
                            <text
                              x={center.x}
                              y={center.y - 10}
                              textAnchor="middle"
                              fill="#f8fafc"
                              fontSize="12"
                              fontWeight="bold"
                            >
                              {z.id} ({z.priorityScore.toFixed(1)})
                            </text>
                            {layers.population && (
                              <text
                                x={center.x}
                                y={center.y + 8}
                                textAnchor="middle"
                                fill="#cbd5e1"
                                fontSize="11"
                              >
                                Pop: {z.population.toLocaleString()}
                              </text>
                            )}
                          </g>
                        );
                      })}

                    {/* Road Edges */}
                    {layers.roads &&
                      edges.map((e) => {
                        const from = nodeMap.get(e.from);
                        const to = nodeMap.get(e.to);
                        if (!from || !to) return null;
                        const p1 = projectToSvg(from.lat, from.lng);
                        const p2 = projectToSvg(to.lat, to.lng);
                        const stroke =
                          e.status === 'open'
                            ? '#22c55e'
                            : e.status === 'flooded'
                              ? '#38bdf8'
                              : '#ef4444';
                        return (
                          <line
                            key={e.id}
                            x1={p1.x}
                            y1={p1.y}
                            x2={p2.x}
                            y2={p2.y}
                            stroke={stroke}
                            strokeWidth={e.status === 'blocked' ? 3 : 4}
                            strokeDasharray={e.status === 'blocked' ? '6 5' : undefined}
                          />
                        );
                      })}

                    {/* Dispatch Routes */}
                    {layers.routes &&
                      recommendations
                        .filter((r) => r.reachable && r.routeCoords.length >= 2)
                        .map((r) => {
                          const pts = r.routeCoords
                            .map((c) => {
                              const p = projectToSvg(c.lat, c.lng);
                              return `${p.x},${p.y}`;
                            })
                            .join(' ');
                          return (
                            <polyline
                              key={r.id}
                              points={pts}
                              fill="none"
                              stroke="#facc15"
                              strokeWidth={2.5}
                              strokeDasharray="4 4"
                            />
                          );
                        })}

                    {/* Facilities */}
                    {layers.facilities &&
                      facilities.map((f) => {
                        const p = projectToSvg(f.lat, f.lng);
                        return (
                          <g
                            key={f.id}
                            className="cursor-pointer"
                            onClick={() => selectFacility(f)}
                          >
                            <rect
                              x={p.x - 8}
                              y={p.y - 8}
                              width={16}
                              height={16}
                              rx={3}
                              fill="#0ea5e9"
                              stroke="#ffffff"
                              strokeWidth={1.5}
                            />
                            <text x={p.x + 12} y={p.y + 4} fill="#e2e8f0" fontSize="11">
                              {f.type.toUpperCase()}
                            </text>
                          </g>
                        );
                      })}

                    {/* Change Regions */}
                    {layers.changes &&
                      changeRegions.map((c) => {
                        if (c.lat === null || c.lon === null) return null;
                        const p = projectToSvg(c.lat, c.lon);
                        return (
                          <g
                            key={c.id}
                            className="cursor-pointer"
                            onClick={() => selectChangeRegion(c)}
                          >
                            <rect
                              x={p.x - 10}
                              y={p.y - 10}
                              width={20}
                              height={20}
                              fill="#f97316"
                              fillOpacity={0.35}
                              stroke="#fb923c"
                              strokeWidth={2}
                            />
                          </g>
                        );
                      })}

                    {/* Damage Items */}
                    {layers.damage &&
                      damageItems.map((d) => {
                        if (d.lat === null || d.lon === null) return null;
                        const p = projectToSvg(d.lat, d.lon);
                        return (
                          <g
                            key={d.id}
                            className="cursor-pointer"
                            onClick={() => selectDamage(d)}
                          >
                            <polygon
                              points={`${p.x},${p.y - 9} ${p.x + 9},${p.y + 8} ${p.x - 9},${p.y + 8}`}
                              fill="#dc2626"
                              stroke="#ffffff"
                              strokeWidth={1.5}
                            />
                          </g>
                        );
                      })}

                    {/* Georeferenced Detections + Uncertainty Circles */}
                    {layers.detections &&
                      detections.map((d) => {
                        if (d.lat === null || d.lon === null) return null;
                        const p = projectToSvg(d.lat, d.lon);
                        const rPx = Math.max(8, Math.min(28, (d.uncertaintyM ?? 4) * 1.6));
                        return (
                          <g
                            key={d.id}
                            className="cursor-pointer"
                            onClick={() => selectDetection(d)}
                          >
                            {layers.uncertainty && (
                              <circle
                                cx={p.x}
                                cy={p.y}
                                r={rPx}
                                fill="#38bdf8"
                                fillOpacity={0.14}
                                stroke="#38bdf8"
                                strokeDasharray="3 2"
                                strokeWidth={1}
                              />
                            )}
                            <circle
                              cx={p.x}
                              cy={p.y}
                              r={6}
                              fill={d.className === 'person' ? '#ef4444' : '#fbbf24'}
                              stroke="#ffffff"
                              strokeWidth={1.5}
                            />
                          </g>
                        );
                      })}
                  </svg>
                </div>
              </div>
            )}

            {/* Selected Popup Details Drawer */}
            {selectedPopup && (
              <div
                role="dialog"
                aria-label="Selected map record details"
                className="border-t border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 text-xs">
                  <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                    {escapeHtmlText(selectedPopup.title)}
                  </p>
                  <p className="text-slate-700 dark:text-slate-300">
                    {escapeHtmlText(selectedPopup.classLabel)}
                    {selectedPopup.confidence !== undefined
                      ? ` · Confidence ${(selectedPopup.confidence * 100).toFixed(0)}%`
                      : ''}
                  </p>
                  <p className="font-mono text-slate-500 dark:text-slate-400">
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
                      className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold rounded-lg bg-sky-600 text-white hover:bg-sky-700 min-h-[38px]"
                    >
                      <Video className="h-3.5 w-3.5" aria-hidden="true" />
                      <span>Seek Video to Frame</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setSelectedPopup(null)}
                    className="px-3 py-2 text-xs font-medium rounded-lg border border-slate-300 dark:border-slate-700 min-h-[38px]"
                  >
                    Close
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Map Legend */}
          <aside className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4">
            <h2 className="text-base font-semibold">Legend</h2>
            <ul className="space-y-2.5 text-xs">
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-red-500 inline-block shrink-0" />
                <span>Person Detection / High-Priority Zone</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 rounded-full bg-amber-400 inline-block shrink-0" />
                <span>Vehicle / Boat Detection</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 bg-red-600 inline-block shrink-0" />
                <span>Structural / Bridge Damage</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-3 w-3 bg-sky-500 inline-block shrink-0" />
                <span>Critical Facility (Hospital / Shelter / Depot)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-0.5 w-5 bg-emerald-500 inline-block shrink-0" />
                <span>Open Passable Road</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-0.5 w-5 bg-sky-400 inline-block shrink-0" />
                <span>Flooded Corridor (Boats Only)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-0.5 w-5 bg-red-500 inline-block shrink-0" />
                <span>Blocked Corridor (Excluded from Routing)</span>
              </li>
              <li className="flex items-center gap-2">
                <span className="h-0.5 w-5 bg-yellow-400 inline-block shrink-0" />
                <span>Recommended Dispatch Route</span>
              </li>
            </ul>

            <div className="pt-3 border-t border-slate-200 dark:border-slate-800 space-y-2">
              <h3 className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                Road Conditions
              </h3>
              {edges.slice(0, 6).map((e) => (
                <div key={e.id} className="flex items-center justify-between gap-2 text-xs">
                  <span className="truncate">{e.name}</span>
                  <RoadStatusIndicator status={e.status} />
                </div>
              ))}
            </div>
          </aside>
        </div>
      )}

      {/* Accessible List View of Map Records */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="text-base font-semibold">Accessible Map Record List</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 dark:border-slate-800 text-slate-500 dark:text-slate-400">
              <tr>
                <th className="py-2.5 px-4">ID</th>
                <th className="py-2.5 px-4">Class / Type</th>
                <th className="py-2.5 px-4 text-right">Lat / Lon</th>
                <th className="py-2.5 px-4 text-right">Uncertainty</th>
                <th className="py-2.5 px-4">Source</th>
                <th className="py-2.5 px-4 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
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
                      className="inline-flex items-center gap-1 text-sky-600 dark:text-sky-400 hover:underline font-semibold"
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
