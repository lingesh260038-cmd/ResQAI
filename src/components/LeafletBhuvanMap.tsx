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

/**
 * Leaflet map backed strictly by a validated ISRO/NRSC Bhuvan WMS tile layer.
 * Reports `loaded` only once at least one WMS tile actually loads, and invokes
 * `onTileStatusChange('failed', ...)` if WMS tiles fail so the UI falls back to the SVG map.
 */
export default function LeafletBhuvanMap({
  wmsUrl,
  wmsLayer,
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
      attribution: 'Map imagery: ISRO / NRSC Bhuvan WMS',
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

    const nodeMap = new Map<string, RoadNode>(nodes.map((n) => [n.id, n]));

    if (layers.zones) {
      for (const z of zones) {
        const color = z.priorityScore >= 70 ? '#dc2626' : z.priorityScore >= 50 ? '#d97706' : '#0284c7';
        const poly = L.polygon(
          z.polygon.map((p) => [p.lat, p.lng] as L.LatLngExpression),
          {
            color,
            weight: 2,
            fillColor: color,
            fillOpacity: 0.22,
          },
        );
        if (layers.population) {
          poly.bindTooltip(`${z.id} (${z.priorityScore.toFixed(1)}) · Pop ${z.population.toLocaleString()}`);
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
          e.status === 'open' ? '#22c55e' : e.status === 'flooded' ? '#38bdf8' : '#ef4444';
        L.polyline(
          [
            [from.lat, from.lng],
            [to.lat, to.lng],
          ],
          {
            color,
            weight: e.status === 'blocked' ? 3 : 4,
            dashArray: e.status === 'blocked' ? '6 5' : undefined,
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
            color: '#facc15',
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
          color: '#ffffff',
          weight: 1.5,
          fillColor: '#0284c7',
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
          color: '#fb923c',
          weight: 2,
          fillColor: '#f97316',
          fillOpacity: 0.4,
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
          color: '#ffffff',
          weight: 1.5,
          fillColor: '#dc2626',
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
            color: '#38bdf8',
            weight: 1,
            fillColor: '#38bdf8',
            fillOpacity: 0.18,
          }).addTo(group);
        }
        const marker = L.circleMarker([d.lat, d.lon], {
          radius: 6,
          color: '#ffffff',
          weight: 1.5,
          fillColor: d.className === 'person' ? '#ef4444' : '#fbbf24',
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
      className="w-full h-[500px] bg-slate-900"
      aria-label="Leaflet geospatial map with ISRO NRSC Bhuvan WMS basemap"
    />
  );
}
