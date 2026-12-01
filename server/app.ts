import compression from 'compression';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { logStructured } from './config.ts';
import {
  buildSecurityHeadersMiddleware,
  createGeneralApiLimiter,
  enforceSameOrigin,
} from './middleware/security.ts';
import { createApiRouter } from './routes/api.ts';

/**
 * Builds the configured Express application without binding to a TCP port
 * (allowing Supertest integration tests to invoke routes directly).
 */
export function createApp(): Express {
  const app = express();

  // Required on Render so express-rate-limit reads X-Forwarded-For accurately
  app.set('trust proxy', 1);

  app.use(compression());
  app.use(buildSecurityHeadersMiddleware());
  app.use(express.json({ limit: '7mb' }));

  app.use('/api', createGeneralApiLimiter());
  app.use('/api', enforceSameOrigin);
  app.use('/api', createApiRouter());
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  // JSON body parser and generic error handler — never expose stack traces or secrets
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    const httpErr = err as { type?: string; status?: number; statusCode?: number } | null;
    const status = httpErr?.status ?? httpErr?.statusCode;
    if (httpErr?.type === 'entity.too.large' || status === 413) {
      res.status(413).json({ error: 'Request payload exceeds the 7 MB limit.' });
      return;
    }
    if (httpErr?.type === 'entity.parse.failed' || (err instanceof SyntaxError && status === 400)) {
      res.status(400).json({ error: 'Malformed JSON request body.' });
      return;
    }
    logStructured('ERROR', 'unhandled_server_error', {
      message: err instanceof Error ? err.message : 'unknown_error',
    });
    res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}
