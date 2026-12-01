export const ALLOWED_GEMINI_MODELS = [
  'gemini-4-hydrogen',
  'gemini-4-neon',
  'gemini-4-argon',
  'gemini-4-carbon',
  'gemini-3.1-flash-lite',
  'gemini-2.5-flash',
  'gemini-2.5-pro',
] as const;

export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export interface BhuvanWmsValidationResult {
  configured: boolean;
  wmsUrl: string | null;
  wmsLayer: string | null;
  origin: string | null;
  error: string | null;
}

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  geminiApiKey: string;
  geminiModel: string;
  googleMapsEnabled: false;
  bhuvanConfigured: boolean;
  bhuvanWmsUrl: string | null;
  bhuvanWmsLayer: string | null;
  bhuvanWmsOrigin: string | null;
  bhuvanConfigError: string | null;
  maxDailyAiCalls: number;
}

/**
 * Checks whether a hostname is an official ISRO or NRSC domain.
 */
export function isOfficialIsroOrNrscHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, '');
  return (
    host === 'nrsc.gov.in' ||
    host.endsWith('.nrsc.gov.in') ||
    host === 'isro.gov.in' ||
    host.endsWith('.isro.gov.in')
  );
}

/**
 * Validates BHUVAN_WMS_URL and BHUVAN_WMS_LAYER from environment variables.
 * Never invents URLs or layers; allows only HTTPS URLs on official ISRO/NRSC domains.
 */
export function validateBhuvanWmsConfig(
  rawUrl: string | undefined,
  rawLayer: string | undefined,
): BhuvanWmsValidationResult {
  const trimmedUrl = (rawUrl ?? '').trim();
  const trimmedLayer = (rawLayer ?? '').trim();

  if (!trimmedUrl && !trimmedLayer) {
    return {
      configured: false,
      wmsUrl: null,
      wmsLayer: null,
      origin: null,
      error: null,
    };
  }

  if (!trimmedUrl || !trimmedLayer) {
    return {
      configured: false,
      wmsUrl: null,
      wmsLayer: null,
      origin: null,
      error: 'Both BHUVAN_WMS_URL and BHUVAN_WMS_LAYER must be set together.',
    };
  }

  let parsed: URL;
  try {
    parsed = new URL(trimmedUrl);
  } catch {
    return {
      configured: false,
      wmsUrl: null,
      wmsLayer: null,
      origin: null,
      error: 'BHUVAN_WMS_URL is not a valid URL.',
    };
  }

  if (parsed.protocol !== 'https:') {
    return {
      configured: false,
      wmsUrl: null,
      wmsLayer: null,
      origin: null,
      error: 'BHUVAN_WMS_URL must use HTTPS.',
    };
  }

  if (parsed.username || parsed.password) {
    return {
      configured: false,
      wmsUrl: null,
      wmsLayer: null,
      origin: null,
      error: 'BHUVAN_WMS_URL must not contain embedded credentials.',
    };
  }

  if (!isOfficialIsroOrNrscHost(parsed.hostname)) {
    return {
      configured: false,
      wmsUrl: null,
      wmsLayer: null,
      origin: null,
      error: 'BHUVAN_WMS_URL must point to an official isro.gov.in or nrsc.gov.in domain.',
    };
  }

  if (!/^[A-Za-z0-9_.:-]{1,128}$/.test(trimmedLayer)) {
    return {
      configured: false,
      wmsUrl: null,
      wmsLayer: null,
      origin: null,
      error: 'BHUVAN_WMS_LAYER contains unsupported characters.',
    };
  }

  return {
    configured: true,
    wmsUrl: parsed.toString(),
    wmsLayer: trimmedLayer,
    origin: parsed.origin,
    error: null,
  };
}

/**
 * Resolves and validates the configured Gemini model ID from GEMINI_MODEL.
 */
export function resolveGeminiModel(rawModel: string | undefined): string {
  const candidate = (rawModel ?? '').trim();
  if (!candidate) return DEFAULT_GEMINI_MODEL;
  if ((ALLOWED_GEMINI_MODELS as readonly string[]).includes(candidate)) {
    return candidate;
  }
  logStructured('WARNING', 'invalid_gemini_model_fallback', {
    requested: candidate,
    fallback: DEFAULT_GEMINI_MODEL,
  });
  return DEFAULT_GEMINI_MODEL;
}

/**
 * Reads runtime server configuration from process.env without logging secret values.
 */
export function getServerConfig(): ServerConfig {
  const rawPortStr = (process.env.PORT ?? '').trim();
  const rawPort = rawPortStr ? Number(rawPortStr) : 3000;
  const rawCapStr = (process.env.MAX_DAILY_AI_CALLS ?? '').trim();
  const rawCap = rawCapStr ? Number(rawCapStr) : 250;
  const bhuvan = validateBhuvanWmsConfig(
    process.env.BHUVAN_WMS_URL,
    process.env.BHUVAN_WMS_LAYER,
  );
  return {
    port: Number.isInteger(rawPort) && rawPort >= 1 && rawPort <= 65535 ? rawPort : 3000,
    nodeEnv: (process.env.NODE_ENV ?? '').trim() || 'development',
    geminiApiKey: (process.env.GEMINI_API_KEY ?? '').trim(),
    geminiModel: resolveGeminiModel(process.env.GEMINI_MODEL),
    googleMapsEnabled: false,
    bhuvanConfigured: bhuvan.configured,
    bhuvanWmsUrl: bhuvan.wmsUrl,
    bhuvanWmsLayer: bhuvan.wmsLayer,
    bhuvanWmsOrigin: bhuvan.origin,
    bhuvanConfigError: bhuvan.error,
    maxDailyAiCalls: Number.isFinite(rawCap) && rawCap >= 1 ? Math.floor(rawCap) : 250,
  };
}

/**
 * Emits structured JSON logs to stdout for Render / Cloud Logging.
 */
export function logStructured(
  severity: 'INFO' | 'WARNING' | 'ERROR',
  event: string,
  metadata: Record<string, string | number | boolean | null | undefined> = {},
): void {
  const entry = {
    service: 'resqai',
    severity,
    event,
    timestamp: new Date().toISOString(),
    ...metadata,
  };
  process.stdout.write(`${JSON.stringify(entry)}\n`);
}
