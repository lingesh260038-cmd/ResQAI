import {useMemo, useState} from 'react';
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
import type {MapPopupSelection} from './LeafletBhuvanMap.tsx';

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
  layers?: Partial<SurveyMapLayers>;
  selectedZoneId?: string | null;
  onSelectZone?: (zone: ZoneInfo) => void;
  onSelectPopup?: (popup: MapPopupSelection) => void;
  heightClass?: string;
}

const VIEW_W = 960;
const VIEW_H = 560;
const MARGIN_L = 62;
const MARGIN_R = 24;
const MARGIN_T = 30;
const MARGIN_B = 40;
const PLOT_W = VIEW_W - MARGIN_L - MARGIN_R;
const PLOT_H = VIEW_H - MARGIN_T - MARGIN_B;

export function SurveyMapFrame({
  zones,
  edges,
  nodes,
  facilities,
  detections,
  damageItems,
  changeRegions,
  recommendations,
  layers: layerOverrides,
  selectedZoneId,
  onSelectZone,
  onSelectPopup,
  heightClass = 'h-[460px] lg:h-[500px]',
}: SurveyMapFrameProps) {
  const [svgZoom, setSvgZoom] = useState(1);
  const layers = {...DEFAULT_LAYERS, ...layerOverrides};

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
    const padLat = Math.max(0.002, (Math.max(...lats) - Math.min(...lats)) * 0.16);
    const padLng = Math.max(0.002, (Math.max(...lngs) - Math.min(...lngs)) * 0.16);
    return {
      minLat: Math.min(...lats) - padLat,
      maxLat: Math.max(...lats) + padLat,
      minLng: Math.min(...lngs) - padLng,
      maxLng: Math.max(...lngs) + padLng,
    };
  }, [nodes, facilities, zones, detections]);

  const projectToSvg = (lat: number, lng: number): {x: number; y: number} => {
    const x =
      MARGIN_L +
      ((lng - bounds.minLng) / Math.max(1e-6, bounds.maxLng - bounds.minLng)) * PLOT_W;
    const y =
      MARGIN_T +
      PLOT_H -
      ((lat - bounds.minLat) / Math.max(1e-6, bounds.maxLat - bounds.minLat)) * PLOT_H;
    return {x, y};
  };

  const nodeMap = useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);

  const graticuleTicks = useMemo(() => {
    const cols = 4;
    const rows = 4;
    const lngTicks = Array.from({length: cols + 1}, (_, i) => {
      const ratio = i / cols;
      return {
        x: MARGIN_L + ratio * PLOT_W,
        label: `${(bounds.minLng + ratio * (bounds.maxLng - bounds.minLng)).toFixed(4)}°E`,
      };
    });
    const latTicks = Array.from({length: rows + 1}, (_, i) => {
      const ratio = i / rows;
      return {
        y: MARGIN_T + PLOT_H - ratio * PLOT_H,
        label: `${(bounds.minLat + ratio * (bounds.maxLat - bounds.minLat)).toFixed(4)}°N`,
      };
    });

    // Scale bar calculation for 500 m
    const midLat = (bounds.minLat + bounds.maxLat) / 2;
    const metersPerDegLng = 111320 * Math.cos((midLat * Math.PI) / 180);
    const spanMeters = (bounds.maxLng - bounds.minLng) * metersPerDegLng;
    const scaleMeters = spanMeters > 2200 ? 500 : 250;
    const scalePx = Math.max(40, Math.min(180, (scaleMeters / Math.max(100, spanMeters)) * PLOT_W));

    return {lngTicks, latTicks, scaleMeters, scalePx};
  }, [bounds]);

  return (
    <div className="relative bg-[var(--atlas-bg)] border border-[var(--atlas-rule-strong)] rounded-[3px]">
      {/* Zoom controls */}
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center border border-[var(--atlas-rule-strong)] bg-[var(--atlas-surface)] rounded-[2px]">
        <button
          type="button"
          onClick={() => setSvgZoom((z) => Math.max(0.8, Number((z - 0.2).toFixed(1))))}
          className="px-2.5 py-1 text-xs font-mono text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)] min-h-[32px]"
          aria-label="Zoom out map"
        >
          -
        </button>
        <span className="text-xs font-mono tabular-nums text-[var(--atlas-muted)] px-2 border-x border-[var(--atlas-rule)]">
          {svgZoom.toFixed(1)}x
        </span>
        <button
          type="button"
          onClick={() => setSvgZoom((z) => Math.min(2.2, Number((z + 0.2).toFixed(1))))}
          className="px-2.5 py-1 text-xs font-mono text-[var(--atlas-ink)] hover:bg-[var(--atlas-surface-alt)] min-h-[32px]"
          aria-label="Zoom in map"
        >
          +
        </button>
      </div>

      <div className="overflow-auto">
        <svg
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          className={`w-full ${heightClass} block select-none`}
          style={{transform: `scale(${svgZoom})`, transformOrigin: 'center'}}
          role="img"
          aria-label="Built-in tactical flood disaster map showing zones, roads, routes, facilities, and detections"
        >
          <defs>
            <pattern id="atlas-hatch-zone" width="8" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
              <line x1="0" y1="0" x2="0" y2="8" stroke="var(--atlas-critical)" strokeOpacity="0.22" strokeWidth="1.5" />
            </pattern>
            <clipPath id="atlas-plot-clip">
              <rect x={MARGIN_L} y={MARGIN_T} width={PLOT_W} height={PLOT_H} />
            </clipPath>
          </defs>

          {/* Paper / Field Background */}
          <rect width={VIEW_W} height={VIEW_H} fill="var(--atlas-bg)" />
          <rect
            x={MARGIN_L}
            y={MARGIN_T}
            width={PLOT_W}
            height={PLOT_H}
            fill="var(--atlas-surface)"
            stroke="var(--atlas-rule-strong)"
            strokeWidth="1.5"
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
                strokeWidth="0.8"
                strokeDasharray="2 3"
              />
              <line x1={t.x} y1={MARGIN_T - 5} x2={t.x} y2={MARGIN_T} stroke="var(--atlas-ink)" strokeWidth="1" />
              <line
                x1={t.x}
                y1={MARGIN_T + PLOT_H}
                x2={t.x}
                y2={MARGIN_T + PLOT_H + 5}
                stroke="var(--atlas-ink)"
                strokeWidth="1"
              />
              <text
                x={t.x}
                y={MARGIN_T - 9}
                textAnchor="middle"
                fill="var(--atlas-muted)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {t.label}
              </text>
              <text
                x={t.x}
                y={MARGIN_T + PLOT_H + 17}
                textAnchor="middle"
                fill="var(--atlas-muted)"
                fontSize="10"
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
                strokeWidth="0.8"
                strokeDasharray="2 3"
              />
              <line x1={MARGIN_L - 5} y1={t.y} x2={MARGIN_L} y2={t.y} stroke="var(--atlas-ink)" strokeWidth="1" />
              <line
                x1={MARGIN_L + PLOT_W}
                y1={t.y}
                x2={MARGIN_L + PLOT_W + 5}
                y2={t.y}
                stroke="var(--atlas-ink)"
                strokeWidth="1"
              />
              <text
                x={MARGIN_L - 8}
                y={t.y + 3}
                textAnchor="end"
                fill="var(--atlas-muted)"
                fontSize="10"
                fontFamily="var(--font-mono)"
              >
                {t.label}
              </text>
            </g>
          ))}

          <g clipPath="url(#atlas-plot-clip)">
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
                const strokeColor =
                  z.priorityScore >= 70
                    ? 'var(--atlas-critical)'
                    : z.priorityScore >= 50
                      ? 'var(--atlas-high)'
                      : 'var(--atlas-teal)';
                const isSelected = selectedZoneId === z.id;
                const dash =
                  z.priorityScore >= 70 ? undefined : z.priorityScore >= 50 ? '7 3' : '3 3';
                return (
                  <g
                    key={z.id}
                    className={onSelectZone ? 'cursor-pointer' : undefined}
                    onClick={() => onSelectZone?.(z)}
                  >
                    <polygon
                      points={pts}
                      fill={strokeColor}
                      fillOpacity={isSelected ? 0.24 : 0.13}
                      stroke={strokeColor}
                      strokeWidth={isSelected ? 3 : 1.75}
                      strokeDasharray={dash}
                    />
                    {z.priorityScore >= 70 && (
                      <polygon points={pts} fill="url(#atlas-hatch-zone)" pointerEvents="none" />
                    )}
                    {/* High-contrast label plate */}
                    <rect
                      x={center.x - 56}
                      y={center.y - 20}
                      width={112}
                      height={layers.population ? 34 : 20}
                      rx={2}
                      fill="var(--atlas-surface)"
                      fillOpacity={0.94}
                      stroke={strokeColor}
                      strokeWidth={1}
                    />
                    <text
                      x={center.x}
                      y={center.y - 6}
                      textAnchor="middle"
                      fill="var(--atlas-ink)"
                      fontSize="11"
                      fontWeight="700"
                      fontFamily="var(--font-mono)"
                    >
                      {z.id} · {z.priorityScore.toFixed(1)}
                    </text>
                    {layers.population && (
                      <text
                        x={center.x}
                        y={center.y + 8}
                        textAnchor="middle"
                        fill="var(--atlas-muted)"
                        fontSize="10"
                        fontFamily="var(--font-sans)"
                      >
                        Pop {z.population.toLocaleString()}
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
                    ? 'var(--atlas-safe)'
                    : e.status === 'flooded'
                      ? 'var(--atlas-teal)'
                      : 'var(--atlas-critical)';
                const midX = (p1.x + p2.x) / 2;
                const midY = (p1.y + p2.y) / 2;
                return (
                  <g key={e.id}>
                    <line
                      x1={p1.x}
                      y1={p1.y}
                      x2={p2.x}
                      y2={p2.y}
                      stroke={stroke}
                      strokeWidth={e.status === 'blocked' ? 2.8 : 3.5}
                      strokeDasharray={
                        e.status === 'blocked'
                          ? '3 4'
                          : e.status === 'flooded'
                            ? '8 4'
                            : undefined
                      }
                    />
                    {e.status === 'blocked' && (
                      <g stroke="var(--atlas-critical)" strokeWidth="2.2">
                        <line x1={midX - 5} y1={midY - 5} x2={midX + 5} y2={midY + 5} />
                        <line x1={midX + 5} y1={midY - 5} x2={midX - 5} y2={midY + 5} />
                      </g>
                    )}
                  </g>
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
                  const endPt = projectToSvg(
                    r.routeCoords[r.routeCoords.length - 1].lat,
                    r.routeCoords[r.routeCoords.length - 1].lng,
                  );
                  return (
                    <g key={r.id}>
                      <polyline
                        points={pts}
                        fill="none"
                        stroke="var(--atlas-route)"
                        strokeWidth={3}
                        strokeDasharray="6 4"
                      />
                      <circle
                        cx={endPt.x}
                        cy={endPt.y}
                        r={4}
                        fill="var(--atlas-route)"
                        stroke="var(--atlas-surface)"
                        strokeWidth={1.2}
                      />
                    </g>
                  );
                })}

            {/* Facilities */}
            {layers.facilities &&
              facilities.map((f) => {
                const p = projectToSvg(f.lat, f.lng);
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
                  >
                    <rect
                      x={p.x - 8}
                      y={p.y - 8}
                      width={16}
                      height={16}
                      rx={2}
                      fill="var(--atlas-teal)"
                      stroke="var(--atlas-surface)"
                      strokeWidth={1.5}
                    />
                    <rect
                      x={p.x + 11}
                      y={p.y - 7}
                      width={f.type.length * 6.5 + 8}
                      height={14}
                      rx={2}
                      fill="var(--atlas-surface)"
                      fillOpacity={0.9}
                      stroke="var(--atlas-rule)"
                      strokeWidth={0.8}
                    />
                    <text
                      x={p.x + 15}
                      y={p.y + 3}
                      fill="var(--atlas-ink)"
                      fontSize="10"
                      fontFamily="var(--font-mono)"
                      fontWeight="600"
                    >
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

            {/* Damage Items */}
            {layers.damage &&
              damageItems.map((d) => {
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
                  >
                    <polygon
                      points={`${p.x},${p.y - 9} ${p.x + 9},${p.y + 8} ${p.x - 9},${p.y + 8}`}
                      fill="var(--atlas-critical)"
                      stroke="var(--atlas-surface)"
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
                        strokeWidth={1.5}
                      />
                    ) : (
                      <polygon
                        points={`${p.x},${p.y - 7} ${p.x + 7},${p.y} ${p.x},${p.y + 7} ${p.x - 7},${p.y}`}
                        fill="var(--atlas-high)"
                        stroke="var(--atlas-surface)"
                        strokeWidth={1.5}
                      />
                    )}
                  </g>
                );
              })}

            {/* Compass Rose & Scale Bar inside plot bottom-left / top-left */}
            <g transform={`translate(${MARGIN_L + 22}, ${MARGIN_T + 26})`}>
              <circle r="14" fill="var(--atlas-surface)" fillOpacity="0.92" stroke="var(--atlas-rule-strong)" strokeWidth="1" />
              <polygon points="0,-10 3,2 0,0 -3,2" fill="var(--atlas-critical)" />
              <polygon points="0,10 3,2 0,0 -3,2" fill="var(--atlas-muted)" />
              <text y="-15" textAnchor="middle" fill="var(--atlas-ink)" fontSize="9" fontFamily="var(--font-mono)" fontWeight="700">
                N
              </text>
            </g>

            <g transform={`translate(${MARGIN_L + 14}, ${MARGIN_T + PLOT_H - 18})`}>
              <rect
                x="-6"
                y="-15"
                width={graticuleTicks.scalePx + 66}
                height={22}
                rx={2}
                fill="var(--atlas-surface)"
                fillOpacity="0.92"
                stroke="var(--atlas-rule)"
                strokeWidth="0.8"
              />
              <line x1="0" y1="0" x2={graticuleTicks.scalePx} y2="0" stroke="var(--atlas-ink)" strokeWidth="2" />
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
      </div>

      {/* Explicit Cartographic Integrity Footer */}
      <div className="px-3 py-1.5 border-t border-[var(--atlas-rule)] bg-[var(--atlas-surface)] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[var(--atlas-muted)]">
        <span>Schematic coordinates &amp; computed/simulated overlays — not official survey data.</span>
        <span>WGS84 Grid · ResQAI Field Atlas</span>
      </div>
    </div>
  );
}
