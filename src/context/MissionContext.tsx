import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import type {
  AgentTraceStep,
  AllocationRecommendation,
  AppRuntimeConfig,
  CameraIntrinsics,
  ChangeRegion,
  DamageAssessmentItem,
  DecisionLogEntry,
  DecisionStatus,
  DetectionRecord,
  Facility,
  GroundTruthPoint,
  NmeaFixRecord,
  PageId,
  PriorityWeights,
  ResourceStock,
  RoadEdge,
  RoadNode,
  RoadStatus,
  TelemetrySample,
  UnmetNeed,
  ZoneInfo,
} from '../../shared/types.ts';
import { allocateResources } from '../lib/allocation.ts';
import { createDemoFloodScenario, generateSyntheticUavVideoBlob } from '../lib/demoGenerator.ts';
import { fuseNmeaWithAttitudeTelemetry } from '../lib/nmea.ts';
import { DEFAULT_PRIORITY_WEIGHTS, scoreZones } from '../lib/scoring.ts';

interface MissionContextValue {
  activePage: PageId;
  setActivePage: (page: PageId) => void;
  theme: 'dark' | 'light';
  toggleTheme: () => void;
  lowConnectivity: boolean;
  setLowConnectivity: (v: boolean) => void;
  runtimeConfig: AppRuntimeConfig | null;
  refreshConfig: () => Promise<void>;

  scenarioLoaded: boolean;
  isSimulatedDemo: boolean;
  setIsSimulatedDemo: (v: boolean) => void;
  missionName: string;
  beforeImageUrl: string | null;
  afterImageUrl: string | null;
  sarPreviewUrl: string | null;
  uavVideoUrl: string | null;
  gsdMetersPerPixel: number | null;
  setBeforeImageUrl: (url: string | null) => void;
  setAfterImageUrl: (url: string | null) => void;
  setSarPreviewUrl: (url: string | null) => void;
  setUavVideoUrl: (url: string | null) => void;
  setGsdMetersPerPixel: (gsd: number | null) => void;

  intrinsics: CameraIntrinsics | null;
  setIntrinsics: (intrinsics: CameraIntrinsics) => void;
  telemetry: TelemetrySample[];
  setTelemetry: (samples: TelemetrySample[]) => void;

  nmeaFixes: NmeaFixRecord[];
  setNmeaFixes: (fixes: NmeaFixRecord[]) => void;
  nmeaRawText: string | null;
  setNmeaRawText: (raw: string | null) => void;
  nmeaNeedsDate: boolean;
  setNmeaNeedsDate: (v: boolean) => void;
  nmeaManualDate: string;
  setNmeaManualDate: (v: string) => void;
  nmeaStatusSummary: string | null;
  setNmeaStatusSummary: (v: string | null) => void;
  fuseNmeaPositionIntoTelemetry: (
    fixesOverride?: NmeaFixRecord[],
    attitudeOverride?: TelemetrySample[],
  ) => { ok: boolean; message: string };

  detections: DetectionRecord[];
  setDetections: React.Dispatch<React.SetStateAction<DetectionRecord[]>>;
  damageItems: DamageAssessmentItem[];
  setDamageItems: React.Dispatch<React.SetStateAction<DamageAssessmentItem[]>>;
  changeRegions: ChangeRegion[];
  setChangeRegions: React.Dispatch<React.SetStateAction<ChangeRegion[]>>;

  zones: ZoneInfo[];
  setZones: React.Dispatch<React.SetStateAction<ZoneInfo[]>>;
  facilities: Facility[];
  setFacilities: React.Dispatch<React.SetStateAction<Facility[]>>;
  nodes: RoadNode[];
  setNodes: React.Dispatch<React.SetStateAction<RoadNode[]>>;
  edges: RoadEdge[];
  setEdges: React.Dispatch<React.SetStateAction<RoadEdge[]>>;
  baselineEdges: RoadEdge[];
  baselineRecommendations: AllocationRecommendation[];
  resetRoadWhatIf: () => void;
  resources: ResourceStock[];
  setResources: React.Dispatch<React.SetStateAction<ResourceStock[]>>;
  groundTruth: GroundTruthPoint[];
  setGroundTruth: React.Dispatch<React.SetStateAction<GroundTruthPoint[]>>;

  priorityWeights: PriorityWeights;
  setPriorityWeights: (w: PriorityWeights) => void;
  recommendations: AllocationRecommendation[];
  unmetNeeds: UnmetNeed[];
  decisionLog: DecisionLogEntry[];
  decideRecommendation: (
    recId: string,
    status: DecisionStatus,
    reason: string,
    editedUnits?: number,
  ) => void;

  updateEdgeStatus: (edgeId: string, status: RoadStatus) => void;
  updateResourceQuantity: (resourceId: string, totalAvailable: number) => void;

  agentTrace: AgentTraceStep[];
  criticVerified: boolean | null;
  analysisRunning: boolean;
  analysisStatusText: string;
  analysisError: string | null;

  animationsPaused: boolean;
  toggleAnimationsPaused: () => void;
  tabHidden: boolean;

  seekVideoTimeSec: number | null;
  jumpToVideoTimestamp: (timestampSec: number) => void;
  clearSeekVideoTime: () => void;

  guidedDemoActive: boolean;
  guidedDemoStep: number;
  startGuidedDemo: () => void;
  setGuidedDemoStep: (step: number) => void;
  stopGuidedDemo: () => void;

  loadDemoScenario: () => Promise<void>;
  runFullAnalysis: () => Promise<void>;
}

const MissionContext = createContext<MissionContextValue | null>(null);

export const GUIDED_DEMO_STEPS: Array<{
  page: PageId;
  title: string;
  note: string;
}> = [
  {
    page: 'overview',
    title: '1. Mission Overview',
    note: 'ResQAI simulated flood corridor: 4 zones, 16,500 residents, collapsed bridge, and staged NDRF/boat inventory.',
  },
  {
    page: 'uav',
    title: '2. On-Device UAV Detection',
    note: 'MediaPipe EfficientDet-Lite0 detects persons/vehicles in-browser with IoU tracking and ENU georeferencing.',
  },
  {
    page: 'damage',
    title: '3. Multimodal Damage Assessment',
    note: 'Gemini evaluates buildings, bridges, roads, and flood plumes with normalized [ymin,xmin,ymax,xmax] boxes.',
  },
  {
    page: 'change',
    title: '4. Multi-Temporal Change Detection',
    note: 'Web Worker aligns 3-point affine pairs, normalizes brightness, and clusters change regions into m².',
  },
  {
    page: 'map',
    title: '5. Live Tactical Map',
    note: 'View zones, flooded/blocked corridors, uncertainty circles, and click any detection to seek the UAV video.',
  },
  {
    page: 'agents',
    title: '6. Six-Agent Command Room',
    note: 'Watch 6 specialized agents call server tools, verify claims via the Critic, and answer Ask the Mission.',
  },
  {
    page: 'priorities',
    title: '7. Priorities, What-If & Approvals',
    note: 'Test blocking a road, inspect "Why this zone?", approve/reject dispatches, then export reports.',
  },
];

export function MissionProvider({ children }: { children: React.ReactNode }) {
  const [activePage, setActivePage] = useState<PageId>('overview');
  const [theme, setTheme] = useState<'dark' | 'light'>('light');
  const [lowConnectivity, setLowConnectivity] = useState<boolean>(false);
  const [runtimeConfig, setRuntimeConfig] = useState<AppRuntimeConfig | null>(null);

  const [scenarioLoaded, setScenarioLoaded] = useState(false);
  const [isSimulatedDemo, setIsSimulatedDemo] = useState(false);
  const [missionName, setMissionName] = useState('No active mission loaded');
  const [beforeImageUrl, setBeforeImageUrl] = useState<string | null>(null);
  const [afterImageUrl, setAfterImageUrl] = useState<string | null>(null);
  const [sarPreviewUrl, setSarPreviewUrl] = useState<string | null>(null);
  const [uavVideoUrl, setUavVideoUrlState] = useState<string | null>(null);
  const previousVideoBlobUrlRef = useRef<string | null>(null);
  const [gsdMetersPerPixel, setGsdMetersPerPixel] = useState<number | null>(0.45);

  const [intrinsics, setIntrinsics] = useState<CameraIntrinsics | null>(null);
  const [telemetry, setTelemetry] = useState<TelemetrySample[]>([]);
  const [nmeaFixes, setNmeaFixes] = useState<NmeaFixRecord[]>([]);
  const [nmeaRawText, setNmeaRawText] = useState<string | null>(null);
  const [nmeaNeedsDate, setNmeaNeedsDate] = useState<boolean>(false);
  const [nmeaManualDate, setNmeaManualDate] = useState<string>('');
  const [nmeaStatusSummary, setNmeaStatusSummary] = useState<string | null>(null);
  const [detections, setDetections] = useState<DetectionRecord[]>([]);
  const [damageItems, setDamageItems] = useState<DamageAssessmentItem[]>([]);
  const [changeRegions, setChangeRegions] = useState<ChangeRegion[]>([]);

  const [zones, setZones] = useState<ZoneInfo[]>([]);
  const [facilities, setFacilities] = useState<Facility[]>([]);
  const [nodes, setNodes] = useState<RoadNode[]>([]);
  const [edges, setEdges] = useState<RoadEdge[]>([]);
  const [baselineEdges, setBaselineEdges] = useState<RoadEdge[]>([]);
  const [baselineRecommendations, setBaselineRecommendations] = useState<
    AllocationRecommendation[]
  >([]);
  const [resources, setResources] = useState<ResourceStock[]>([]);
  const [groundTruth, setGroundTruth] = useState<GroundTruthPoint[]>([]);

  const [priorityWeights, setPriorityWeightsState] =
    useState<PriorityWeights>(DEFAULT_PRIORITY_WEIGHTS);
  const [recommendations, setRecommendations] = useState<AllocationRecommendation[]>([]);
  const [unmetNeeds, setUnmetNeeds] = useState<UnmetNeed[]>([]);
  const [decisionLog, setDecisionLog] = useState<DecisionLogEntry[]>([]);

  const [agentTrace, setAgentTrace] = useState<AgentTraceStep[]>([]);
  const [criticVerified, setCriticVerified] = useState<boolean | null>(null);
  const [analysisRunning, setAnalysisRunning] = useState(false);
  const [analysisStatusText, setAnalysisStatusText] = useState('');
  const [analysisError, setAnalysisError] = useState<string | null>(null);

  const [animationsPaused, setAnimationsPaused] = useState(false);
  const [tabHidden, setTabHidden] = useState(
    typeof document !== 'undefined' ? document.visibilityState === 'hidden' : false,
  );

  const [seekVideoTimeSec, setSeekVideoTimeSec] = useState<number | null>(null);
  const [guidedDemoActive, setGuidedDemoActive] = useState(false);
  const [guidedDemoStep, setGuidedDemoStepState] = useState(0);

  const setUavVideoUrl = useCallback((url: string | null) => {
    if (previousVideoBlobUrlRef.current && previousVideoBlobUrlRef.current.startsWith('blob:')) {
      URL.revokeObjectURL(previousVideoBlobUrlRef.current);
    }
    previousVideoBlobUrlRef.current = url;
    setUavVideoUrlState(url);
  }, []);

  useEffect(() => {
    return () => {
      if (previousVideoBlobUrlRef.current && previousVideoBlobUrlRef.current.startsWith('blob:')) {
        URL.revokeObjectURL(previousVideoBlobUrlRef.current);
      }
    };
  }, []);

  useEffect(() => {
    const onVisibility = () => {
      setTabHidden(document.visibilityState === 'hidden');
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => document.removeEventListener('visibilitychange', onVisibility);
  }, []);

  const toggleAnimationsPaused = useCallback(() => {
    setAnimationsPaused((p) => !p);
  }, []);

  useEffect(() => {
    const root = document.documentElement;
    if (theme === 'dark') {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [theme]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  }, []);

  const refreshConfig = useCallback(async () => {
    try {
      const resp = await fetch('/api/config');
      if (resp.ok) {
        const data = (await resp.json()) as AppRuntimeConfig;
        setRuntimeConfig(data);
      }
    } catch {
      // Keep running in offline/fallback mode if config endpoint is temporarily unreachable
    }
  }, []);

  useEffect(() => {
    void refreshConfig();
  }, [refreshConfig]);

  const recomputePlan = useCallback(
    (
      nextZones: ZoneInfo[],
      nextResources: ResourceStock[],
      nextNodes: RoadNode[],
      nextEdges: RoadEdge[],
      weights: PriorityWeights,
    ) => {
      const scored = scoreZones(nextZones, weights);
      const plan = allocateResources(scored, nextResources, nextNodes, nextEdges);
      setZones(scored);
      setRecommendations(plan.recommendations);
      setUnmetNeeds(plan.unmetNeeds);
    },
    [],
  );

  const setPriorityWeights = useCallback(
    (w: PriorityWeights) => {
      setPriorityWeightsState(w);
      if (zones.length > 0) {
        recomputePlan(zones, resources, nodes, edges, w);
      }
    },
    [zones, resources, nodes, edges, recomputePlan],
  );

  const updateEdgeStatus = useCallback(
    (edgeId: string, status: RoadStatus) => {
      if (baselineEdges.length === 0 && edges.length > 0) {
        setBaselineEdges(edges);
        setBaselineRecommendations(recommendations);
      }
      const nextEdges = edges.map((e) => (e.id === edgeId ? { ...e, status } : e));
      setEdges(nextEdges);
      recomputePlan(zones, resources, nodes, nextEdges, priorityWeights);
    },
    [
      edges,
      baselineEdges.length,
      recommendations,
      zones,
      resources,
      nodes,
      priorityWeights,
      recomputePlan,
    ],
  );

  const resetRoadWhatIf = useCallback(() => {
    if (baselineEdges.length === 0) return;
    setEdges(baselineEdges);
    recomputePlan(zones, resources, nodes, baselineEdges, priorityWeights);
  }, [baselineEdges, zones, resources, nodes, priorityWeights, recomputePlan]);

  const updateResourceQuantity = useCallback(
    (resourceId: string, totalAvailable: number) => {
      const nextResources = resources.map((r) =>
        r.id === resourceId ? { ...r, totalAvailable: Math.max(0, totalAvailable) } : r,
      );
      setResources(nextResources);
      recomputePlan(zones, nextResources, nodes, edges, priorityWeights);
    },
    [resources, zones, nodes, edges, priorityWeights, recomputePlan],
  );

  const decideRecommendation = useCallback(
    (recId: string, status: DecisionStatus, reason: string, editedUnits?: number) => {
      const existing = recommendations.find((rec) => rec.id === recId);
      if (!existing) return;

      const timestamp = new Date().toISOString();
      const updatedUnits =
        editedUnits !== undefined ? Math.max(1, editedUnits) : existing.unitsAssigned;
      const updated: AllocationRecommendation = {
        ...existing,
        unitsAssigned: updatedUnits,
        decisionStatus: status,
        operatorReason: reason,
        decidedAt: timestamp,
      };

      setRecommendations((prev) => prev.map((rec) => (rec.id === recId ? updated : rec)));
      setDecisionLog((prev) => [
        {
          id: `LOG-${String(prev.length + 1).padStart(3, '0')}`,
          recommendationId: updated.id,
          action: status,
          reason: reason || `Operator ${status}`,
          timestamp,
          resourceName: updated.resourceName,
          zoneName: updated.zoneName,
          unitsAssigned: updated.unitsAssigned,
        },
        ...prev,
      ]);
    },
    [recommendations],
  );

  const loadDemoScenario = useCallback(async () => {
    setAnalysisError(null);
    setAnalysisStatusText('Loading simulated flood scenario imagery, telemetry, and road graph...');
    try {
      const demo = createDemoFloodScenario();
      setIsSimulatedDemo(true);
      setMissionName(demo.missionName);
      setBeforeImageUrl(demo.beforeImageDataUrl);
      setAfterImageUrl(demo.afterImageDataUrl);
      setSarPreviewUrl(demo.sarPreviewDataUrl);
      setIntrinsics(demo.intrinsics);
      setTelemetry(demo.telemetry);
      setNmeaFixes([]);
      setNmeaRawText(null);
      setNmeaNeedsDate(false);
      setNmeaStatusSummary(null);
      setDetections(demo.detections);
      setDamageItems(demo.damageItems);
      setChangeRegions([]);
      setFacilities(demo.facilities);
      setNodes(demo.nodes);
      setEdges(demo.edges);
      setBaselineEdges(demo.edges);
      setResources(demo.resources);
      setGroundTruth(demo.groundTruth);
      setGsdMetersPerPixel(demo.gsdMetersPerPixel);
      setDecisionLog([]);
      setAgentTrace([]);
      setCriticVerified(null);

      const scored = scoreZones(demo.zones, priorityWeights);
      const plan = allocateResources(scored, demo.resources, demo.nodes, demo.edges);
      setZones(scored);
      setRecommendations(plan.recommendations);
      setBaselineRecommendations(plan.recommendations);
      setUnmetNeeds(plan.unmetNeeds);
      setScenarioLoaded(true);

      // Clear any loading/generating status immediately once scenario data is active
      setAnalysisStatusText(
        'Simulated flood scenario loaded (4 zones, 6 detections, 4 damage records).',
      );

      try {
        const videoBlob = await generateSyntheticUavVideoBlob(4);
        if (videoBlob) {
          setUavVideoUrl(URL.createObjectURL(videoBlob));
          setAnalysisStatusText(
            'Simulated flood scenario loaded (4 zones, 6 detections, 4 damage records, synthetic UAV stream ready).',
          );
        }
      } catch {
        // Non-fatal: scenario remains fully usable even if browser lacks MediaRecorder
      }
    } catch (err) {
      setAnalysisError(
        err instanceof Error ? err.message : 'Unable to load simulated flood scenario.',
      );
      setAnalysisStatusText('');
    }
  }, [priorityWeights, setUavVideoUrl]);

  const runFullAnalysis = useCallback(async () => {
    if (!scenarioLoaded && zones.length === 0) {
      setAnalysisError(
        'Load the demo flood scenario or upload mission data before running analysis.',
      );
      return;
    }

    setAnalysisRunning(true);
    setAnalysisError(null);
    setAnalysisStatusText(
      'Running 6-agent pipeline: Image -> Damage -> Spatial -> Priority -> Dispatch -> Critic...',
    );

    try {
      const resp = await fetch('/api/agents/run', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          missionName,
          lowConnectivity,
          detections: detections.map((d) => ({
            id: d.id,
            className: d.className,
            confidence: d.confidence,
            lat: d.lat,
            lon: d.lon,
            timestampSec: d.timestampSec,
            source: d.source,
          })),
          damageItems: damageItems.map((d) => ({
            id: d.id,
            className: d.className,
            damageLevel: d.damageLevel,
            confidence: d.confidence,
            reason: d.reason,
            zoneId: d.zoneId,
          })),
          zones: zones.map((z) => ({
            id: z.id,
            name: z.name,
            centroid: z.centroid,
            population: z.population,
            damageScoreRaw: z.damageScoreRaw,
            peopleDetectedCount: z.peopleDetectedCount,
            facilityProximityRaw: z.facilityProximityRaw,
            accessDifficultyRaw: z.accessDifficultyRaw,
            floodedAccessOnly: z.floodedAccessOnly,
            nearestNodeId: z.nearestNodeId,
            priorityScore: z.priorityScore,
          })),
          facilities,
          nodes,
          edges,
          resources,
        }),
      });

      if (!resp.ok) {
        const errBody = (await resp.json().catch(() => ({}))) as { error?: string };
        throw new Error(errBody.error || 'Agent pipeline request failed.');
      }

      const data = (await resp.json()) as {
        trace: AgentTraceStep[];
        scoredZones: ZoneInfo[];
        recommendations: AllocationRecommendation[];
        unmetNeeds: UnmetNeed[];
        criticVerified: boolean;
        mode: 'LIVE AI' | 'COMPUTED';
      };

      setAgentTrace(data.trace);
      setCriticVerified(data.criticVerified);
      // Preserve polygon & evidenceIds when merging server-scored zones
      setZones((prev) =>
        data.scoredZones.map((sz) => {
          const existing = prev.find((p) => p.id === sz.id);
          return existing
            ? { ...existing, priorityScore: sz.priorityScore, contributions: sz.contributions }
            : sz;
        }),
      );
      setRecommendations(data.recommendations);
      setUnmetNeeds(data.unmetNeeds);
      setAnalysisStatusText(
        `6-agent analysis completed (${data.mode}). Critic verification: ${data.criticVerified ? 'PASSED' : 'FLAGGED'}.`,
      );
      await refreshConfig();
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to run agent pipeline.');
      setAnalysisStatusText('');
    } finally {
      setAnalysisRunning(false);
    }
  }, [
    scenarioLoaded,
    zones,
    missionName,
    lowConnectivity,
    detections,
    damageItems,
    facilities,
    nodes,
    edges,
    resources,
    refreshConfig,
  ]);

  const jumpToVideoTimestamp = useCallback((timestampSec: number) => {
    setSeekVideoTimeSec(timestampSec);
    setActivePage('uav');
  }, []);

  const clearSeekVideoTime = useCallback(() => {
    setSeekVideoTimeSec(null);
  }, []);

  const setGuidedDemoStep = useCallback((step: number) => {
    const clamped = Math.max(0, Math.min(GUIDED_DEMO_STEPS.length - 1, step));
    setGuidedDemoStepState(clamped);
    setActivePage(GUIDED_DEMO_STEPS[clamped].page);
  }, []);

  const startGuidedDemo = useCallback(() => {
    setGuidedDemoActive(true);
    setGuidedDemoStepState(0);
    setActivePage(GUIDED_DEMO_STEPS[0].page);
    if (!scenarioLoaded) {
      void loadDemoScenario();
    }
  }, [scenarioLoaded, loadDemoScenario]);

  const stopGuidedDemo = useCallback(() => {
    setGuidedDemoActive(false);
  }, []);

  const fuseNmeaPositionIntoTelemetry = useCallback(
    (fixesOverride?: NmeaFixRecord[], attitudeOverride?: TelemetrySample[]) => {
      const targetFixes = fixesOverride ?? nmeaFixes;
      const targetAttitude = attitudeOverride ?? telemetry;
      const { fused, error } = fuseNmeaWithAttitudeTelemetry(targetFixes, targetAttitude);
      if (error || fused.length === 0) {
        return { ok: false, message: error ?? 'Could not fuse NMEA positions.' };
      }
      setTelemetry(fused);
      return {
        ok: true,
        message: `Fused ${targetFixes.length} NMEA receiver position fixes into ${fused.length} attitude/AGL telemetry rows for UAV georeferencing.`,
      };
    },
    [nmeaFixes, telemetry],
  );

  return (
    <MissionContext.Provider
      value={{
        activePage,
        setActivePage,
        theme,
        toggleTheme,
        lowConnectivity,
        setLowConnectivity,
        runtimeConfig,
        refreshConfig,
        scenarioLoaded,
        isSimulatedDemo,
        setIsSimulatedDemo,
        missionName,
        beforeImageUrl,
        afterImageUrl,
        sarPreviewUrl,
        uavVideoUrl,
        gsdMetersPerPixel,
        setBeforeImageUrl,
        setAfterImageUrl,
        setSarPreviewUrl,
        setUavVideoUrl,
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
        detections,
        setDetections,
        damageItems,
        setDamageItems,
        changeRegions,
        setChangeRegions,
        zones,
        setZones,
        facilities,
        setFacilities,
        nodes,
        setNodes,
        edges,
        setEdges,
        baselineEdges,
        baselineRecommendations,
        resetRoadWhatIf,
        resources,
        setResources,
        groundTruth,
        setGroundTruth,
        priorityWeights,
        setPriorityWeights,
        recommendations,
        unmetNeeds,
        decisionLog,
        decideRecommendation,
        updateEdgeStatus,
        updateResourceQuantity,
        agentTrace,
        criticVerified,
        analysisRunning,
        analysisStatusText,
        analysisError,
        animationsPaused,
        toggleAnimationsPaused,
        tabHidden,
        seekVideoTimeSec,
        jumpToVideoTimestamp,
        clearSeekVideoTime,
        guidedDemoActive,
        guidedDemoStep,
        startGuidedDemo,
        setGuidedDemoStep,
        stopGuidedDemo,
        loadDemoScenario,
        runFullAnalysis,
      }}
    >
      {children}
    </MissionContext.Provider>
  );
}

export function useMission(): MissionContextValue {
  const ctx = useContext(MissionContext);
  if (!ctx) {
    throw new Error('useMission must be used inside MissionProvider');
  }
  return ctx;
}
