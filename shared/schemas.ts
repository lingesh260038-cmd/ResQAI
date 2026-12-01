import {z} from 'zod';

/**
 * Zod schemas for API boundary validation and Gemini structured output validation.
 */

export const DamageLevelSchema = z.enum([
  'none',
  'minor',
  'major',
  'destroyed',
  'uncertain',
]);

export const NormalizedBoxSchema = z
  .tuple([
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
    z.number().min(0).max(1000),
  ])
  .refine(([ymin, xmin, ymax, xmax]) => ymax >= ymin && xmax >= xmin, {
    message: 'Bounding box coordinates must satisfy ymin <= ymax and xmin <= xmax',
  });

export const GeminiDamageDetectionSchema = z.object({
  class: z.string().min(1).max(60),
  damage_level: DamageLevelSchema,
  confidence: z.number().min(0).max(1),
  box_2d: NormalizedBoxSchema,
  reason: z.string().min(3).max(240),
});

export const GeminiDamageResponseSchema = z.object({
  summary: z.string().min(1).max(500),
  detections: z.array(GeminiDamageDetectionSchema).max(50),
});

export const DamageAssessRequestSchema = z.object({
  imageBase64: z.string().min(20).max(8_500_000),
  mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  contextLabel: z.string().max(120).optional(),
  lowConnectivity: z.boolean().optional(),
});

export const ChangeCropClassifyRequestSchema = z.object({
  crops: z
    .array(
      z.object({
        id: z.string().min(1).max(40),
        beforeBase64: z.string().min(20).max(2_000_000),
        afterBase64: z.string().min(20).max(2_000_000),
        mimeType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
        areaSqM: z.number().nullable(),
        meanDiff: z.number().min(0).max(255),
      }),
    )
    .min(1)
    .max(5),
  lowConnectivity: z.boolean().optional(),
});

export const ChangeCropClassifyResponseSchema = z.object({
  classifications: z.array(
    z.object({
      id: z.string(),
      classification: z.string().min(1).max(80),
      severity: z.enum(['low', 'moderate', 'high']),
      reason: z.string().min(3).max(220),
    }),
  ),
});

export const RoadStatusSchema = z.enum(['open', 'flooded', 'blocked']);

export const MissionSnapshotSchema = z.object({
  missionName: z.string().min(1).max(120),
  lowConnectivity: z.boolean().optional(),
  detections: z
    .array(
      z.object({
        id: z.string().max(60),
        className: z.string().max(60),
        confidence: z.number().min(0).max(1),
        lat: z.number().nullable(),
        lon: z.number().nullable(),
        timestampSec: z.number().min(0),
        source: z.string().max(40),
      }),
    )
    .max(200),
  damageItems: z
    .array(
      z.object({
        id: z.string().max(60),
        className: z.string().max(60),
        damageLevel: DamageLevelSchema,
        confidence: z.number().min(0).max(1),
        reason: z.string().max(240),
        zoneId: z.string().nullable(),
      }),
    )
    .max(100),
  zones: z
    .array(
      z.object({
        id: z.string().max(60),
        name: z.string().max(120),
        centroid: z.object({lat: z.number(), lng: z.number()}),
        population: z.number().min(0),
        damageScoreRaw: z.number().min(0).max(1),
        peopleDetectedCount: z.number().min(0),
        facilityProximityRaw: z.number().min(0).max(1),
        accessDifficultyRaw: z.number().min(0).max(1),
        floodedAccessOnly: z.boolean(),
        nearestNodeId: z.string().max(60),
        priorityScore: z.number().min(0).max(100),
      }),
    )
    .max(50),
  facilities: z
    .array(
      z.object({
        id: z.string().max(60),
        name: z.string().max(120),
        type: z.enum(['hospital', 'shelter', 'school', 'bridge', 'depot']),
        lat: z.number(),
        lng: z.number(),
        capacity: z.number().min(0),
        status: z.enum(['operational', 'damaged', 'at_capacity']),
        nodeId: z.string().max(60),
      }),
    )
    .max(100),
  nodes: z
    .array(
      z.object({
        id: z.string().max(60),
        name: z.string().max(120),
        lat: z.number(),
        lng: z.number(),
      }),
    )
    .max(100),
  edges: z
    .array(
      z.object({
        id: z.string().max(60),
        name: z.string().max(120),
        from: z.string().max(60),
        to: z.string().max(60),
        distanceKm: z.number().positive(),
        status: RoadStatusSchema,
      }),
    )
    .max(200),
  resources: z
    .array(
      z.object({
        id: z.string().max(60),
        name: z.string().max(120),
        type: z.enum([
          'rescue_boat',
          'ambulance',
          'ndrf_team',
          'drone',
          'food_pack',
          'water_unit',
          'medical_kit',
        ]),
        totalAvailable: z.number().min(0),
        unitLabel: z.string().max(40),
        requiresPassableRoad: z.boolean(),
        supportsFloodedAccess: z.boolean(),
        speedKmh: z.number().positive(),
        homeNodeId: z.string().max(60),
      }),
    )
    .max(50),
});

export const AskMissionRequestSchema = z.object({
  question: z.string().min(2).max(600),
  mission: MissionSnapshotSchema,
});

export const SituationReportRequestSchema = z.object({
  language: z.enum(['en', 'ta', 'hi']),
  mission: MissionSnapshotSchema,
  allocationsSummary: z.string().max(4000),
});

export const AgentAnalysisOutputSchema = z.object({
  summary: z.string().min(10).max(900),
  keyFindings: z.array(z.string().max(240)).min(1).max(6),
  citedRecordIds: z.array(z.string().max(60)).max(30),
});

export const CriticVerificationSchema = z.object({
  verified: z.boolean(),
  supportedClaims: z.array(z.string().max(240)).max(10),
  rejectedClaims: z.array(z.string().max(240)).max(10),
  rationale: z.string().min(5).max(500),
});
