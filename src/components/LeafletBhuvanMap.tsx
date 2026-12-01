import L from 'leaflet';
import 'leaflet/dist/leaflet.css';
import {useEffect, useRef} from 'react';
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
import {escapeHtmlText} from '../lib/exports.ts';

export type BhuvanTileState = 'connecting' | 'loaded' | 'failed';

export interface MapPopupSelection {
  id: string;
  title: string;
  classLabel: string;
  boxText?: string;
  confidence?: number;
  lat: number;
  lon: number;
  timestamp: string;
  source: string;
  uncertaintyM?: number | null;
  seekTimestampSec?: number;
}

interface LeafletBhuvanMapProps {
  wmsUrl: string;
  wmsLayer: string;
  theme?: 'dark' | 'light';
  layers: {
    detections: boolean;
    damage: boolean;
    changes: boolean;
    zones: boolean;
    facilities: boolean;
    population: boolean;
    roads: boolean;
    routes: boolean;
    uncertainty: boolean;
  };
  zones: ZoneInfo[];
  edges: RoadEdge[];
  nodes: RoadNode[];
  facilities: Facility[];
  detections: DetectionRecord[];
  damageItems: DamageAssessmentItem[];
  changeRegions: ChangeRegion[];
  recommendations: AllocationRecommendation[];
  onTileStatusChange: (status: BhuvanTileState, notice?: string) => void;
  onSelectPopup: (popup: MapPopupSelection) => void;
}

function readAtlasToken(name: string, fallback: string): string {
  if (typeof window === 'undefined') return fallback;
  const val = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  return val || fallback;
}

/**
 * Leaflet map backed strictly by a validated ISRO/NRSC Bhuvan WMS tile layer.
 * Reports `loaded` only once at least one WMS tile actually loads, and invokes
 * `onTileStatusChange('failed', ...)` if WMS tiles fail so the UI falls back to the SVG map.
 */
export default function LeafletBhuvanMap({
  wmsUrl,
  wmsLayer,
  theme = 'dark',
  layers,
  zones,
  edges,
  nodes,
  facilities,
  detections,
  damageItems,
  changeRegions,
  recommendations,
  onTileStatusChange,
  onSelectPopup,
}: LeafletBhuvanMapProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const overlayGroupRef = useRef<L.LayerGroup | null>(null);
  const hasLoadedTileRef = useRef(false);
  const tileErrorsRef = useRef(0);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    hasLoadedTileRef.current = false;
    tileErrorsRef.current = 0;
    onTileStatusChange('connecting');

    const center = zones[0]?.centroid ?? {lat: 13.0145, lng: 80.233};
    const map = L.map(el, {
      center: [center.lat, center.lng],
      zoom: 15,
      attributionControl: true,
    });
    mapRef.current = map;

    const wmsLayerInstance = L.tileLayer.wms(wmsUrl, {
      layers: wmsLayer,
      format: 'image/png',
      transparent: false,
      version: '1.1.1',
      attribution: 'Map imagery: ISRO / NRSC Bhuvan WMS (operational overlay not official survey data)',
    });

    wmsLayerInstance.on('tileload', () => {
      if (!hasLoadedTileRef.current) {
        hasLoadedTileRef.current = true;
        onTileStatusChange('loaded');
      }
    });

    wmsLayerInstance.on('tileerror', () => {
      tileErrorsRef.current += 1;
      if (!hasLoadedTileRef.current && tileErrorsRef.current >= 2) {
        onTileStatusChange(
          'failed',
          'ISRO / NRSC Bhuvan WMS tiles failed to load; switched automatically to the built-in SVG map.',
        );
      }
    });

    const loadTimer = window.setTimeout(() => {
      if (!hasLoadedTileRef.current) {
        onTileStatusChange(
          'failed',
          'ISRO / NRSC Bhuvan WMS did not return tiles within timeout; switched automatically to the built-in SVG map.',
        );
      }
    }, 8000);

    wmsLayerInstance.addTo(map);

    const overlayGroup = L.layerGroup().addTo(map);
    overlayGroupRef.current = overlayGroup;

    return () => {
      window.clearTimeout(loadTimer);
      map.remove();
      mapRef.current = null;
      overlayGroupRef.current = null;
    };
  }, [wmsUrl, wmsLayer, onTileStatusChange]);

  useEffect(() => {
    const group = overlayGroupRef.current;
    if (!group) return;
    group.clearLayers();

    const colors = {
      teal: readAtlasToken('--atlas-teal', theme === 'dark' ? '#6FD3BC' : '#14594D'),
      critical: readAtlasToken('--atlas-critical', theme === 'dark' ? '#FF8A6B' : '#A8321A'),
      high: readAtlasToken('--atlas-high', theme === 'dark' ? '#F2B84B' : '#8A4B00'),
      route: readAtlasToken('--atlas-route', theme === 'dark' ? '#E79AC4' : '#6E1F4B'),
      safe: readAtlasToken('--atlas-safe', theme === 'dark' ? '#9BD08A' : '#2F6130'),
      surface: readAtlasToken('--atlas-surface', theme === 'dark' ? '#1B2620' : '#FFFBF2'),
    };

    const nodeMap = new Map<string, RoadNode>(nodes.map((n) => [n.id, n]));

    if (layers.zones) {
      for (const z of zones) {
        const color =
          z.priorityScore >= 70
            ? colors.critical
            : z.priorityScore >= 50
              ? colors.high
              : colors.teal;
        const dashArray =
          z.priorityScore >= 70 ? undefined : z.priorityScore >= 50 ? '6 3' : '3 3';
        const poly = L.polygon(
          z.polygon.map((p) => [p.lat, p.lng] as L.LatLngExpression),
          {
            color,
            weight: 2,
            dashArray,
            fillColor: color,
            fillOpacity: 0.22,
          },
        );
        if (layers.population) {
          poly.bindTooltip(
            `${escapeHtmlText(z.id)} (${escapeHtmlText(z.priorityScore.toFixed(1))}) · Pop ${escapeHtmlText(z.population.toLocaleString())}`,
          );
        }
        poly.addTo(group);
      }
    }

    if (layers.roads) {
      for (const e of edges) {
        const from = nodeMap.get(e.from);
        const to = nodeMap.get(e.to);
        if (!from || !to) continue;
        const color =
          e.status === 'open'
            ? colors.safe
            : e.status === 'flooded'
              ? colors.teal
              : colors.critical;
        L.polyline(
          [
            [from.lat, from.lng],
            [to.lat, to.lng],
          ],
          {
            color,
            weight: e.status === 'blocked' ? 3 : 4,
            dashArray:
              e.status === 'blocked' ? '3 5' : e.status === 'flooded' ? '8 4' : undefined,
          },
        ).addTo(group);
      }
    }

    if (layers.routes) {
      for (const r of recommendations) {
        if (!r.reachable || r.routeCoords.length < 2) continue;
        L.polyline(
          r.routeCoords.map((c) => [c.lat, c.lng] as L.LatLngExpression),
          {
            color: colors.route,
            weight: 4,
            dashArray: '5 5',
          },
        ).addTo(group);
      }
    }

    if (layers.facilities) {
      for (const f of facilities) {
        const marker = L.circleMarker([f.lat, f.lng], {
          radius: 7,
          color: colors.surface,
          weight: 1.5,
          fillColor: colors.teal,
          fillOpacity: 1,
        });
        marker.on('click', () =>
          onSelectPopup({
            id: f.id,
            title: f.name,
            classLabel: `${f.type} · ${f.status}`,
            lat: f.lat,
            lon: f.lng,
            timestamp: 'Static Facility GIS',
            source: 'COMPUTED',
          }),
        );
        marker.addTo(group);
      }
    }

    if (layers.changes) {
      for (const c of changeRegions) {
        if (c.lat === null || c.lon === null) continue;
        const marker = L.circleMarker([c.lat, c.lon], {
          radius: 8,
          color: colors.high,
          weight: 2,
          fillColor: colors.high,
          fillOpacity: 0.35,
        });
        marker.on('click', () =>
          onSelectPopup({
            id: c.id,
            title: `${c.id} (${c.severity})`,
            classLabel: c.classification,
            boxText: `[${c.bbox.join(', ')}]`,
            lat: c.lat!,
            lon: c.lon!,
            timestamp: 'Multi-temporal diff',
            source: c.source,
          }),
        );
        marker.addTo(group);
      }
    }

    if (layers.damage) {
      for (const d of damageItems) {
        if (d.lat === null || d.lon === null) continue;
        const marker = L.circleMarker([d.lat, d.lon], {
          radius: 7,
          color: colors.surface,
          weight: 1.5,
          fillColor: colors.critical,
          fillOpacity: 0.95,
        });
        marker.on('click', () =>
          onSelectPopup({
            id: d.id,
            title: `${d.id} — ${d.damageLevel.toUpperCase()}`,
            classLabel: `${d.className}: ${d.reason}`,
            boxText: `[${d.box2d.join(', ')}]`,
            confidence: d.confidence,
            lat: d.lat!,
            lon: d.lon!,
            timestamp: d.timestamp,
            source: d.source,
          }),
        );
        marker.addTo(group);
      }
    }

    if (layers.detections) {
      for (const d of detections) {
        if (d.lat === null || d.lon === null) continue;
        if (layers.uncertainty) {
          L.circle([d.lat, d.lon], {
            radius: d.uncertaintyM ?? 5,
            color: colors.teal,
            weight: 1,
            dashArray: '3 2',
            fillColor: colors.teal,
            fillOpacity: 0.16,
          }).addTo(group);
        }
        const marker = L.circleMarker([d.lat, d.lon], {
          radius: 6,
          color: colors.surface,
          weight: 1.5,
          fillColor: d.className === 'person' ? colors.critical : colors.high,
          fillOpacity: 1,
        });
        marker.on('click', () =>
          onSelectPopup({
            id: d.id,
            title: `${d.id} (${d.trackId})`,
            classLabel: d.className,
            boxText: `[${d.bbox.join(', ')}]`,
            confidence: d.confidence,
            lat: d.lat!,
            lon: d.lon!,
            timestamp: `T+${d.timestampSec.toFixed(1)}s`,
            source: d.source,
            uncertaintyM: d.uncertaintyM,
            seekTimestampSec: d.timestampSec,
          }),
        );
        marker.addTo(group);
      }
    }
  }, [
    theme,
    layers,
    zones,
    edges,
    nodes,
    facilities,
    detections,
    damageItems,
    changeRegions,
    recommendations,
    onSelectPopup,
  ]);

  return (
    <div
      ref={containerRef}
      data-testid="leaflet-bhuvan-container"
      className="w-full h-[500px] bg-[var(--atlas-bg)] border border-[var(--atlas-rule-strong)]"
      aria-label="Leaflet geospatial map with ISRO NRSC Bhuvan WMS basemap"
    />
  );
}
