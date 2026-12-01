import compression from 'compression';
import express, {type Express, type NextFunction, type Request, type Response} from 'express';
import {logStructured} from './config.ts';
import {
  buildSecurityHeadersMiddleware,
  createGeneralApiLimiter,
  enforceSameOrigin,
} from './middleware/security.ts';
import {createApiRouter} from './routes/api.ts';

/**
 * Builds the configured Express application without binding to a TCP port
 * (allowing Supertest integration tests to invoke routes directly).
 */
export function createApp(): Express {
  const app = express();

  // Required on Google Cloud Run so express-rate-limit reads X-Forwarded-For accurately
  app.set('trust proxy', 1);

  app.use(compression());
  app.use(buildSecurityHeadersMiddleware());
  app.use(express.json({limit: '7mb'}));

  app.use('/api', createGeneralApiLimiter());
  app.use('/api', enforceSameOrigin);
  app.use('/api', createApiRouter());

  // Generic error handler — never expose stack traces or secrets
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    logStructured('ERROR', 'unhandled_server_error', {
      message: err instanceof Error ? err.message : 'unknown_error',
    });
    res.status(500).json({error: 'Internal server error.'});
  });

  return app;
}
