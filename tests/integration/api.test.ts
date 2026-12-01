import { execFileSync, spawn } from 'child_process';
import fs from 'fs';
import net from 'net';
import path from 'path';
import request from 'supertest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  MAX_GEMINI_CALLS_PER_AGENT_RUN,
  runAgentPipeline,
} from '../../server/agents/orchestrator.ts';
import { createApp } from '../../server/app.ts';
import {
  DEFAULT_GEMINI_MODEL,
  getServerConfig,
  validateBhuvanWmsConfig,
} from '../../server/config.ts';
import { CACHE_TTL_MS, geminiService } from '../../server/geminiClient.ts';
import { buildCspDirectives } from '../../server/middleware/security.ts';
import { createDemoFloodScenario } from '../../src/lib/demoGenerator.ts';

function createValid1x1PngBase64(extraTrailerByte?: number): string {
  // Minimal valid 1x1 transparent PNG signature + chunks + optional trailing comment padding
  const baseBytes = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c63000100000500010d0a2db40000000049454e44ae426082',
    'hex',
  );
  if (extraTrailerByte === undefined) {
    return `data:image/png;base64,${baseBytes.toString('base64')}`;
  }
  const padded = Buffer.alloc(baseBytes.length + 5000, 0x41);
  baseBytes.copy(padded, 0);
  padded[padded.length - 1] = extraTrailerByte;
  return `data:image/png;base64,${padded.toString('base64')}`;
}

async function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      if (!addr || typeof addr === 'string') {
        srv.close();
        reject(new Error('Could not bind ephemeral port'));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
    srv.on('error', reject);
  });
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
    expect(validateBhuvanWmsConfig('https://evil.example.com/wms', 'layer1').configured).toBe(
      false,
    );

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
    const badSchema = await request(app).post('/api/damage/assess').send({ foo: 'bar' });
    expect(badSchema.status).toBe(400);

    // SVG text pretending to be PNG
    const fakePngBase64 = Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"></svg>').toString(
      'base64',
    );
    const badSig = await request(app)
      .post('/api/damage/assess')
      .send({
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
      models: { generateContent: mockGenerateContent },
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

    // Distinct image bypasses cache; mocked Gemini failure -> 502
    geminiService.clearCache();
    mockGenerateContent.mockRejectedValueOnce(
      Object.assign(new Error('INVALID_ARGUMENT'), { status: 400 }),
    );
    const errRes = await request(app)
      .post('/api/damage/assess')
      .send({
        imageBase64: createValid1x1PngBase64(0x77),
        mimeType: 'image/png',
        lowConnectivity: false,
      });
    expect(errRes.status).toBe(502);
    expect(errRes.body.error).toBeTruthy();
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
        functionCalls: [{ id: 'call-1', name: 'scoreZones', args: {} }],
        candidates: [{ content: { role: 'model', parts: [{ text: 'calling scoreZones' }] } }],
      })
      // Agent 1 Round 2: schema-valid JSON output
      .mockResolvedValueOnce(
        agentOk('Catalogued UAV detections near Zone A.', ['DET-001', 'ZONE-A']),
      )
      // Agent 2-5 JSON outputs
      .mockResolvedValueOnce(
        agentOk('Bridge deck destroyed on River Crossing.', ['DMG-001', 'ZONE-A']),
      )
      .mockResolvedValueOnce(
        agentOk('Corridor E-4 flooded; hospital access assessed.', ['FAC-001', 'E-4']),
      )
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
      models: { generateContent: mockGenerateContent },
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
      res.body.trace.some((t: { toolCalls?: Array<{ toolName: string }> }) =>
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

  it('returns JSON 404 for unknown /api routes, JSON 400 for malformed JSON, and JSON 413 for >7 MB bodies', async () => {
    const app = createApp();

    const notFound = await request(app).get('/api/unknown-endpoint');
    expect(notFound.status).toBe(404);
    expect(notFound.headers['content-type']).toMatch(/application\/json/);
    expect(notFound.body.error).toMatch(/not found/i);

    const malformed = await request(app)
      .post('/api/damage/assess')
      .set('Content-Type', 'application/json')
      .send('{"broken":');
    expect(malformed.status).toBe(400);
    expect(malformed.headers['content-type']).toMatch(/application\/json/);
    expect(malformed.body.error).toMatch(/malformed json/i);

    const oversizedPayload = JSON.stringify({ pad: 'x'.repeat(7_500_000) });
    const tooLarge = await request(app)
      .post('/api/damage/assess')
      .set('Content-Type', 'application/json')
      .send(oversizedPayload);
    expect(tooLarge.status).toBe(413);
    expect(tooLarge.headers['content-type']).toMatch(/application\/json/);
    expect(tooLarge.body.error).toMatch(/limit/i);
  });

  it('POST /api/damage/assess returns zero detections and honest unavailable message without Gemini key or in low-connectivity mode', async () => {
    vi.spyOn(geminiService, 'getClient').mockReturnValue(null);
    const app = createApp();

    const noKeyRes = await request(app).post('/api/damage/assess').send({
      imageBase64: createValid1x1PngBase64(),
      mimeType: 'image/png',
      lowConnectivity: false,
    });
    expect(noKeyRes.status).toBe(200);
    expect(noKeyRes.body.items).toEqual([]);
    expect(noKeyRes.body.source).toBe('COMPUTED');
    expect(noKeyRes.body.summary).toContain('AI damage analysis unavailable');

    const mockGenerateContent = vi.fn();
    vi.spyOn(geminiService, 'getClient').mockReturnValue({
      models: { generateContent: mockGenerateContent },
    } as never);

    const lowConnRes = await request(app).post('/api/damage/assess').send({
      imageBase64: createValid1x1PngBase64(),
      mimeType: 'image/png',
      lowConnectivity: true,
    });
    expect(lowConnRes.status).toBe(200);
    expect(lowConnRes.body.items).toEqual([]);
    expect(lowConnRes.body.summary).toContain('AI damage analysis unavailable');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('hashes complete image + MIME type + model in AI cache and expires entries after CACHE_TTL_MS', async () => {
    geminiService.clearCache();
    let nowMs = 1_700_000_000_000;
    vi.spyOn(Date, 'now').mockImplementation(() => nowMs);

    const mockGenerateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        summary: 'Verified damage result',
        detections: [],
      }),
    });
    vi.spyOn(geminiService, 'getClient').mockReturnValue({
      models: { generateContent: mockGenerateContent },
    } as never);

    const app = createApp();
    const imgA = createValid1x1PngBase64(0x11);
    const imgB = createValid1x1PngBase64(0x22);

    await request(app).post('/api/damage/assess').send({
      imageBase64: imgA,
      mimeType: 'image/png',
      lowConnectivity: false,
    });
    // Identical request hits cache
    await request(app).post('/api/damage/assess').send({
      imageBase64: imgA,
      mimeType: 'image/png',
      lowConnectivity: false,
    });
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);

    // Differing byte past index 4096 must NOT collide in cache
    await request(app).post('/api/damage/assess').send({
      imageBase64: imgB,
      mimeType: 'image/png',
      lowConnectivity: false,
    });
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);

    // Differing model must NOT reuse cache from default model
    process.env.GEMINI_MODEL = 'gemini-2.5-flash';
    await request(app).post('/api/damage/assess').send({
      imageBase64: imgA,
      mimeType: 'image/png',
      lowConnectivity: false,
    });
    expect(mockGenerateContent).toHaveBeenCalledTimes(3);

    // Advance past 60s TTL: cache entry expires
    nowMs += CACHE_TTL_MS + 1000;
    await request(app).post('/api/damage/assess').send({
      imageBase64: imgA,
      mimeType: 'image/png',
      lowConnectivity: false,
    });
    expect(mockGenerateContent).toHaveBeenCalledTimes(4);
  });

  it('counts quota on every attempt, aborts timed-out calls, skips retries on 429/400, and caps agent run calls', async () => {
    process.env.MAX_DAILY_AI_CALLS = '250';
    const beforeUsage = geminiService.getDailyUsage().used;

    // 1) Transient 503 retries once -> consumes 2 quota units
    let transientCalls = 0;
    const retried = await geminiService.withTimeoutAndRetry('test_retry', async () => {
      transientCalls += 1;
      if (transientCalls === 1) {
        throw Object.assign(new Error('Service unavailable'), { status: 503 });
      }
      return 'ok';
    });
    expect(retried).toBe('ok');
    expect(transientCalls).toBe(2);
    expect(geminiService.getDailyUsage().used).toBe(beforeUsage + 2);

    // 2) Quota (429) and invalid-request (400) must NOT retry
    let calls429 = 0;
    await expect(
      geminiService.withTimeoutAndRetry('test_429', async () => {
        calls429 += 1;
        throw Object.assign(new Error('RESOURCE_EXHAUSTED'), { status: 429 });
      }),
    ).rejects.toThrow();
    expect(calls429).toBe(1);

    let calls400 = 0;
    await expect(
      geminiService.withTimeoutAndRetry('test_400', async () => {
        calls400 += 1;
        throw Object.assign(new Error('INVALID_ARGUMENT'), { status: 400 });
      }),
    ).rejects.toThrow();
    expect(calls400).toBe(1);

    // 3) Timeout aborts AbortSignal cleanly
    let observedAborted = false;
    await expect(
      geminiService.withTimeoutAndRetry(
        'test_timeout',
        (signal) =>
          new Promise((_, reject) => {
            signal.addEventListener('abort', () => {
              observedAborted = signal.aborted;
              reject(new Error('aborted'));
            });
          }),
        { timeoutMs: 25, maxAttempts: 1 },
      ),
    ).rejects.toThrow('GEMINI_TIMEOUT');
    expect(observedAborted).toBe(true);

    // 4) Agent orchestrator enforces MAX_GEMINI_CALLS_PER_AGENT_RUN (12)
    const demo = createDemoFloodScenario();
    const infiniteToolCalls = vi.fn().mockResolvedValue({
      text: '',
      functionCalls: [{ id: 'c1', name: 'scoreZones', args: {} }],
      candidates: [{ content: { role: 'model', parts: [{ text: 'loop' }] } }],
    });
    vi.spyOn(geminiService, 'getClient').mockReturnValue({
      models: { generateContent: infiniteToolCalls },
    } as never);

    const pipelineRes = await runAgentPipeline({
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
    expect(infiniteToolCalls.mock.calls.length).toBeLessThanOrEqual(MAX_GEMINI_CALLS_PER_AGENT_RUN);
    expect(pipelineRes.trace).toHaveLength(6);
  });

  it('enforces stricter 6 req/min rate limit on POST /api/agents/run', async () => {
    const app = createApp();
    let lastStatus = 200;
    for (let i = 0; i < 8; i++) {
      const r = await request(app).post('/api/agents/run').send({});
      lastStatus = r.status;
      if (lastStatus === 429) break;
    }
    expect(lastStatus).toBe(429);
  });

  it('sets production CSP frame-ancestors to self, drops tfhub.dev, and ignores spoofed X-Forwarded-Host', async () => {
    const directives = buildCspDirectives(null);
    expect(directives['frame-ancestors']).toEqual(["'self'"]);
    expect(directives['connect-src']).not.toContain('https://tfhub.dev');

    const prevNodeEnv = process.env.NODE_ENV;
    try {
      process.env.NODE_ENV = 'production';
      const prodApp = createApp();
      const prodHealth = await request(prodApp).get('/api/health').set('Host', 'localhost:3000');
      expect(prodHealth.headers['content-security-policy']).toContain("frame-ancestors 'self'");
      expect(prodHealth.headers['content-security-policy']).not.toContain('tfhub.dev');

      // Spoofed X-Forwarded-Host must NOT bypass same-origin validation
      const crossOrigin = await request(prodApp)
        .post('/api/damage/assess')
        .set('Host', 'localhost:3000')
        .set('X-Forwarded-Host', 'evil.example')
        .set('Origin', 'https://evil.example')
        .send({});
      expect(crossOrigin.status).toBe(403);
    } finally {
      process.env.NODE_ENV = prevNodeEnv;
    }
  });

  it('production build creates dist-server/server.mjs and serves GET / and GET /api/health with HTTP 200', async () => {
    execFileSync('npm', ['run', 'build'], {
      cwd: process.cwd(),
      stdio: 'pipe',
    });

    const serverBundle = path.resolve(process.cwd(), 'dist-server', 'server.mjs');
    expect(fs.existsSync(serverBundle)).toBe(true);

    const port = await getFreePort();
    const child = spawn(process.execPath, [serverBundle], {
      cwd: process.cwd(),
      env: {
        ...process.env,
        NODE_ENV: 'production',
        PORT: String(port),
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    try {
      let ready = false;
      for (let attempt = 0; attempt < 40; attempt++) {
        try {
          const healthRes = await fetch(`http://127.0.0.1:${port}/api/health`);
          if (healthRes.status === 200) {
            const healthJson = (await healthRes.json()) as { status: string };
            expect(healthJson.status).toBe('ok');
            ready = true;
            break;
          }
        } catch {
          // Wait for server socket to bind
        }
        await new Promise((r) => setTimeout(r, 150));
      }
      expect(ready).toBe(true);

      const homeRes = await fetch(`http://127.0.0.1:${port}/`);
      expect(homeRes.status).toBe(200);
      const homeHtml = await homeRes.text();
      expect(homeHtml).toContain('<div id="root"></div>');

      const missingApiRes = await fetch(`http://127.0.0.1:${port}/api/does-not-exist`);
      expect(missingApiRes.status).toBe(404);
      const missingJson = (await missingApiRes.json()) as { error: string };
      expect(missingJson.error).toMatch(/not found/i);
    } finally {
      child.kill('SIGTERM');
    }
  }, 60_000);

  it('POST /api/change/classify validates crops, returns COMPUTED fallback offline, and classifies with mocked Gemini', async () => {
    const app = createApp();

    // Invalid payload -> 400
    const badReq = await request(app).post('/api/change/classify').send({ crops: [] });
    expect(badReq.status).toBe(400);

    // Spoofed SVG pretending to be PNG -> 400
    const fakePng = `data:image/png;base64,${Buffer.from('<svg></svg>').toString('base64')}`;
    const validPng = createValid1x1PngBase64();
    const badSig = await request(app)
      .post('/api/change/classify')
      .send({
        crops: [
          {
            id: 'CHG-1',
            beforeBase64: fakePng,
            afterBase64: validPng,
            mimeType: 'image/png',
            areaSqM: 250,
            meanDiff: 60,
          },
        ],
      });
    expect(badSig.status).toBe(400);

    // Low-connectivity fallback -> 200 COMPUTED
    const offlineRes = await request(app)
      .post('/api/change/classify')
      .send({
        lowConnectivity: true,
        crops: [
          {
            id: 'CHG-1',
            beforeBase64: validPng,
            afterBase64: validPng,
            mimeType: 'image/png',
            areaSqM: 250,
            meanDiff: 60,
          },
        ],
      });
    expect(offlineRes.status).toBe(200);
    expect(offlineRes.body.source).toBe('COMPUTED');
    expect(offlineRes.body.classifications[0].severity).toBe('high');

    // Mocked Gemini LIVE AI -> 200
    const mockGenerateContent = vi.fn().mockResolvedValue({
      text: JSON.stringify({
        classifications: [
          {
            id: 'CHG-1',
            classification: 'Inundated road embankment',
            severity: 'high',
            reason: 'Standing floodwater covers carriageway compared to pre-event baseline.',
          },
        ],
      }),
    });
    vi.spyOn(geminiService, 'getClient').mockReturnValue({
      models: { generateContent: mockGenerateContent },
    } as never);

    const liveRes = await request(app)
      .post('/api/change/classify')
      .send({
        lowConnectivity: false,
        crops: [
          {
            id: 'CHG-1',
            beforeBase64: validPng,
            afterBase64: validPng,
            mimeType: 'image/png',
            areaSqM: 250,
            meanDiff: 60,
          },
        ],
      });
    expect(liveRes.status).toBe(200);
    expect(liveRes.body.source).toBe('LIVE AI');
    expect(liveRes.body.classifications[0].classification).toBe('Inundated road embankment');

    // Mocked Gemini error -> 502
    mockGenerateContent.mockRejectedValueOnce(
      Object.assign(new Error('INVALID_ARGUMENT'), { status: 400 }),
    );
    const errRes = await request(app)
      .post('/api/change/classify')
      .send({
        lowConnectivity: false,
        crops: [
          {
            id: 'CHG-1',
            beforeBase64: validPng,
            afterBase64: validPng,
            mimeType: 'image/png',
            areaSqM: 250,
            meanDiff: 60,
          },
        ],
      });
    expect(errRes.status).toBe(502);
  });

  it('POST /api/mission/ask handles invalid input, offline COMPUTED fallback, Gemini tool calling, and 502 error', async () => {
    const app = createApp();
    const demo = createDemoFloodScenario();
    const mission = {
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
    };

    // Invalid question -> 400
    const badRes = await request(app).post('/api/mission/ask').send({ question: 'x', mission });
    expect(badRes.status).toBe(400);

    // Offline fallback -> 200 COMPUTED
    const offlineRes = await request(app)
      .post('/api/mission/ask')
      .send({
        question: 'Which zone needs rescue boats first?',
        mission: { ...mission, lowConnectivity: true },
      });
    expect(offlineRes.status).toBe(200);
    expect(offlineRes.body.source).toBe('COMPUTED');
    expect(offlineRes.body.answer).toContain('ZONE-A');

    // Mocked Gemini function calling round-trip -> 200 LIVE AI
    const mockGenerateContent = vi
      .fn()
      .mockResolvedValueOnce({
        text: '',
        functionCalls: [{ id: 'ask-1', name: 'scoreZones', args: {} }],
        candidates: [{ content: { role: 'model', parts: [{ text: 'calling scoreZones' }] } }],
      })
      .mockResolvedValueOnce({
        text: 'Send boats to ZONE-A near FAC-001 because E-4 is blocked.',
      });
    vi.spyOn(geminiService, 'getClient').mockReturnValue({
      models: { generateContent: mockGenerateContent },
    } as never);

    const liveRes = await request(app).post('/api/mission/ask').send({
      question: 'Which zone needs boats first?',
      mission,
    });
    expect(liveRes.status).toBe(200);
    expect(liveRes.body.source).toBe('LIVE AI');
    expect(liveRes.body.citedIds).toEqual(expect.arrayContaining(['ZONE-A', 'FAC-001', 'E-4']));
    expect(mockGenerateContent).toHaveBeenCalledTimes(2);

    // Gemini error -> 502
    mockGenerateContent.mockRejectedValueOnce(Object.assign(new Error('QUOTA'), { status: 429 }));
    const errRes = await request(app).post('/api/mission/ask').send({
      question: 'Which zone needs boats first?',
      mission,
    });
    expect(errRes.status).toBe(502);
  });

  it('POST /api/reports/situation validates input, generates LIVE AI report with mocked Gemini, and returns 502 on failure', async () => {
    const app = createApp();
    const demo = createDemoFloodScenario();
    const mission = {
      missionName: demo.missionName,
      lowConnectivity: false,
      detections: [],
      damageItems: [],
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

    const badLang = await request(app).post('/api/reports/situation').send({
      language: 'fr',
      allocationsSummary: 'none',
      mission,
    });
    expect(badLang.status).toBe(400);

    const mockGenerateContent = vi.fn().mockResolvedValueOnce({
      text: 'AI draft, verify before use\nResQAI Live Dispatch Summary for ZONE-A.',
    });
    vi.spyOn(geminiService, 'getClient').mockReturnValue({
      models: { generateContent: mockGenerateContent },
    } as never);

    const liveRes = await request(app).post('/api/reports/situation').send({
      language: 'en',
      allocationsSummary: 'REC-001: 2x Rescue Boat -> ZONE-A',
      mission,
    });
    expect(liveRes.status).toBe(200);
    expect(liveRes.body.source).toBe('LIVE AI');
    expect(liveRes.body.reportText).toContain('ResQAI');

    mockGenerateContent.mockRejectedValueOnce(Object.assign(new Error('QUOTA'), { status: 429 }));
    const errRes = await request(app).post('/api/reports/situation').send({
      language: 'en',
      allocationsSummary: 'REC-001: 2x Rescue Boat -> ZONE-A',
      mission,
    });
    expect(errRes.status).toBe(502);
  });
});
