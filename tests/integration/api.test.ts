import request from 'supertest';
import {afterEach, describe, expect, it, vi} from 'vitest';
import {createApp} from '../../server/app.ts';
import {
  DEFAULT_GEMINI_MODEL,
  getServerConfig,
  validateBhuvanWmsConfig,
} from '../../server/config.ts';
import {geminiService} from '../../server/geminiClient.ts';
import {buildCspDirectives} from '../../server/middleware/security.ts';
import {createDemoFloodScenario} from '../../src/lib/demoGenerator.ts';

function createValid1x1PngBase64(): string {
  // Minimal valid 1x1 transparent PNG signature + chunks
  const pngBytes = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex',
  );
  return `data:image/png;base64,${pngBytes.toString('base64')}`;
}

describe('Express API Integration Tests', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    delete process.env.BHUVAN_WMS_URL;
    delete process.env.BHUVAN_WMS_LAYER;
    delete process.env.GEMINI_MODEL;
    delete process.env.MAX_DAILY_AI_CALLS;
    delete process.env.PORT;
  });

  it('GET /api/health returns ok, Render target, and Google Maps disabled without secrets', async () => {
    const app = createApp();
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body.status).toBe('ok');
    expect(res.body.googleMapsEnabled).toBe(false);
    expect(res.body.deploymentTarget).toBe('Render');
    expect(typeof res.body.geminiConfigured).toBe('boolean');
  });

  it('GET /api/config validates Bhuvan WMS strictly, disables Google Maps, and restricts CSP to Bhuvan host only', async () => {
    // Reject HTTP or non-ISRO/NRSC domains
    expect(
      validateBhuvanWmsConfig('http://bhuvan-vec1.nrsc.gov.in/bhuvan/wms', 'india3').configured,
    ).toBe(false);
    expect(
      validateBhuvanWmsConfig('https://evil.example.com/wms', 'layer1').configured,
    ).toBe(false);

    // Accept official HTTPS NRSC/ISRO Bhuvan URL + layer
    process.env.BHUVAN_WMS_URL = 'https://bhuvan-vec1.nrsc.gov.in/bhuvan/wms';
    process.env.BHUVAN_WMS_LAYER = 'india3';

    const app = createApp();
    const res = await request(app).get('/api/config');
    expect(res.status).toBe(200);
    expect(res.body.googleMapsEnabled).toBe(false);
    expect(res.body.deploymentTarget).toBe('Render');
    expect(res.body.bhuvanConfigured).toBe(true);
    expect(res.body.bhuvanWmsOrigin).toBe('https://bhuvan-vec1.nrsc.gov.in');
    expect(res.body).not.toHaveProperty('geminiApiKey');
    expect(JSON.stringify(res.body)).not.toContain('AIza');

    const csp = buildCspDirectives(res.body.bhuvanWmsOrigin);
    expect(csp['img-src']).toContain('https://bhuvan-vec1.nrsc.gov.in');
    expect(csp['img-src']).not.toContain('https://maps.googleapis.com');
    expect(buildCspDirectives(null)['img-src']).toEqual(["'self'", 'data:', 'blob:']);
  });

  it('POST /api/damage/assess rejects invalid schema and bad image magic bytes', async () => {
    const app = createApp();
    const badSchema = await request(app).post('/api/damage/assess').send({foo: 'bar'});
    expect(badSchema.status).toBe(400);

    // SVG text pretending to be PNG
    const fakePngBase64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString(
      'base64',
    );
    const badSig = await request(app).post('/api/damage/assess').send({
      imageBase64: `data:image/png;base64,${fakePngBase64}`,
      mimeType: 'image/png',
    });
    expect(badSig.status).toBe(400);
    expect(badSig.body.error).toContain('signature');
  });

  it('POST /api/damage/assess validates mocked Gemini JSON response', async () => {
    const mockGenerateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        summary: 'Damaged bridge deck and inundated approach road.',
        detections: [
          {
            class: 'bridge',
            damage_level: 'destroyed',
            confidence: 0.91,
            box_2d: [380, 490, 560, 540],
            reason: 'Central span submerged under flood crest.',
          },
        ],
      }),
    });
    vi.spyOn(geminiService, 'getClient').mockReturnValue({
      models: {generateContent: mockGenerateContent},
    } as never);

    const app = createApp();
    const res = await request(app).post('/api/damage/assess').send({
      imageBase64: createValid1x1PngBase64(),
      mimeType: 'image/png',
      lowConnectivity: false,
    });

    expect(res.status).toBe(200);
    expect(res.body.source).toBe('LIVE AI');
    expect(res.body.items).toHaveLength(1);
    expect(res.body.items[0].box2d).toEqual([380, 490, 560, 540]);
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
  });

  it('POST /api/agents/run executes 6-agent fallback pipeline cleanly without keys', async () => {
    const app = createApp();
    const demo = createDemoFloodScenario();
    const res = await request(app)
      .post('/api/agents/run')
      .send({
        missionName: demo.missionName,
        lowConnectivity: true,
        detections: demo.detections.map((d) => ({
          id: d.id,
          className: d.className,
          confidence: d.confidence,
          lat: d.lat,
          lon: d.lon,
          timestampSec: d.timestampSec,
          source: d.source,
        })),
        damageItems: demo.damageItems.map((d) => ({
          id: d.id,
          className: d.className,
          damageLevel: d.damageLevel,
          confidence: d.confidence,
          reason: d.reason,
          zoneId: d.zoneId,
        })),
        zones: demo.zones.map((z) => ({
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
        facilities: demo.facilities,
        nodes: demo.nodes,
        edges: demo.edges,
        resources: demo.resources,
      });

    expect(res.status).toBe(200);
    expect(res.body.trace).toHaveLength(6);
    expect(res.body.criticVerified).toBe(true);
    expect(res.body.recommendations.length).toBeGreaterThan(0);
  });

  it('POST /api/agents/run executes Gemini function calling and critic verification when mocked', async () => {
    const demo = createDemoFloodScenario();
    const agentOk = (summary: string, cited: string[]) => ({
      text: JSON.stringify({
        summary,
        keyFindings: [summary],
        citedRecordIds: cited,
      }),
    });

    const mockGenerateContent = vi
      .fn()
      // Agent 1 Round 1: calls scoreZones tool
      .mockResolvedValueOnce({
        text: '',
        functionCalls: [{id: 'call-1', name: 'scoreZones', args: {}}],
        candidates: [{content: {role: 'model', parts: [{text: 'calling scoreZones'}]}}],
      })
      // Agent 1 Round 2: schema-valid JSON output
      .mockResolvedValueOnce(agentOk('Catalogued UAV detections near Zone A.', ['DET-001', 'ZONE-A']))
      // Agent 2-5 JSON outputs
      .mockResolvedValueOnce(agentOk('Bridge deck destroyed on River Crossing.', ['DMG-001', 'ZONE-A']))
      .mockResolvedValueOnce(agentOk('Corridor E-4 flooded; hospital access assessed.', ['FAC-001', 'E-4']))
      .mockResolvedValueOnce(agentOk('Zone A ranked #1 priority.', ['ZONE-A']))
      .mockResolvedValueOnce(agentOk('Rescue boats dispatched to Zone A.', ['RES-BOAT', 'ZONE-A']))
      // Agent 6 Verification Critic JSON output
      .mockResolvedValueOnce({
        text: JSON.stringify({
          verified: true,
          supportedClaims: ['ZONE-A ranked #1 with DET-001 and DMG-001 confirmed.'],
          rejectedClaims: [],
          rationale: 'All upstream agent IDs verified against mission snapshot.',
        }),
      });

    vi.spyOn(geminiService, 'getClient').mockReturnValue({
      models: {generateContent: mockGenerateContent},
    } as never);

    const app = createApp();
    const res = await request(app)
      .post('/api/agents/run')
      .send({
        missionName: demo.missionName,
        lowConnectivity: false,
        detections: demo.detections.map((d) => ({
          id: d.id,
          className: d.className,
          confidence: d.confidence,
          lat: d.lat,
          lon: d.lon,
          timestampSec: d.timestampSec,
          source: d.source,
        })),
        damageItems: demo.damageItems.map((d) => ({
          id: d.id,
          className: d.className,
          damageLevel: d.damageLevel,
          confidence: d.confidence,
          reason: d.reason,
          zoneId: d.zoneId,
        })),
        zones: demo.zones.map((z) => ({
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
        facilities: demo.facilities,
        nodes: demo.nodes,
        edges: demo.edges,
        resources: demo.resources,
      });

    expect(res.status).toBe(200);
    expect(res.body.mode).toBe('LIVE AI');
    expect(res.body.criticVerified).toBe(true);
    expect(res.body.trace).toHaveLength(6);
    expect(
      res.body.trace.some((t: {toolCalls?: Array<{toolName: string}>}) =>
        t.toolCalls?.some((tc) => tc.toolName === 'scoreZones'),
      ),
    ).toBe(true);
  });

  it('enforces AI route rate limiting after 25 requests from one IP', async () => {
    const app = createApp();
    let lastStatus = 200;
    for (let i = 0; i < 27; i++) {
      const r = await request(app).post('/api/damage/assess').send({});
      lastStatus = r.status;
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
  });

  it('POST /api/reports/situation includes ResQAI branding in English, Tamil, and Hindi fallback reports', async () => {
    const app = createApp();
    const demo = createDemoFloodScenario();
    const missionPayload = {
      missionName: demo.missionName,
      lowConnectivity: true,
      detections: demo.detections.map((d) => ({
        id: d.id,
        className: d.className,
        confidence: d.confidence,
        lat: d.lat,
        lon: d.lon,
        timestampSec: d.timestampSec,
        source: d.source,
      })),
      damageItems: demo.damageItems.map((d) => ({
        id: d.id,
        className: d.className,
        damageLevel: d.damageLevel,
        confidence: d.confidence,
        reason: d.reason,
        zoneId: d.zoneId,
      })),
      zones: demo.zones.map((z) => ({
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
      facilities: demo.facilities,
      nodes: demo.nodes,
      edges: demo.edges,
      resources: demo.resources,
    };

    for (const language of ['en', 'ta', 'hi'] as const) {
      const res = await request(app).post('/api/reports/situation').send({
        language,
        allocationsSummary: 'REC-001: 2x Rescue Boat -> ZONE-A',
        mission: missionPayload,
      });
      expect(res.status).toBe(200);
      expect(res.body.reportText).toContain('ResQAI');
    }
  });

  it('treats GEMINI_MODEL, BHUVAN_WMS_URL, BHUVAN_WMS_LAYER, MAX_DAILY_AI_CALLS, and PORT as optional with safe defaults', async () => {
    process.env.GEMINI_MODEL = '';
    process.env.BHUVAN_WMS_URL = '';
    process.env.BHUVAN_WMS_LAYER = '';
    process.env.MAX_DAILY_AI_CALLS = '';
    process.env.PORT = '';

    const cfgEmpty = getServerConfig();
    expect(cfgEmpty.geminiModel).toBe(DEFAULT_GEMINI_MODEL);
    expect(cfgEmpty.bhuvanConfigured).toBe(false);
    expect(cfgEmpty.bhuvanConfigError).toBeNull();
    expect(cfgEmpty.maxDailyAiCalls).toBe(250);
    expect(cfgEmpty.port).toBe(3000);

    process.env.PORT = '8085';
    expect(getServerConfig().port).toBe(8085);

    const app = createApp();
    const res = await request(app).get('/api/config');
    expect(res.status).toBe(200);
    expect(res.body.geminiModel).toBe(DEFAULT_GEMINI_MODEL);
    expect(res.body.bhuvanConfigured).toBe(false);
    expect(res.body.bhuvanConfigError).toBeNull();
    expect(res.body.dailyAiCallsLimit).toBe(250);
  });
});
