import { useMemo, useState } from 'react';
import { Pause, Play, RotateCcw } from 'lucide-react';
import type {
  AllocationRecommendation,
  ChangeRegion,
  DamageAssessmentItem,
  DetectionRecord,
  Facility,
  RoadEdge,
  RoadNode,
  ZoneInfo,
} from '../../shared/types.ts';
import type { MapPopupSelection } from './LeafletBhuvanMap.tsx';

export interface SurveyMapLayers {
  detections: boolean;
  damage: boolean;
  changes: boolean;
  zones: boolean;
  facilities: boolean;
  population: boolean;
  roads: boolean;
  routes: boolean;
  uncertainty: boolean;
}

const DEFAULT_LAYERS: SurveyMapLayers = {
  detections: true,
  damage: true,
  changes: true,
  zones: true,
  facilities: true,
  population: true,
  roads: true,
  routes: true,
  uncertainty: true,
};

interface SurveyMapFrameProps {
  zones: ZoneInfo[];
  edges: RoadEdge[];
  nodes: RoadNode[];
  facilities: Facility[];
  detections: DetectionRecord[];
  damageItems: DamageAssessmentItem[];
  changeRegions: ChangeRegion[];
  recommendations: AllocationRecommendation[];
  baselineRecommendations?: AllocationRecommendation[];
  isSimulatedDemo?: boolean;
  layers?: Partial<SurveyMapLayers>;
  highlightLayers?: Partial<Record<keyof SurveyMapLayers, boolean>>;
  selectedZoneId?: string | null;
  focusZoneId?: string | null;
  whatIfMode?: boolean;
  motionPaused?: boolean;
  onToggleMotionPaused?: () => void;
  onToggleRoadStatus?: (edgeId: string) => void;
  onSelectZone?: (zone: ZoneInfo) => void;
  onSelectPopup?: (popup: MapPopupSelection) => void;
  heightClass?: string;
}

const VIEW_W = 960;
const VIEW_H = 560;
const MARGIN_L = 56;
const MARGIN_R = 24;
const MARGIN_T = 26;
const MARGIN_B = 34;
const PLOT_W = VIEW_W - MARGIN_L - MARGIN_R;
const PLOT_H = VIEW_H - MARGIN_T - MARGIN_B;

/**
 * Converts a zone polygon's coordinates into a smooth, organic closed SVG spline path
 * without modifying the underlying ZoneInfo polygon vertices or scoring data.
 */
function buildOrganicZonePath(pts: Array<{ x: number; y: number }>, expandPx = 10): string {
  if (pts.length < 3) return '';
  const cx = pts.reduce((s, p) => s + p.x, 0) / pts.length;
  const cy = pts.reduce((s, p) => s + p.y, 0) / pts.length;

  const expanded = pts.map((p) => {
    const dx = p.x - cx;
    const dy = p.y - cy;
    const len = Math.hypot(dx, dy) || 1;
    return {
      x: p.x + (dx / len) * expandPx,
      y: p.y + (dy / len) * expandPx,
    };
  });

  const n = expanded.length;
  const mids = expanded.map((p, i) => {
    const next = expanded[(i + 1) % n];
    return { x: (p.x + next.x) / 2, y: (p.y + next.y) / 2 };
  });

  let d = `M ${mids[n - 1].x.toFixed(1)} ${mids[n - 1].y.toFixed(1)}`;
  for (let i = 0; i < n; i++) {
    const ctrl = expanded[i];
    const end = mids[i];
    d += ` Q ${ctrl.x.toFixed(1)} ${ctrl.y.toFixed(1)}, ${end.x.toFixed(1)} ${end.y.toFixed(1)}`;
  }
  return `${d} Z`;
}

function getFacilityCalloutOffset(type: Facility['type']): { dx: number; dy: number } {
  switch (type) {
    case 'hospital':
      return { dx: -84, dy: -28 };
    case 'depot':
      return { dx: 18, dy: -26 };
    case 'bridge':
      return { dx: 24, dy: -22 };
    case 'shelter':
      return { dx: -18, dy: -34 };
    case 'school':
      return { dx: 20, dy: 24 };
    default:
      return { dx: 16, dy: -22 };
  }
}

export function SurveyMapFrame({
  zones,
  edges,
  nodes,
  facilities,
  detections,
  damageItems,
  changeRegions,
  recommendations,
  baselineRecommendations = [],
  isSimulatedDemo = false,
  layers: layerOverrides,
  highlightLayers,
  selectedZoneId,
  focusZoneId,
  whatIfMode = false,
  motionPaused = false,
  onToggleMotionPaused,
  onToggleRoadStatus,
  onSelectZone,
  onSelectPopup,
  heightClass = 'h-[480px] lg:h-[540px]',
}: SurveyMapFrameProps) {
  const [svgZoom, setSvgZoom] = useState(1);
  const [hoveredDetail, setHoveredDetail] = useState<{
    title: string;
    subtitle: string;
    meta?: string;
  } | null>(null);

  const layers = { ...DEFAULT_LAYERS, ...layerOverrides };

  const bounds = useMemo(() => {
    const pts: Array<{ lat: number; lng: number }> = [
      ...nodes.map((n) => ({ lat: n.lat, lng: n.lng })),
      ...facilities.map((f) => ({ lat: f.lat, lng: f.lng })),
      ...zones.flatMap((z) => z.polygon),
      ...detections
        .filter(
          (d): d is DetectionRecord & { lat: number; lon: number } =>
            d.lat !== null && d.lon !== null,
        )
        .map((d) => ({ lat: d.lat, lng: d.lon })),
    ];
    if (pts.length === 0) {
      return { minLat: 13.008, maxLat: 13.024, minLng: 80.221, maxLng: 80.246 };
    }
    const lats = pts.map((p) => p.lat);
    const lngs = pts.map((p) => p.lng);
    const padLat = Math.max(0.002, (Math.max(...lats) - Math.min(...lats)) * 0.16);
    const padLng = Math.max(0.002, (Math.max(...lngs) - Math.min(...lngs)) * 0.16);
    return {
      minLat: Math.min(...lats) - padLat,
      maxLat: Math.max(...lats) + padLat,
      minLng: Math.min(...lngs) - padLng,
      maxLng: Math.max(...lngs) + padLng,
    };
  }, [nodes, facilities, zones, detections]);

  const projectToSvg = useMemo(() => {
    return (lat: number, lng: number): { x: number; y: number } => {
      const x =
        MARGIN_L + ((lng - bounds.minLng) / Math.max(1e-6, bounds.maxLng - bounds.minLng)) * PLOT_W;
      const y =
        MARGIN_T +
        PLOT_H -
        ((lat - bounds.minLat) / Math.max(1e-6, bounds.maxLat - bounds.minLat)) * PLOT_H;
      return { x, y };
    };
  }, [bounds]);

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const activeFocusZone = useMemo(
    () => zones.find((z) => z.id === (focusZoneId ?? selectedZoneId)) ?? null,
    [zones, focusZoneId, selectedZoneId],
  );

  // Smooth zoom + pan centered on selected zone when focusZoneId is supplied
  const effectiveZoom = activeFocusZone && focusZoneId ? Math.max(svgZoom, 1.35) : svgZoom;
  const cameraTransform = useMemo(() => {
    if (!activeFocusZone || !focusZoneId) {
      return `scale(${effectiveZoom})`;
    }
    const c = projectToSvg(activeFocusZone.centroid.lat, activeFocusZone.centroid.lng);
    const centerX = VIEW_W / 2;
    const centerY = VIEW_H / 2;
    const tx = (centerX - c.x) * 0.48;
    const ty = (centerY - c.y) * 0.48;
    return `translate(${tx.toFixed(1)}px, ${ty.toFixed(1)}px) scale(${effectiveZoom})`;
  }, [activeFocusZone, focusZoneId, effectiveZoom, projectToSvg]);

  const showDetailedLabels = effectiveZoom >= 1.2 || Boolean(activeFocusZone);

  const graticuleTicks = useMemo(() => {
    const cols = 4;
    const rows = 4;
    const lngTicks = Array.from({ length: cols + 1 }, (_, i) => {
      const ratio = i / cols;
      return {
        x: MARGIN_L + ratio * PLOT_W,
        label: `${(bounds.minLng + ratio * (bounds.maxLng - bounds.minLng)).toFixed(4)}°E`,
      };
    });
    const latTicks = Array.from({ length: rows + 1 }, (_, i) => {
      const ratio = i / rows;
      return {
        y: MARGIN_T + PLOT_H - ratio * PLOT_H,
        label: `${(bounds.minLat + ratio * (bounds.maxLat - bounds.minLat)).toFixed(4)}°N`,
      };
    });

    const midLat = (bounds.minLat + bounds.maxLat) / 2;
    const metersPerDegLng = 111320 * Math.cos((midLat * Math.PI) / 180);
    const spanMeters = (bounds.maxLng - bounds.minLng) * metersPerDegLng;
    const scaleMeters = spanMeters > 2200 ? 500 : 250;
    const scalePx = Math.max(40, Math.min(180, (scaleMeters / Math.max(100, spanMeters)) * PLOT_W));

    return { lngTicks, latTicks, scaleMeters, scalePx };
  }, [bounds]);

  // Illustrated demo terrain geometry strictly computed from demo coordinate anchors
  const demoTerrainPaths = useMemo(() => {
    if (!isSimulatedDemo) return null;

    const p = (lat: number, lng: number) => projectToSvg(lat, lng);

    // Main curving river passing south of Zone A, beneath E-4 Central Bridge (13.0148, 80.2334), north of Zone B
    const r0 = p(13.0155, bounds.minLng);
    const r1 = p(13.0144, 80.2265);
    const r2 = p(13.0138, 80.2305);
    const r3 = p(13.0148, 80.2334);
    const r4 = p(13.0152, 80.2374);
    const r5 = p(13.0132, 80.2422);
    const r6 = p(13.0136, bounds.maxLng);

    const riverCenterPath = `M ${r0.x.toFixed(1)} ${r0.y.toFixed(1)} C ${r1.x.toFixed(1)} ${r1.y.toFixed(1)}, ${r2.x.toFixed(1)} ${r2.y.toFixed(1)}, ${r3.x.toFixed(1)} ${r3.y.toFixed(1)} S ${r4.x.toFixed(1)} ${r4.y.toFixed(1)}, ${r5.x.toFixed(1)} ${r5.y.toFixed(1)} L ${r6.x.toFixed(1)} ${r6.y.toFixed(1)}`;

    // West canal branching down toward Zone D
    const c0 = p(13.0145, 80.2275);
    const c1 = p(13.0128, 80.2266);
    const c2 = p(13.0102, 80.2242);
    const canalPath = `M ${c0.x.toFixed(1)} ${c0.y.toFixed(1)} Q ${c1.x.toFixed(1)} ${c1.y.toFixed(1)} ${c2.x.toFixed(1)} ${c2.y.toFixed(1)}`;

    // Floodwater inundation lobe covering South Basin (Zone B), lower Zone A, and Canal Pocket (Zone D)
    const fW = p(13.0142, 80.2216);
    const fNW = p(13.0154, 80.2292);
    const fN = p(13.0154, 80.2348);
    const fE = p(13.0138, 80.2378);
    const fSE = p(13.0094, 80.2362);
    const fS = p(13.0092, 80.2295);
    const fSW = p(13.0098, 80.2222);

    const floodPlumePath = `M ${fW.x.toFixed(1)} ${fW.y.toFixed(1)} Q ${fNW.x.toFixed(1)} ${fNW.y.toFixed(1)} ${fN.x.toFixed(1)} ${fN.y.toFixed(1)} Q ${fE.x.toFixed(1)} ${fE.y.toFixed(1)} ${fSE.x.toFixed(1)} ${fSE.y.toFixed(1)} Q ${fS.x.toFixed(1)} ${fS.y.toFixed(1)} ${fSW.x.toFixed(1)} ${fSW.y.toFixed(1)} Z`;

    // Highground contour ridge (North Depot + East Highground Zone C)
    const hN0 = p(13.0235, 80.2215);
    const hN1 = p(13.0195, 80.2285);
    const hN2 = p(13.0176, 80.2448);
    const northRidge = `M ${hN0.x.toFixed(1)} ${hN0.y.toFixed(1)} Q ${hN1.x.toFixed(1)} ${hN1.y.toFixed(1)} ${hN2.x.toFixed(1)} ${hN2.y.toFixed(1)}`;

    const eastHigh = p(13.0148, 80.2414);

    // Architectural urban blocks & tree clusters placed cleanly off road lines
    const buildings = [
      p(13.0159, 80.2292),
      p(13.0156, 80.2314),
      p(13.0145, 80.2294),
      p(13.0124, 80.2311),
      p(13.0114, 80.2341),
      p(13.0106, 80.2314),
      p(13.0156, 80.2402),
      p(13.0138, 80.2428),
      p(13.0124, 80.2236),
      p(13.0198, 80.2266),
    ];

    const trees = [
      p(13.0182, 80.2262),
      p(13.0176, 80.2368),
      p(13.0159, 80.2432),
      p(13.0134, 80.2396),
      p(13.0205, 80.2335),
      p(13.0107, 80.2271),
    ];

    const ripples = [
      p(13.0146, 80.2298),
      p(13.0123, 80.2338),
      p(13.0118, 80.2254),
      p(13.0144, 80.2364),
    ];

    return {
      riverCenterPath,
      canalPath,
      floodPlumePath,
      northRidge,
      eastHigh,
      buildings,
      trees,
      ripples,
    };
  }, [isSimulatedDemo, bounds, projectToSvg]);

  // Identify changed/baseline routes for side-by-side What-If comparison
  const routeSignature = (r: AllocationRecommendation) => r.routeNodes.join('->');
  const currentRouteSigs = new Set(recommendations.filter((r) => r.reachable).map(routeSignature));
  const changedBaselineRoutes = baselineRecommendations.filter(
    (b) => b.reachable && !currentRouteSigs.has(routeSignature(b)),
  );

  // Subtle highlight dimming when Timeline scrubber emphasizes specific layers
  const hasLayerHighlight = Boolean(
    highlightLayers && Object.values(highlightLayers).some(Boolean),
  );
  const layerOpacity = (key: keyof SurveyMapLayers): number => {
    if (!hasLayerHighlight) return 1;
    return highlightLayers?.[key] ? 1 : 0.34;
  };

  const primaryRoute = recommendations.find((r) => r.reachable && r.routeCoords.length >= 2);

  return (
    <div
      className={`relative rounded-[8px] overflow-hidden bg-[var(--atlas-bg)] border border-[var(--atlas-rule)] shadow-[var(--atlas-shadow-md)] ${
        motionPaused ? 'atlas-motion-paused' : ''
      }`}
    >
      {/* Floating Zoom & Motion Controls */}
      <div className="absolute top-3 right-3 z-20 flex flex-wrap items-center gap-1.5">
        {onToggleMotionPaused && (
          <button
            type="button"
            onClick={onToggleMotionPaused}
            aria-pressed={motionPaused}
            className="atlas-floating inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-mono font-semibold text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)] min-h-[32px]"
          >
            {motionPaused ? (
              <>
                <Play className="h-3 w-3 text-[var(--atlas-teal)]" aria-hidden="true" />
                <span>Resume animations</span>
              </>
            ) : (
              <>
                <Pause className="h-3 w-3 text-[var(--atlas-muted)]" aria-hidden="true" />
                <span>Pause animations</span>
              </>
            )}
          </button>
        )}

        <div className="atlas-floating flex items-center overflow-hidden">
          <button
            type="button"
            onClick={() => setSvgZoom((z) => Math.max(0.8, Number((z - 0.2).toFixed(1))))}
            className="px-2.5 py-1 text-xs font-mono text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)] min-h-[32px]"
            aria-label="Zoom out map"
          >
            -
          </button>
          <span className="text-[11px] font-mono tabular-nums text-[var(--atlas-muted)] px-2 border-x border-[var(--atlas-rule)]">
            {effectiveZoom.toFixed(1)}x
          </span>
          <button
            type="button"
            onClick={() => setSvgZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(1))))}
            className="px-2.5 py-1 text-xs font-mono text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)] min-h-[32px]"
            aria-label="Zoom in map"
          >
            +
          </button>
          {svgZoom !== 1 && (
            <button
              type="button"
              onClick={() => setSvgZoom(1)}
              aria-label="Reset map zoom"
              className="px-2 py-1 text-[11px] font-mono text-[var(--atlas-teal)] border-l border-[var(--atlas-rule)] hover:bg-[var(--atlas-surface-alt)] min-h-[32px]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>

      {/* Hover / Focus Detail Callout Card */}
      {hoveredDetail && (
        <div
          role="status"
          className="absolute bottom-11 right-3 z-20 atlas-floating px-3 py-2 max-w-[260px] text-xs pointer-events-none"
        >
          <p className="font-bold text-[var(--atlas-ink)]">{hoveredDetail.title}</p>
          <p className="text-[var(--atlas-muted)]">{hoveredDetail.subtitle}</p>
          {hoveredDetail.meta && (
            <p className="font-mono text-[10px] text-[var(--atlas-teal)] mt-0.5">
              {hoveredDetail.meta}
            </p>
          )}
        </div>
      )}

      {/* Map Canvas + Sibling Keyboard Hotspot Overlay (zero interactive elements inside svg[role="img"]) */}
      <div className="relative overflow-hidden">
        <div
          className="transition-transform duration-300 ease-out origin-center relative"
          style={{ transform: cameraTransform }}
        >
          <svg
            viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
            className={`w-full ${heightClass} block select-none`}
            role="img"
            aria-label="Built-in tactical flood disaster map showing zones, roads, routes, facilities, and detections"
          >
            <defs>
              <pattern
                id="atlas-hatch-zone"
                width="8"
                height="8"
                patternUnits="userSpaceOnUse"
                patternTransform="rotate(45)"
              >
                <line
                  x1="0"
                  y1="0"
                  x2="0"
                  y2="8"
                  stroke="var(--atlas-critical)"
                  strokeOpacity="0.22"
                  strokeWidth="1.4"
                />
              </pattern>
              <clipPath id="atlas-plot-clip">
                <rect x={MARGIN_L} y={MARGIN_T} width={PLOT_W} height={PLOT_H} rx="3" />
              </clipPath>
            </defs>

            {/* Paper Atlas Border & Field Ground */}
            <rect width={VIEW_W} height={VIEW_H} fill="var(--atlas-bg)" />
            <rect
              x={MARGIN_L}
              y={MARGIN_T}
              width={PLOT_W}
              height={PLOT_H}
              rx="3"
              fill={isSimulatedDemo ? 'var(--atlas-land)' : 'var(--atlas-surface)'}
              stroke="var(--atlas-rule-strong)"
              strokeWidth="1.2"
            />

            {/* Coordinate Graticule & Frame Ticks */}
            {graticuleTicks.lngTicks.map((t, idx) => (
              <g key={`lng-${idx}`}>
                <line
                  x1={t.x}
                  y1={MARGIN_T}
                  x2={t.x}
                  y2={MARGIN_T + PLOT_H}
                  stroke="var(--atlas-rule)"
                  strokeWidth="0.7"
                  strokeDasharray="2 4"
                />
                <text
                  x={t.x}
                  y={MARGIN_T - 8}
                  textAnchor="middle"
                  fill="var(--atlas-muted)"
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                >
                  {t.label}
                </text>
              </g>
            ))}

            {graticuleTicks.latTicks.map((t, idx) => (
              <g key={`lat-${idx}`}>
                <line
                  x1={MARGIN_L}
                  y1={t.y}
                  x2={MARGIN_L + PLOT_W}
                  y2={t.y}
                  stroke="var(--atlas-rule)"
                  strokeWidth="0.7"
                  strokeDasharray="2 4"
                />
                <text
                  x={MARGIN_L - 7}
                  y={t.y + 3}
                  textAnchor="end"
                  fill="var(--atlas-muted)"
                  fontSize="9.5"
                  fontFamily="var(--font-mono)"
                >
                  {t.label}
                </text>
              </g>
            ))}

            <g clipPath="url(#atlas-plot-clip)">
              {/* Illustrated Terrain (ONLY for the built-in SIMULATED demo) */}
              {demoTerrainPaths && (
                <g aria-hidden="true">
                  {/* Elevated highground ridge */}
                  <ellipse
                    cx={demoTerrainPaths.eastHigh.x}
                    cy={demoTerrainPaths.eastHigh.y}
                    rx="115"
                    ry="95"
                    fill="var(--atlas-land-high)"
                    opacity="0.75"
                  />
                  <path
                    d={demoTerrainPaths.northRidge}
                    fill="none"
                    stroke="var(--atlas-land-contour)"
                    strokeWidth="1.3"
                    strokeDasharray="6 4"
                    opacity="0.7"
                  />
                  <ellipse
                    cx={demoTerrainPaths.eastHigh.x}
                    cy={demoTerrainPaths.eastHigh.y}
                    rx="82"
                    ry="65"
                    fill="none"
                    stroke="var(--atlas-land-contour)"
                    strokeWidth="1.1"
                    opacity="0.65"
                  />

                  {/* Floodwater inundation zone */}
                  <path
                    d={demoTerrainPaths.floodPlumePath}
                    fill="var(--atlas-water-flood)"
                    fillOpacity="0.28"
                  />

                  {/* Curving main river & canal */}
                  <path
                    d={demoTerrainPaths.canalPath}
                    fill="none"
                    stroke="var(--atlas-water)"
                    strokeWidth="18"
                    strokeLinecap="round"
                    opacity="0.78"
                  />
                  <path
                    d={demoTerrainPaths.riverCenterPath}
                    fill="none"
                    stroke="var(--atlas-water)"
                    strokeWidth="36"
                    strokeLinecap="round"
                    opacity="0.86"
                  />
                  <path
                    d={demoTerrainPaths.riverCenterPath}
                    fill="none"
                    stroke="var(--atlas-water-deep)"
                    strokeWidth="14"
                    strokeLinecap="round"
                    opacity="0.52"
                  />

                  {/* Gentle animated water ripples */}
                  {demoTerrainPaths.ripples.map((rp, idx) => (
                    <path
                      key={`ripple-${idx}`}
                      d={`M ${rp.x - 16} ${rp.y} Q ${rp.x} ${rp.y - 5} ${rp.x + 16} ${rp.y}`}
                      fill="none"
                      stroke="var(--atlas-water-ripple)"
                      strokeWidth="1.6"
                      strokeLinecap="round"
                      className="atlas-water-ripple"
                      style={{ animationDelay: `${idx * 0.9}s` }}
                    />
                  ))}

                  {/* Urban building blocks */}
                  {demoTerrainPaths.buildings.map((b, idx) => (
                    <g key={`bldg-${idx}`} transform={`translate(${b.x}, ${b.y})`}>
                      <rect
                        x="-9"
                        y="-6"
                        width="18"
                        height="12"
                        rx="1.5"
                        fill="var(--atlas-building)"
                        stroke="var(--atlas-building-stroke)"
                        strokeWidth="1"
                      />
                      <rect
                        x="12"
                        y="-4"
                        width="11"
                        height="9"
                        rx="1"
                        fill="var(--atlas-building)"
                        stroke="var(--atlas-building-stroke)"
                        strokeWidth="0.9"
                      />
                    </g>
                  ))}

                  {/* Tree clusters */}
                  {demoTerrainPaths.trees.map((tr, idx) => (
                    <g key={`tree-${idx}`} transform={`translate(${tr.x}, ${tr.y})`} opacity="0.82">
                      <circle cx="0" cy="0" r="8" fill="var(--atlas-foliage)" />
                      <circle cx="7" cy="3" r="6" fill="var(--atlas-foliage)" />
                      <circle cx="-6" cy="4" r="5.5" fill="var(--atlas-foliage)" />
                    </g>
                  ))}
                </g>
              )}

              {/* Organic Curved Zone Outlines */}
              {layers.zones && (
                <g opacity={layerOpacity('zones')}>
                  {zones.map((z: ZoneInfo) => {
                    const projectedPts = z.polygon.map((p) => projectToSvg(p.lat, p.lng));
                    const organicPath = buildOrganicZonePath(projectedPts, 12);
                    const center = projectToSvg(z.centroid.lat, z.centroid.lng);
                    const strokeColor =
                      z.priorityScore >= 70
                        ? 'var(--atlas-critical)'
                        : z.priorityScore >= 50
                          ? 'var(--atlas-high)'
                          : 'var(--atlas-teal)';
                    const isSelected = selectedZoneId === z.id;
                    const dash =
                      z.priorityScore >= 70 ? undefined : z.priorityScore >= 50 ? '8 4' : '4 4';

                    return (
                      <g
                        key={z.id}
                        className={onSelectZone ? 'cursor-pointer' : undefined}
                        onClick={() => onSelectZone?.(z)}
                        onMouseEnter={() =>
                          setHoveredDetail({
                            title: z.name,
                            subtitle: `Priority ${z.priorityScore.toFixed(1)}/100 · Pop ${z.population.toLocaleString()}`,
                            meta: z.floodedAccessOnly
                              ? 'Flooded access · Boats/NDRF'
                              : 'Road passable',
                          })
                        }
                        onMouseLeave={() => setHoveredDetail(null)}
                      >
                        <path
                          d={organicPath}
                          fill={strokeColor}
                          fillOpacity={isSelected ? 0.24 : 0.12}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 3.2 : 1.8}
                          strokeDasharray={dash}
                        />
                        {z.priorityScore >= 70 && (
                          <path
                            d={organicPath}
                            fill="url(#atlas-hatch-zone)"
                            pointerEvents="none"
                          />
                        )}

                        {/* Compact Zone Callout Plate (zoom-gated secondary details) */}
                        <rect
                          x={center.x - 54}
                          y={center.y - 16}
                          width={108}
                          height={layers.population && showDetailedLabels ? 32 : 20}
                          rx={4}
                          fill="var(--atlas-surface)"
                          fillOpacity={0.95}
                          stroke={strokeColor}
                          strokeWidth={isSelected ? 1.8 : 1}
                        />
                        <text
                          x={center.x}
                          y={center.y - 3}
                          textAnchor="middle"
                          fill="var(--atlas-ink)"
                          fontSize="10.5"
                          fontWeight="700"
                          fontFamily="var(--font-mono)"
                        >
                          {z.id} · {z.priorityScore.toFixed(1)}
                        </text>
                        {layers.population && showDetailedLabels && (
                          <text
                            x={center.x}
                            y={center.y + 10}
                            textAnchor="middle"
                            fill="var(--atlas-muted)"
                            fontSize="9.5"
                            fontFamily="var(--font-sans)"
                          >
                            Pop {z.population.toLocaleString()}
                          </text>
                        )}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Double-Cased Roads, Bridges & Physical Roadblock Barriers */}
              {layers.roads && (
                <g opacity={layerOpacity('roads')}>
                  {edges.map((e) => {
                    const from = nodeMap.get(e.from);
                    const to = nodeMap.get(e.to);
                    if (!from || !to) return null;
                    const p1 = projectToSvg(from.lat, from.lng);
                    const p2 = projectToSvg(to.lat, to.lng);
                    const stroke =
                      e.status === 'open'
                        ? 'var(--atlas-safe)'
                        : e.status === 'flooded'
                          ? 'var(--atlas-teal)'
                          : 'var(--atlas-critical)';
                    const midX = (p1.x + p2.x) / 2;
                    const midY = (p1.y + p2.y) / 2;
                    const angleDeg = (Math.atan2(p2.y - p1.y, p2.x - p1.x) * 180) / Math.PI;
                    const isBridgeEdge = e.id === 'E-4' || /bridge/i.test(e.name);

                    return (
                      <g
                        key={e.id}
                        className={whatIfMode && onToggleRoadStatus ? 'cursor-pointer' : undefined}
                        onClick={() => {
                          if (whatIfMode && onToggleRoadStatus) {
                            onToggleRoadStatus(e.id);
                          }
                        }}
                        onMouseEnter={() =>
                          setHoveredDetail({
                            title: `${e.id}: ${e.name}`,
                            subtitle: `Status: ${e.status.toUpperCase()} · ${e.distanceKm.toFixed(2)} km`,
                            meta: whatIfMode
                              ? 'Click road to toggle Open / Flooded / Blocked'
                              : undefined,
                          })
                        }
                        onMouseLeave={() => setHoveredDetail(null)}
                      >
                        {/* Roadbed Casing */}
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke="var(--atlas-road-casing)"
                          strokeWidth={isBridgeEdge ? 11 : 8}
                          strokeLinecap="round"
                        />

                        {/* Bridge Span Piers */}
                        {isBridgeEdge && (
                          <g transform={`translate(${midX}, ${midY}) rotate(${angleDeg})`}>
                            <rect
                              x="-22"
                              y="-7"
                              width="44"
                              height="14"
                              rx="2"
                              fill="var(--atlas-surface)"
                              stroke="var(--atlas-ink)"
                              strokeWidth="1.2"
                            />
                          </g>
                        )}

                        {/* Inner Carriageway */}
                        <line
                          x1={p1.x}
                          y1={p1.y}
                          x2={p2.x}
                          y2={p2.y}
                          stroke={stroke}
                          strokeWidth={e.status === 'blocked' ? 3.2 : 4.2}
                          strokeLinecap="round"
                          strokeDasharray={
                            e.status === 'blocked'
                              ? '3 5'
                              : e.status === 'flooded'
                                ? '8 5'
                                : undefined
                          }
                        />

                        {/* Physical Roadblock Barrier on Blocked Roads */}
                        {e.status === 'blocked' && (
                          <g transform={`translate(${midX}, ${midY}) rotate(${angleDeg})`}>
                            <rect
                              x="-5"
                              y="-11"
                              width="10"
                              height="22"
                              rx="2"
                              fill="var(--atlas-critical)"
                              stroke="var(--atlas-surface)"
                              strokeWidth="1.5"
                            />
                            <line
                              x1="0"
                              y1="-8"
                              x2="0"
                              y2="8"
                              stroke="var(--atlas-surface)"
                              strokeWidth="2"
                              strokeDasharray="3 2"
                            />
                          </g>
                        )}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Baseline Routes (Old Route Comparison when What-If modifies roads) */}
              {layers.routes && changedBaselineRoutes.length > 0 && (
                <g opacity={0.62}>
                  {changedBaselineRoutes.map((b) => {
                    const pts = b.routeCoords
                      .map((c) => {
                        const p = projectToSvg(c.lat, c.lng);
                        return `${p.x},${p.y}`;
                      })
                      .join(' ');
                    return (
                      <polyline
                        key={`base-${b.id}`}
                        points={pts}
                        fill="none"
                        stroke="var(--atlas-high)"
                        strokeWidth={3}
                        strokeDasharray="4 4"
                      />
                    );
                  })}
                </g>
              )}

              {/* Animated Simulated Dispatch Route Previews */}
              {layers.routes && (
                <g opacity={layerOpacity('routes')}>
                  {recommendations
                    .filter((r) => r.reachable && r.routeCoords.length >= 2)
                    .map((r) => {
                      const svgPts = r.routeCoords.map((c) => projectToSvg(c.lat, c.lng));
                      const pts = svgPts.map((p) => `${p.x},${p.y}`).join(' ');
                      const endPt = svgPts[svgPts.length - 1];
                      // Place vehicle marker along the second-to-last segment (~65%)
                      const segA = svgPts[Math.max(0, svgPts.length - 2)];
                      const segB = endPt;
                      const markerPt = {
                        x: segA.x + (segB.x - segA.x) * 0.58,
                        y: segA.y + (segB.y - segA.y) * 0.58,
                      };
                      const isPrimary = primaryRoute?.id === r.id;
                      const isBoat = r.resourceType === 'rescue_boat';
                      const isAmb = r.resourceType === 'ambulance';

                      return (
                        <g key={r.id}>
                          {/* Route Halo */}
                          <polyline
                            points={pts}
                            fill="none"
                            stroke="var(--atlas-surface)"
                            strokeWidth={6}
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            opacity={0.72}
                          />
                          {/* Flowing Animated Route Line */}
                          <polyline
                            points={pts}
                            fill="none"
                            stroke="var(--atlas-route)"
                            strokeWidth={3.4}
                            strokeDasharray="8 6"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            className="atlas-route-flow"
                          />
                          {/* Vehicle Marker (Boat / Ambulance / Team) */}
                          <g transform={`translate(${markerPt.x}, ${markerPt.y})`}>
                            <circle
                              r={10}
                              fill="var(--atlas-route)"
                              stroke="var(--atlas-surface)"
                              strokeWidth={2}
                            />
                            {isBoat ? (
                              <path
                                d="M -5 1 L 5 1 L 3 4 L -3 4 Z M 0 -4 L 0 1"
                                fill="var(--atlas-on-accent)"
                                stroke="var(--atlas-on-accent)"
                                strokeWidth="1.2"
                              />
                            ) : isAmb ? (
                              <g fill="var(--atlas-on-accent)">
                                <rect x="-1.5" y="-4.5" width="3" height="9" />
                                <rect x="-4.5" y="-1.5" width="9" height="3" />
                              </g>
                            ) : (
                              <polygon points="0,-5 4.5,3 -4.5,3" fill="var(--atlas-on-accent)" />
                            )}
                          </g>

                          {/* Explicit Simulated Route Preview Label */}
                          {isPrimary && (
                            <g transform={`translate(${markerPt.x}, ${markerPt.y - 16})`}>
                              <rect
                                x="-64"
                                y="-15"
                                width="128"
                                height="16"
                                rx="3"
                                fill="var(--atlas-surface)"
                                stroke="var(--atlas-route)"
                                strokeWidth="1"
                              />
                              <text
                                x="0"
                                y="-4"
                                textAnchor="middle"
                                fill="var(--atlas-route)"
                                fontSize="9"
                                fontWeight="700"
                                fontFamily="var(--font-mono)"
                              >
                                Route preview, simulated
                              </text>
                            </g>
                          )}

                          <circle
                            cx={endPt.x}
                            cy={endPt.y}
                            r={4.5}
                            fill="var(--atlas-route)"
                            stroke="var(--atlas-surface)"
                            strokeWidth={1.5}
                          />
                        </g>
                      );
                    })}
                </g>
              )}

              {/* Facilities with Distinct Icons & Staggered Callouts (zero overlap) */}
              {layers.facilities && (
                <g opacity={layerOpacity('facilities')}>
                  {facilities.map((f) => {
                    const p = projectToSvg(f.lat, f.lng);
                    const offset = getFacilityCalloutOffset(f.type);
                    const lx = p.x + offset.dx;
                    const ly = p.y + offset.dy;
                    const labelWidth = f.type.length * 6.4 + 14;
                    const iconFill =
                      f.status === 'damaged' ? 'var(--atlas-critical)' : 'var(--atlas-teal)';

                    return (
                      <g
                        key={f.id}
                        className={onSelectPopup ? 'cursor-pointer' : undefined}
                        onClick={() =>
                          onSelectPopup?.({
                            id: f.id,
                            title: f.name,
                            classLabel: `${f.type} · status: ${f.status} · cap: ${f.capacity}`,
                            lat: f.lat,
                            lon: f.lng,
                            timestamp: 'Static Facility GIS',
                            source: 'COMPUTED',
                          })
                        }
                        onMouseEnter={() =>
                          setHoveredDetail({
                            title: f.name,
                            subtitle: `${f.type.toUpperCase()} · Status: ${f.status}`,
                            meta: `Capacity: ${f.capacity}`,
                          })
                        }
                        onMouseLeave={() => setHoveredDetail(null)}
                      >
                        {/* Staggered leader line (shown when zoomed in or always unobtrusively) */}
                        {(showDetailedLabels || f.type === 'hospital' || f.type === 'bridge') && (
                          <g>
                            <line
                              x1={p.x}
                              y1={p.y}
                              x2={lx + labelWidth / 2}
                              y2={ly + 7}
                              stroke="var(--atlas-rule-strong)"
                              strokeWidth="1"
                            />
                            <rect
                              x={lx}
                              y={ly}
                              width={labelWidth}
                              height={15}
                              rx={3}
                              fill="var(--atlas-surface)"
                              fillOpacity={0.94}
                              stroke="var(--atlas-rule-strong)"
                              strokeWidth={0.9}
                            />
                            <text
                              x={lx + labelWidth / 2}
                              y={ly + 10.5}
                              textAnchor="middle"
                              fill="var(--atlas-ink)"
                              fontSize="9"
                              fontFamily="var(--font-mono)"
                              fontWeight="600"
                            >
                              {f.type.toUpperCase()}
                            </text>
                          </g>
                        )}

                        {/* Distinct Facility Glyph */}
                        <rect
                          x={p.x - 10}
                          y={p.y - 10}
                          width={20}
                          height={20}
                          rx={4}
                          fill={iconFill}
                          stroke="var(--atlas-surface)"
                          strokeWidth={1.8}
                        />
                        {f.type === 'hospital' && (
                          <g fill="var(--atlas-on-accent)">
                            <rect x={p.x - 1.5} y={p.y - 5.5} width={3} height={11} rx={0.5} />
                            <rect x={p.x - 5.5} y={p.y - 1.5} width={11} height={3} rx={0.5} />
                          </g>
                        )}
                        {f.type === 'shelter' && (
                          <polygon
                            points={`${p.x},${p.y - 6} ${p.x + 6},${p.y + 5} ${p.x - 6},${p.y + 5}`}
                            fill="var(--atlas-on-accent)"
                          />
                        )}
                        {f.type === 'school' && (
                          <g fill="var(--atlas-on-accent)">
                            <polygon
                              points={`${p.x},${p.y - 5} ${p.x + 6},${p.y - 1} ${p.x - 6},${p.y - 1}`}
                            />
                            <rect x={p.x - 4.5} y={p.y} width={9} height={5} />
                          </g>
                        )}
                        {f.type === 'depot' && (
                          <rect
                            x={p.x - 4.5}
                            y={p.y - 4.5}
                            width={9}
                            height={9}
                            fill="none"
                            stroke="var(--atlas-on-accent)"
                            strokeWidth="1.8"
                          />
                        )}
                        {f.type === 'bridge' && (
                          <path
                            d={`M ${p.x - 6} ${p.y + 3} Q ${p.x} ${p.y - 5} ${p.x + 6} ${p.y + 3}`}
                            fill="none"
                            stroke="var(--atlas-on-accent)"
                            strokeWidth="2"
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Change Regions */}
              {layers.changes && (
                <g opacity={layerOpacity('changes')}>
                  {changeRegions.map((c) => {
                    if (c.lat === null || c.lon === null) return null;
                    const p = projectToSvg(c.lat, c.lon);
                    return (
                      <g
                        key={c.id}
                        className={onSelectPopup ? 'cursor-pointer' : undefined}
                        onClick={() =>
                          onSelectPopup?.({
                            id: c.id,
                            title: `${c.id} (${c.severity})`,
                            classLabel: c.classification,
                            boxText: `[${c.bbox.join(', ')}]`,
                            lat: c.lat!,
                            lon: c.lon!,
                            timestamp: 'Multi-temporal diff',
                            source: c.source,
                          })
                        }
                      >
                        <rect
                          x={p.x - 10}
                          y={p.y - 10}
                          width={20}
                          height={20}
                          fill="var(--atlas-high)"
                          fillOpacity={0.28}
                          stroke="var(--atlas-high)"
                          strokeWidth={2}
                          strokeDasharray="3 2"
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Damage Items */}
              {layers.damage && (
                <g opacity={layerOpacity('damage')}>
                  {damageItems.map((d) => {
                    if (d.lat === null || d.lon === null) return null;
                    const p = projectToSvg(d.lat, d.lon);
                    return (
                      <g
                        key={d.id}
                        className={onSelectPopup ? 'cursor-pointer' : undefined}
                        onClick={() =>
                          onSelectPopup?.({
                            id: d.id,
                            title: `${d.id} — ${d.damageLevel.toUpperCase()}`,
                            classLabel: `${d.className}: ${d.reason}`,
                            boxText: `[${d.box2d.join(', ')}]`,
                            confidence: d.confidence,
                            lat: d.lat!,
                            lon: d.lon!,
                            timestamp: d.timestamp,
                            source: d.source,
                          })
                        }
                        onMouseEnter={() =>
                          setHoveredDetail({
                            title: `${d.id} · ${d.className}`,
                            subtitle: `${d.damageLevel.toUpperCase()} — ${d.reason}`,
                            meta: `Source: ${d.source}`,
                          })
                        }
                        onMouseLeave={() => setHoveredDetail(null)}
                      >
                        <polygon
                          points={`${p.x},${p.y - 9} ${p.x + 9},${p.y + 8} ${p.x - 9},${p.y + 8}`}
                          fill="var(--atlas-critical)"
                          stroke="var(--atlas-surface)"
                          strokeWidth={1.6}
                        />
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Georeferenced Detections + Uncertainty Circles */}
              {layers.detections && (
                <g opacity={layerOpacity('detections')}>
                  {detections.map((d) => {
                    if (d.lat === null || d.lon === null) return null;
                    const p = projectToSvg(d.lat, d.lon);
                    const rPx = Math.max(8, Math.min(26, (d.uncertaintyM ?? 4) * 1.6));
                    return (
                      <g
                        key={d.id}
                        className={onSelectPopup ? 'cursor-pointer' : undefined}
                        onClick={() =>
                          onSelectPopup?.({
                            id: d.id,
                            title: `${d.id} (${d.trackId})`,
                            classLabel: d.className,
                            boxText: `[${d.bbox.join(', ')}]`,
                            confidence: d.confidence,
                            lat: d.lat!,
                            lon: d.lon!,
                            timestamp: `T+${d.timestampSec.toFixed(1)}s (Frame ${d.frame})`,
                            source: d.source,
                            uncertaintyM: d.uncertaintyM,
                            seekTimestampSec: d.timestampSec,
                          })
                        }
                        onMouseEnter={() =>
                          setHoveredDetail({
                            title: `${d.id} · ${d.className}`,
                            subtitle: `Confidence ${(d.confidence * 100).toFixed(0)}% · T+${d.timestampSec.toFixed(1)}s`,
                            meta: d.uncertaintyM
                              ? `±${d.uncertaintyM.toFixed(1)} m uncertainty`
                              : undefined,
                          })
                        }
                        onMouseLeave={() => setHoveredDetail(null)}
                      >
                        {layers.uncertainty && (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={rPx}
                            fill="var(--atlas-teal)"
                            fillOpacity={0.12}
                            stroke="var(--atlas-teal)"
                            strokeDasharray="3 2"
                            strokeWidth={1}
                          />
                        )}
                        {d.className === 'person' ? (
                          <circle
                            cx={p.x}
                            cy={p.y}
                            r={6}
                            fill="var(--atlas-critical)"
                            stroke="var(--atlas-surface)"
                            strokeWidth={1.6}
                          />
                        ) : (
                          <polygon
                            points={`${p.x},${p.y - 7} ${p.x + 7},${p.y} ${p.x},${p.y + 7} ${p.x - 7},${p.y}`}
                            fill="var(--atlas-high)"
                            stroke="var(--atlas-surface)"
                            strokeWidth={1.6}
                          />
                        )}
                      </g>
                    );
                  })}
                </g>
              )}

              {/* Compass Rose & Scale Bar */}
              <g transform={`translate(${MARGIN_L + 22}, ${MARGIN_T + 26})`}>
                <circle
                  r="14"
                  fill="var(--atlas-surface)"
                  fillOpacity="0.92"
                  stroke="var(--atlas-rule-strong)"
                  strokeWidth="1"
                />
                <polygon points="0,-10 3,2 0,0 -3,2" fill="var(--atlas-critical)" />
                <polygon points="0,10 3,2 0,0 -3,2" fill="var(--atlas-muted)" />
                <text
                  y="-15"
                  textAnchor="middle"
                  fill="var(--atlas-ink)"
                  fontSize="9"
                  fontFamily="var(--font-mono)"
                  fontWeight="700"
                >
                  N
                </text>
              </g>

              <g transform={`translate(${MARGIN_L + 14}, ${MARGIN_T + PLOT_H - 18})`}>
                <rect
                  x="-6"
                  y="-15"
                  width={graticuleTicks.scalePx + 66}
                  height={22}
                  rx={3}
                  fill="var(--atlas-surface)"
                  fillOpacity="0.92"
                  stroke="var(--atlas-rule)"
                  strokeWidth="0.8"
                />
                <line
                  x1="0"
                  y1="0"
                  x2={graticuleTicks.scalePx}
                  y2="0"
                  stroke="var(--atlas-ink)"
                  strokeWidth="2"
                />
                <line x1="0" y1="-5" x2="0" y2="3" stroke="var(--atlas-ink)" strokeWidth="1.5" />
                <line
                  x1={graticuleTicks.scalePx}
                  y1="-5"
                  x2={graticuleTicks.scalePx}
                  y2="3"
                  stroke="var(--atlas-ink)"
                  strokeWidth="1.5"
                />
                <text
                  x={graticuleTicks.scalePx + 6}
                  y="2"
                  fill="var(--atlas-ink)"
                  fontSize="10"
                  fontFamily="var(--font-mono)"
                  fontWeight="600"
                >
                  {graticuleTicks.scaleMeters} m
                </text>
              </g>
            </g>
          </svg>

          {/* Sibling Keyboard-Operable Hotspot Layer (kept outside svg[role="img"] for WCAG / axe compliance) */}
          {(onSelectZone || (whatIfMode && onToggleRoadStatus)) && (
            <div
              role="group"
              aria-label="Keyboard map controls for zones and roads"
              className="absolute inset-0 pointer-events-none"
            >
              {onSelectZone &&
                layers.zones &&
                zones.map((z) => {
                  const c = projectToSvg(z.centroid.lat, z.centroid.lng);
                  const leftPct = (c.x / VIEW_W) * 100;
                  const topPct = (c.y / VIEW_H) * 100;
                  return (
                    <button
                      key={`kb-zone-${z.id}`}
                      type="button"
                      onClick={() => onSelectZone(z)}
                      onFocus={() =>
                        setHoveredDetail({
                          title: z.name,
                          subtitle: `Priority ${z.priorityScore.toFixed(1)}/100 · Pop ${z.population.toLocaleString()}`,
                          meta: 'Press Enter to open field dossier',
                        })
                      }
                      onBlur={() => setHoveredDetail(null)}
                      style={{ left: `${leftPct}%`, top: `${topPct}%` }}
                      aria-label={`Inspect ${z.name} dossier, priority ${z.priorityScore.toFixed(1)}`}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 w-24 h-8 rounded-[4px] opacity-0 focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-[var(--atlas-teal)] bg-transparent cursor-pointer"
                    />
                  );
                })}

              {whatIfMode &&
                onToggleRoadStatus &&
                layers.roads &&
                edges.map((e) => {
                  const from = nodeMap.get(e.from);
                  const to = nodeMap.get(e.to);
                  if (!from || !to) return null;
                  const p1 = projectToSvg(from.lat, from.lng);
                  const p2 = projectToSvg(to.lat, to.lng);
                  const midX = (p1.x + p2.x) / 2;
                  const midY = (p1.y + p2.y) / 2;
                  return (
                    <button
                      key={`kb-edge-${e.id}`}
                      type="button"
                      onClick={() => onToggleRoadStatus(e.id)}
                      onFocus={() =>
                        setHoveredDetail({
                          title: `${e.id}: ${e.name}`,
                          subtitle: `Current status: ${e.status.toUpperCase()}`,
                          meta: 'Press Enter to cycle road status',
                        })
                      }
                      onBlur={() => setHoveredDetail(null)}
                      style={{
                        left: `${(midX / VIEW_W) * 100}%`,
                        top: `${(midY / VIEW_H) * 100}%`,
                      }}
                      aria-label={`Toggle road status for ${e.name}, currently ${e.status}`}
                      className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 px-2 py-0.5 text-[10px] font-mono font-bold rounded-[3px] bg-[var(--atlas-surface)] text-[var(--atlas-ink)] border border-[var(--atlas-rule-strong)] shadow-[var(--atlas-shadow-sm)] hover:border-[var(--atlas-teal)]"
                    >
                      {e.id}
                    </button>
                  );
                })}
            </div>
          )}
        </div>
      </div>

      {/* Explicit Cartographic Integrity Footer */}
      <div className="px-3.5 py-2 border-t border-[var(--atlas-rule)] bg-[var(--atlas-surface)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--atlas-muted)]">
        <span>
          {isSimulatedDemo
            ? 'Illustrated simulated terrain & route previews — not live tracking or official survey data.'
            : 'User coordinate overlay (no invented terrain drawn) — not official survey data.'}
        </span>
        <span>WGS84 Grid · ResQAI Living Flood Atlas</span>
      </div>
    </div>
  );
}
