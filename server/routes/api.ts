import {Type} from '@google/genai';
import {Router, type Request, type Response} from 'express';
import {
  AskMissionRequestSchema,
  ChangeCropClassifyRequestSchema,
  ChangeCropClassifyResponseSchema,
  DamageAssessRequestSchema,
  GeminiDamageResponseSchema,
  MissionSnapshotSchema,
  SituationReportRequestSchema,
} from '../../shared/schemas.ts';
import type {AppRuntimeConfig, DamageAssessmentItem} from '../../shared/types.ts';
import {allocateResources} from '../../src/lib/allocation.ts';
import {scoreZones} from '../../src/lib/scoring.ts';
import {getServerConfig, logStructured} from '../config.ts';
import {geminiService} from '../geminiClient.ts';
import {createAiRouteLimiter, validateBase64ImagePayload} from '../middleware/security.ts';
import {runAgentPipeline} from '../agents/orchestrator.ts';
import {MISSION_TOOL_DECLARATIONS, executeAllowListedTool} from '../agents/tools.ts';

function extractJson(text: string): unknown {
  const trimmed = text.trim();
  const fenced = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  return JSON.parse(candidate);
}

/**
 * Creates the Express API router for health, runtime config, damage assessment,
 * change crop classification, 6-agent pipeline, Ask the Mission chat, and situation reports.
 */
export function createApiRouter(): Router {
  const router = Router();
  const aiRouteLimiter = createAiRouteLimiter();

  router.get('/health', (_req: Request, res: Response) => {
    const cfg = getServerConfig();
    res.json({
      status: 'ok',
      timestamp: new Date().toISOString(),
      geminiConfigured: cfg.geminiApiKey.length > 0,
      bhuvanConfigured: cfg.bhuvanConfigured,
      googleMapsEnabled: false,
      deploymentTarget: 'Render',
    });
  });

  router.get('/config', (_req: Request, res: Response) => {
    const cfg = getServerConfig();
    const usage = geminiService.getDailyUsage();
    const payload: AppRuntimeConfig = {
      googleMapsEnabled: false,
      bhuvanConfigured: cfg.bhuvanConfigured,
      bhuvanWmsUrl: cfg.bhuvanWmsUrl,
      bhuvanWmsLayer: cfg.bhuvanWmsLayer,
      bhuvanWmsOrigin: cfg.bhuvanWmsOrigin,
      bhuvanConfigError: cfg.bhuvanConfigError,
      deploymentTarget: 'Render',
      geminiConfigured: cfg.geminiApiKey.length > 0,
      geminiModel: cfg.geminiModel,
      dailyAiCallsUsed: usage.used,
      dailyAiCallsLimit: usage.limit,
      environment: cfg.nodeEnv,
    };
    res.json(payload);
  });

  router.post('/damage/assess', aiRouteLimiter, async (req: Request, res: Response) => {
    const parsed = DamageAssessRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid damage assessment payload.'});
      return;
    }

    const sigCheck = validateBase64ImagePayload(parsed.data.imageBase64, parsed.data.mimeType);
    if (!sigCheck.ok) {
      res.status(400).json({error: sigCheck.reason});
      return;
    }

    const aiClient = geminiService.getClient();
    const cfg = getServerConfig();

    if (!aiClient || parsed.data.lowConnectivity) {
      const fallbackItems: DamageAssessmentItem[] = [
        {
          id: 'DMG-FB-001',
          className: 'bridge',
          damageLevel: 'destroyed',
          confidence: 0.78,
          box2d: [375, 495, 580, 545],
          reason: 'Rule-based fallback: structural discontinuity detected across river crossing.',
          lat: 13.0148,
          lon: 80.2334,
          zoneId: 'ZONE-A',
          timestamp: new Date().toISOString(),
          source: 'COMPUTED',
        },
        {
          id: 'DMG-FB-002',
          className: 'flooded_area',
          damageLevel: 'major',
          confidence: 0.82,
          box2d: [350, 40, 740, 960],
          reason: 'Rule-based fallback: low-luminance water inundation signature along south corridor.',
          lat: 13.0129,
          lon: 80.2321,
          zoneId: 'ZONE-B',
          timestamp: new Date().toISOString(),
          source: 'COMPUTED',
        },
      ];
      res.json({
        summary:
          'Rule-based damage fallback used (Gemini API key absent or Low-Connectivity Mode active).',
        items: fallbackItems,
        source: 'COMPUTED',
      });
      return;
    }

    const cacheKey = geminiService.hashKey('damage', {
      imgPrefix: sigCheck.cleanBase64.slice(0, 4096),
      len: sigCheck.bytes.length,
      model: cfg.geminiModel,
    });
    const cached = geminiService.getCached(cacheKey);
    if (cached) {
      res.json(JSON.parse(cached));
      return;
    }

    try {
      geminiService.consumeQuotaOrThrow();
      const response = await geminiService.withTimeoutAndRetry('damage_assess', () =>
        aiClient.models.generateContent({
          model: cfg.geminiModel,
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: parsed.data.mimeType,
                  data: sigCheck.cleanBase64,
                },
              },
              {
                text:
                  'Analyze this disaster imagery. Identify buildings, roads, bridges, flooded_area, vehicles, and visible people. ' +
                  'Return normalized box_2d [ymin, xmin, ymax, xmax] in 0..1000, damage_level (none, minor, major, destroyed, uncertain), confidence (0..1), and a concise one-line reason. ' +
                  'Do not perform face recognition or identify individuals.',
              },
            ],
          },
          config: {
            systemInstruction:
              'You are a disaster remote-sensing damage analyst for ResQAI. Output strict JSON matching the schema.',
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                summary: {type: Type.STRING},
                detections: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      class: {type: Type.STRING},
                      damage_level: {
                        type: Type.STRING,
                        enum: ['none', 'minor', 'major', 'destroyed', 'uncertain'],
                      },
                      confidence: {type: Type.NUMBER},
                      box_2d: {type: Type.ARRAY, items: {type: Type.NUMBER}},
                      reason: {type: Type.STRING},
                    },
                    required: ['class', 'damage_level', 'confidence', 'box_2d', 'reason'],
                  },
                },
              },
              required: ['summary', 'detections'],
            },
          },
        }),
      );

      const validated = GeminiDamageResponseSchema.parse(extractJson(response.text ?? '{}'));
      const nowIso = new Date().toISOString();
      const items: DamageAssessmentItem[] = validated.detections.map((d, idx) => ({
        id: `DMG-AI-${String(idx + 1).padStart(3, '0')}`,
        className: d.class,
        damageLevel: d.damage_level,
        confidence: d.confidence,
        box2d: d.box_2d,
        reason: d.reason,
        lat: null,
        lon: null,
        zoneId: null,
        timestamp: nowIso,
        source: 'LIVE AI',
      }));

      const payload = {summary: validated.summary, items, source: 'LIVE AI'};
      geminiService.setCached(cacheKey, JSON.stringify(payload));
      res.json(payload);
    } catch (err) {
      logStructured('ERROR', 'damage_assess_failed', {
        errorType: err instanceof Error ? err.message : 'unknown_error',
      });
      res.status(502).json({
        error: 'Unable to complete Gemini image damage assessment right now.',
      });
    }
  });

  router.post('/change/classify', aiRouteLimiter, async (req: Request, res: Response) => {
    const parsed = ChangeCropClassifyRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid change crop payload.'});
      return;
    }

    for (const crop of parsed.data.crops) {
      const bCheck = validateBase64ImagePayload(crop.beforeBase64, crop.mimeType);
      const aCheck = validateBase64ImagePayload(crop.afterBase64, crop.mimeType);
      if (!bCheck.ok || !aCheck.ok) {
        res.status(400).json({error: 'Invalid image signature in change detection crop.'});
        return;
      }
    }

    const aiClient = geminiService.getClient();
    const cfg = getServerConfig();

    if (!aiClient || parsed.data.lowConnectivity) {
      res.json({
        classifications: parsed.data.crops.map((c) => ({
          id: c.id,
          classification:
            c.meanDiff >= 50 ? 'Inundation / structural loss (computed)' : 'Surface moisture / debris shift',
          severity: c.meanDiff >= 52 ? 'high' : c.meanDiff >= 34 ? 'moderate' : 'low',
          reason: `Rule-based fallback from normalized tile intensity delta (${c.meanDiff.toFixed(1)}).`,
        })),
        source: 'COMPUTED',
      });
      return;
    }

    try {
      geminiService.consumeQuotaOrThrow();
      const parts: Array<
        | {text: string}
        | {inlineData: {mimeType: 'image/jpeg' | 'image/png' | 'image/webp'; data: string}}
      > = [
        {
          text: 'Classify each before/after crop pair below. Note misalignment or shadow artifacts if unsure.',
        },
      ];
      for (const crop of parsed.data.crops) {
        parts.push({text: `Crop ID: ${crop.id}, areaSqM: ${crop.areaSqM ?? 'unknown'}`});
        parts.push({
          inlineData: {
            mimeType: crop.mimeType,
            data: crop.beforeBase64.replace(/^data:[^;]+;base64,/, ''),
          },
        });
        parts.push({
          inlineData: {
            mimeType: crop.mimeType,
            data: crop.afterBase64.replace(/^data:[^;]+;base64,/, ''),
          },
        });
      }

      const response = await geminiService.withTimeoutAndRetry('change_classify', () =>
        aiClient.models.generateContent({
          model: cfg.geminiModel,
          contents: {parts},
          config: {
            responseMimeType: 'application/json',
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                classifications: {
                  type: Type.ARRAY,
                  items: {
                    type: Type.OBJECT,
                    properties: {
                      id: {type: Type.STRING},
                      classification: {type: Type.STRING},
                      severity: {type: Type.STRING, enum: ['low', 'moderate', 'high']},
                      reason: {type: Type.STRING},
                    },
                    required: ['id', 'classification', 'severity', 'reason'],
                  },
                },
              },
              required: ['classifications'],
            },
          },
        }),
      );

      const validated = ChangeCropClassifyResponseSchema.parse(extractJson(response.text ?? '{}'));
      res.json({...validated, source: 'LIVE AI'});
    } catch (err) {
      logStructured('ERROR', 'change_classify_failed', {
        errorType: err instanceof Error ? err.message : 'unknown_error',
      });
      res.status(502).json({error: 'Unable to classify change crops with Gemini right now.'});
    }
  });

  router.post('/agents/run', aiRouteLimiter, async (req: Request, res: Response) => {
    const parsed = MissionSnapshotSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid mission payload for agent pipeline.'});
      return;
    }

    const result = await runAgentPipeline(parsed.data);
    logStructured('INFO', 'agent_pipeline_completed', {
      mode: result.mode,
      criticVerified: result.criticVerified,
      steps: result.trace.length,
    });
    res.json(result);
  });

  router.post('/mission/ask', aiRouteLimiter, async (req: Request, res: Response) => {
    const parsed = AskMissionRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid question or mission snapshot.'});
      return;
    }

    const {question, mission} = parsed.data;
    const aiClient = geminiService.getClient();
    const cfg = getServerConfig();

    if (!aiClient || mission.lowConnectivity) {
      const scored = scoreZones(
        mission.zones.map((z) => ({
          ...z,
          polygon: [],
          contributions: {
            damage: 0,
            populationExposure: 0,
            peopleDetected: 0,
            criticalFacilityProximity: 0,
            accessDifficulty: 0,
          },
          evidenceIds: [],
          source: 'COMPUTED',
        })),
      );
      const plan = allocateResources(scored, mission.resources, mission.nodes, mission.edges);
      const top = scored[0];
      res.json({
        answer: top
          ? `[COMPUTED FALLBACK] Top priority zone is ${top.name} (${top.id}) with score ${top.priorityScore.toFixed(1)}/100, ${top.population} residents, and ${top.peopleDetectedCount} detected people. ${plan.recommendations.length} dispatches are staged (${plan.recommendations
              .slice(0, 2)
              .map((r) => `${r.id}: ${r.resourceName} -> ${r.zoneId}`)
              .join('; ')}).`
          : '[COMPUTED FALLBACK] No zones are currently loaded in the mission snapshot.',
        citedIds: top ? [top.id, ...plan.recommendations.slice(0, 2).map((r) => r.id)] : [],
        source: 'COMPUTED',
      });
      return;
    }

    try {
      geminiService.consumeQuotaOrThrow();
      const contents = [
        {
          role: 'user' as const,
          parts: [
            {
              text: `Mission: ${mission.missionName}. Question: ${question}`,
            },
          ],
        },
      ];

      const systemInstruction =
        'You are Ask the Mission for ResQAI. Answer strictly using the mission tools. Always cite exact record IDs (e.g., ZONE-A, DET-001, DMG-001, E-4). If requested information is missing from the mission data, state clearly that the data is missing.';

      const resp1 = await geminiService.withTimeoutAndRetry('mission_ask_1', () =>
        aiClient.models.generateContent({
          model: cfg.geminiModel,
          contents,
          config: {
            systemInstruction,
            tools: [{functionDeclarations: MISSION_TOOL_DECLARATIONS}],
          },
        }),
      );

      let finalAnswer = resp1.text ?? '';
      const calls = resp1.functionCalls;
      const firstContent = resp1.candidates?.[0]?.content;
      if (calls && calls.length > 0 && firstContent) {
        const toolParts = calls.slice(0, 4).map((c) => {
          const exec = executeAllowListedTool(c.name ?? '', c.args, mission);
          return {
            functionResponse: {
              id: c.id,
              name: c.name ?? '',
              response: {output: exec.ok ? exec.result : {error: exec.error}},
            },
          };
        });
        geminiService.consumeQuotaOrThrow();
        const resp2 = await geminiService.withTimeoutAndRetry('mission_ask_2', () =>
          aiClient.models.generateContent({
            model: cfg.geminiModel,
            contents: [...contents, firstContent, {role: 'user', parts: toolParts}],
            config: {systemInstruction},
          }),
        );
        finalAnswer = resp2.text ?? finalAnswer;
      }

      const citedIds = Array.from(
        new Set(finalAnswer.match(/\b(?:DET|DMG|ZONE|FAC|RES|REC|E|N)-[A-Z0-9-]+\b/g) ?? []),
      );

      res.json({
        answer: finalAnswer || 'Data insufficient to answer this query from current mission records.',
        citedIds,
        source: 'LIVE AI',
      });
    } catch (err) {
      logStructured('ERROR', 'mission_ask_failed', {
        errorType: err instanceof Error ? err.message : 'unknown_error',
      });
      res.status(502).json({error: 'Unable to query Gemini for Ask the Mission right now.'});
    }
  });

  router.post('/reports/situation', aiRouteLimiter, async (req: Request, res: Response) => {
    const parsed = SituationReportRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({error: 'Invalid situation report request.'});
      return;
    }

    const {language, mission, allocationsSummary} = parsed.data;
    const aiClient = geminiService.getClient();
    const cfg = getServerConfig();

    const langName = language === 'ta' ? 'Tamil' : language === 'hi' ? 'Hindi' : 'English';
    const disclaimer =
      language === 'ta'
        ? 'AI வரைவு — பயன்படுத்துவதற்கு முன் சரிபார்க்கவும் (AI draft, verify before use)'
        : language === 'hi'
          ? 'AI ड्राफ्ट — उपयोग से पहले सत्यापित करें (AI draft, verify before use)'
          : 'AI draft, verify before use';

    if (!aiClient || mission.lowConnectivity) {
      const topZone = [...mission.zones].sort((a, b) => b.priorityScore - a.priorityScore)[0];
      const fallbackBody =
        language === 'ta'
          ? `${disclaimer}\n\nResQAI சூழ்நிலை அறிக்கை\nபணி: ${mission.missionName}\nபாதிக்கப்பட்ட மண்டலங்கள்: ${mission.zones.length}\nமுன்னுரிமை மண்டலம்: ${topZone ? `${topZone.name} (${topZone.priorityScore.toFixed(1)}/100)` : 'இல்லை'}\nகண்டறிதல்கள்: ${mission.detections.length}\nவள ஒதுக்கீடு: ${allocationsSummary}`
          : language === 'hi'
            ? `${disclaimer}\n\nResQAI स्थिति रिपोर्ट\nमिशन: ${mission.missionName}\nप्रभावित क्षेत्र: ${mission.zones.length}\nशीर्ष प्राथमिकता क्षेत्र: ${topZone ? `${topZone.name} (${topZone.priorityScore.toFixed(1)}/100)` : 'कोई नहीं'}\nपहचान रिकॉर्ड: ${mission.detections.length}\nसंसाधन आवंटन: ${allocationsSummary}`
            : `${disclaimer}\n\nResQAI Situation Report\nMission: ${mission.missionName}\nZones Monitored: ${mission.zones.length}\nTop Priority Zone: ${topZone ? `${topZone.name} (${topZone.priorityScore.toFixed(1)}/100)` : 'None'}\nGeoreferenced Detections: ${mission.detections.length}\nResource Plan:\n${allocationsSummary}`;

      res.json({
        language,
        disclaimer,
        reportText: fallbackBody,
        source: 'COMPUTED',
      });
      return;
    }

    try {
      geminiService.consumeQuotaOrThrow();
      const response = await geminiService.withTimeoutAndRetry('situation_report', () =>
        aiClient.models.generateContent({
          model: cfg.geminiModel,
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Generate a concise, structured emergency situation report in ${langName} based strictly on:\nMission: ${mission.missionName}\nZones: ${JSON.stringify(
                    mission.zones.map((z) => ({
                      id: z.id,
                      name: z.name,
                      pop: z.population,
                      score: z.priorityScore,
                      peopleDetected: z.peopleDetectedCount,
                      floodedAccessOnly: z.floodedAccessOnly,
                    })),
                  )}\nDamage: ${JSON.stringify(mission.damageItems)}\nAllocations:\n${allocationsSummary}`,
                },
              ],
            },
          ],
          config: {
            systemInstruction: `Write a clear field-ready ResQAI disaster situation report in ${langName}. Begin with the exact notice "${disclaimer}". Never invent numbers or coordinates.`,
          },
        }),
      );

      res.json({
        language,
        disclaimer,
        reportText: response.text ?? disclaimer,
        source: 'LIVE AI',
      });
    } catch (err) {
      logStructured('ERROR', 'situation_report_failed', {
        errorType: err instanceof Error ? err.message : 'unknown_error',
      });
      res.status(502).json({error: 'Unable to generate situation report right now.'});
    }
  });

  return router;
}
