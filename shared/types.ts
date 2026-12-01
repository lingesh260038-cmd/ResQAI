/**
 * Core shared TypeScript types for ResQAI.
 * Strict typing with zero `any`.
 */

export type DataSourceLabel = 'LIVE AI' | 'ON-DEVICE' | 'COMPUTED' | 'SIMULATED SAMPLE';

export type DamageLevel = 'none' | 'minor' | 'major' | 'destroyed' | 'uncertain';

export type RoadStatus = 'open' | 'flooded' | 'blocked';

export type FacilityType = 'hospital' | 'shelter' | 'school' | 'bridge' | 'depot';

export type ResourceType =
  | 'rescue_boat'
  | 'ambulance'
  | 'ndrf_team'
  | 'drone'
  | 'food_pack'
  | 'water_unit'
  | 'medical_kit';

export type DecisionStatus = 'pending' | 'approved' | 'edited' | 'rejected';

export type ReportLanguage = 'en' | 'ta' | 'hi';

export type PageId =
  | 'overview'
  | 'intake'
  | 'uav'
  | 'damage'
  | 'change'
  | 'map'
  | 'agents'
  | 'priorities'
  | 'accuracy'
  | 'reports'
  | 'about';

export interface CameraIntrinsics {
  fx: number;
  fy: number;
  cx: number;
  cy: number;
  calibrationWidth: number;
  calibrationHeight: number;
  k1?: number;
  k2?: number;
  p1?: number;
  p2?: number;
}

export type NavicVerificationLabel =
  | 'NavIC only'
  | 'Mixed GNSS including NavIC'
  | 'NavIC use not verified';

export interface NmeaFixRecord {
  index: number;
  utcTime: string;
  utcDate: string | null;
  utcIso: string | null;
  timestampSec: number;
  lat: number;
  lon: number;
  altitudeMslM: number | null;
  fixQuality: number | null;
  talker: string;
  navicStatus: NavicVerificationLabel;
  navicSatellitesUsed: number;
  navicSatellitesInView: number;
  usedSystems: string[];
  evidenceSummary: string;
  source: DataSourceLabel;
}

export interface TelemetrySample {
  timestampSec: number;
  lat: number;
  lon: number;
  heightM: number;
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
  groundElevationM?: number;
  positionSource?: 'telemetry' | 'nmea_log';
  navicStatus?: NavicVerificationLabel;
}

/** Normalized [ymin, xmin, ymax, xmax] in 0..1000 space */
export type NormalizedBox = [number, number, number, number];

export interface DetectionRecord {
  id: string;
  trackId: string;
  className: string;
  confidence: number;
  bbox: NormalizedBox;
  frame: number;
  timestampSec: number;
  lat: number | null;
  lon: number | null;
  elevationM: number | null;
  uncertaintyM: number | null;
  source: DataSourceLabel;
  georefReason?: string;
}

export interface DamageAssessmentItem {
  id: string;
  className: string;
  damageLevel: DamageLevel;
  confidence: number;
  box2d: NormalizedBox;
  reason: string;
  lat: number | null;
  lon: number | null;
  zoneId: string | null;
  timestamp: string;
  source: DataSourceLabel;
}

export interface ChangeRegion {
  id: string;
  bbox: NormalizedBox;
  pixelCount: number;
  areaSqM: number | null;
  meanDiff: number;
  severity: 'low' | 'moderate' | 'high';
  classification: string;
  reason: string;
  lat: number | null;
  lon: number | null;
  source: DataSourceLabel;
}

export interface PriorityContributions {
  damage: number;
  populationExposure: number;
  peopleDetected: number;
  criticalFacilityProximity: number;
  accessDifficulty: number;
}

export interface PriorityWeights {
  damage: number;
  populationExposure: number;
  peopleDetected: number;
  criticalFacilityProximity: number;
  accessDifficulty: number;
}

export interface ZoneInfo {
  id: string;
  name: string;
  polygon: Array<{lat: number; lng: number}>;
  centroid: {lat: number; lng: number};
  population: number;
  damageScoreRaw: number; // 0..1
  peopleDetectedCount: number;
  facilityProximityRaw: number; // 0..1
  accessDifficultyRaw: number; // 0..1
  floodedAccessOnly: boolean;
  nearestNodeId: string;
  priorityScore: number;
  contributions: PriorityContributions;
  evidenceIds: string[];
  source: DataSourceLabel;
}

export interface Facility {
  id: string;
  name: string;
  type: FacilityType;
  lat: number;
  lng: number;
  capacity: number;
  status: 'operational' | 'damaged' | 'at_capacity';
  nodeId: string;
}

export interface RoadNode {
  id: string;
  name: string;
  lat: number;
  lng: number;
}

export interface RoadEdge {
  id: string;
  name: string;
  from: string;
  to: string;
  distanceKm: number;
  status: RoadStatus;
}

export interface ResourceStock {
  id: string;
  name: string;
  type: ResourceType;
  totalAvailable: number;
  unitLabel: string;
  requiresPassableRoad: boolean;
  supportsFloodedAccess: boolean;
  speedKmh: number;
  homeNodeId: string;
}

export interface AllocationRecommendation {
  id: string;
  resourceId: string;
  resourceName: string;
  resourceType: ResourceType;
  unitsAssigned: number;
  zoneId: string;
  zoneName: string;
  routeNodes: string[];
  routeCoords: Array<{lat: number; lng: number}>;
  distanceKm: number | null;
  etaMinutes: number | null;
  speedAssumptionKmh: number;
  reachable: boolean;
  reason: string;
  unmetNeedNote?: string;
  decisionStatus: DecisionStatus;
  operatorReason?: string;
  decidedAt?: string;
  source: DataSourceLabel;
}

export interface UnmetNeed {
  zoneId: string;
  zoneName: string;
  reason: string;
}

export interface DecisionLogEntry {
  id: string;
  recommendationId: string;
  action: DecisionStatus;
  reason: string;
  timestamp: string;
  resourceName: string;
  zoneName: string;
  unitsAssigned: number;
}

export interface ToolCallTrace {
  toolName: string;
  inputSummary: string;
  resultSummary: string;
  durationMs: number;
  status: 'ok' | 'rejected' | 'fallback';
}

export type AgentId =
  | 'image_interpretation'
  | 'damage_analysis'
  | 'spatial_reasoning'
  | 'prioritisation'
  | 'response_planning'
  | 'verification_critic';

export interface AgentTraceStep {
  agentId: AgentId;
  agentName: string;
  status: 'completed' | 'fallback' | 'rejected';
  summary: string;
  details: string;
  toolCalls: ToolCallTrace[];
  durationMs: number;
  source: 'LIVE AI' | 'COMPUTED';
  verified: boolean;
}

export interface GroundTruthPoint {
  id: string;
  trueLat: number;
  trueLon: number;
}

export interface AccuracyEvalResult {
  matchedCount: number;
  unmatchedCount: number;
  meanErrorM: number;
  medianErrorM: number;
  rmseM: number;
  p95ErrorM: number;
  thresholdM: number;
  passed: boolean;
  records: Array<{
    id: string;
    className: string;
    predLat: number;
    predLon: number;
    trueLat: number;
    trueLon: number;
    errorM: number;
  }>;
}

export interface AppRuntimeConfig {
  googleMapsEnabled: false;
  bhuvanConfigured: boolean;
  bhuvanWmsUrl: string | null;
  bhuvanWmsLayer: string | null;
  bhuvanWmsOrigin: string | null;
  bhuvanConfigError: string | null;
  deploymentTarget: 'Render';
  geminiConfigured: boolean;
  geminiModel: string;
  dailyAiCallsUsed: number;
  dailyAiCallsLimit: number;
  environment: string;
}
