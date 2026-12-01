import type {NextFunction, Request, Response} from 'express';
import rateLimit from 'express-rate-limit';
import helmet from 'helmet';
import {getServerConfig} from '../config.ts';

/**
 * Builds strict Content Security Policy directives.
 * Google Maps hosts are excluded; an official ISRO/NRSC Bhuvan WMS origin is added
 * dynamically ONLY when validated by validateBhuvanWmsConfig.
 */
export function buildCspDirectives(bhuvanWmsOrigin: string | null): Record<string, string[]> {
  const imgSrc = ["'self'", 'data:', 'blob:'];
  const connectSrc = [
    "'self'",
    'https://storage.googleapis.com',
    'https://tfhub.dev',
    'blob:',
  ];

  if (bhuvanWmsOrigin) {
    imgSrc.push(bhuvanWmsOrigin);
    connectSrc.push(bhuvanWmsOrigin);
  }

  return {
    'default-src': ["'self'"],
    'script-src': ["'self'", "'wasm-unsafe-eval'"],
    'style-src': ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
    'font-src': ["'self'", 'https://fonts.gstatic.com', 'data:'],
    'img-src': imgSrc,
    'connect-src': connectSrc,
    'media-src': ["'self'", 'blob:', 'data:'],
    'worker-src': ["'self'", 'blob:'],
    'frame-ancestors': ["'self'", 'https://aistudio.google.com', 'https://*.google.com'],
  };
}

/**
 * Configures Helmet with strict production CSP including WASM support for MediaPipe
 * and optional validated Bhuvan WMS tile origin.
 */
export function buildSecurityHeadersMiddleware() {
  const cfg = getServerConfig();
  if (cfg.nodeEnv !== 'production') {
    return (_req: Request, _res: Response, next: NextFunction) => next();
  }

  return helmet({
    contentSecurityPolicy: {
      useDefaults: true,
      directives: buildCspDirectives(cfg.bhuvanWmsOrigin),
    },
    crossOriginEmbedderPolicy: false,
    crossOriginResourcePolicy: {policy: 'same-origin'},
  });
}

/**
 * Enforces same-origin requests for mutating API endpoints without wildcard CORS.
 */
export function enforceSameOrigin(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (!origin) {
    next();
    return;
  }
  const host = req.headers['x-forwarded-host'] ?? req.headers.host;
  if (!host) {
    next();
    return;
  }
  try {
    const parsedOrigin = new URL(origin);
    const normalizedHost = Array.isArray(host) ? host[0] : host;
    if (parsedOrigin.host === normalizedHost) {
      next();
      return;
    }
  } catch {
    // Reject malformed origin header below
  }
  res.status(403).json({error: 'Cross-origin request rejected.'});
}

/**
 * Validates binary image magic-byte signatures for JPEG, PNG, and WebP and enforces a 6 MB decoded cap.
 */
export function validateBase64ImagePayload(
  base64Input: string,
  expectedMime: 'image/jpeg' | 'image/png' | 'image/webp',
): {ok: true; bytes: Buffer; cleanBase64: string} | {ok: false; reason: string} {
  const cleanBase64 = base64Input.replace(/^data:[^;]+;base64,/, '').trim();
  const bytes = Buffer.from(cleanBase64, 'base64');

  if (bytes.length < 16) {
    return {ok: false, reason: 'Image payload is too small or corrupted.'};
  }
  if (bytes.length > 6 * 1024 * 1024) {
    return {ok: false, reason: 'Image exceeds the 6 MB memory upload limit.'};
  }

  const isJpeg = bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  const isPng =
    bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  const isWebp =
    bytes.subarray(0, 4).toString('ascii') === 'RIFF' &&
    bytes.subarray(8, 12).toString('ascii') === 'WEBP';

  if (expectedMime === 'image/jpeg' && !isJpeg) {
    return {ok: false, reason: 'File signature does not match JPEG.'};
  }
  if (expectedMime === 'image/png' && !isPng) {
    return {ok: false, reason: 'File signature does not match PNG.'};
  }
  if (expectedMime === 'image/webp' && !isWebp) {
    return {ok: false, reason: 'File signature does not match WebP.'};
  }

  return {ok: true, bytes, cleanBase64};
}

/**
 * Creates a per-app general API rate limiter instance.
 */
export function createGeneralApiLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    max: 120,
    standardHeaders: true,
    legacyHeaders: false,
    message: {error: 'Too many requests. Please slow down.'},
  });
}

/**
 * Creates a per-app AI route rate limiter instance (25 req/min per IP).
 */
export function createAiRouteLimiter() {
  return rateLimit({
    windowMs: 60 * 1000,
    max: 25,
    standardHeaders: true,
    legacyHeaders: false,
    message: {error: 'AI analysis rate limit reached. Please wait a moment and retry.'},
  });
}
