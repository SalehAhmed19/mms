// Patched 2026-12-12 (login-fix): original api.ts + JSON error handler only.
import express from 'express';
import serverless from 'serverless-http';
import { createApiRouter } from '../../server/controllers/apiRouter';
import { authService } from '../../server/services/authService';
import { mmsRepository } from '../../server/repositories/mmsRepository';

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
app.use(express.json({ limit: '2mb' }));

let envAdminSynced = false;

app.use(async (req, _res, next) => {
  try {
    const rawMinVer = req.headers['x-mms-min-version'];
    const parsedMinVer =
      typeof rawMinVer === 'string' && /^\d+$/.test(rawMinVer.trim())
        ? Number.parseInt(rawMinVer.trim(), 10)
        : 0;
    const minVersion = Number.isSafeInteger(parsedMinVer) && parsedMinVer > 0 ? parsedMinVer : 0;

    await mmsRepository.ensureHydrated({ minVersion });

    if (!envAdminSynced) {
      envAdminSynced = true;
      await authService.ensureEnvAdminSync().catch((err) => {
        envAdminSynced = false;
        throw err;
      });
    }
    next();
  } catch (err) {
    next(err);
  }
});

const apiRouter = createApiRouter();
// Support both original rewritten path (/api/v1/...) and direct function path (/.netlify/functions/api/...)
app.use('/api/v1', apiRouter);
app.use('/.netlify/functions/api', apiRouter);
app.use('/', apiRouter);

// JSON error handler: hydrate/backend failures must reach the frontend as
// JSON with a readable message, not Express's default HTML error page
// (which the login screen can only show as "Unable to sign in").
// eslint-disable-next-line @typescript-eslint/no-unused-vars
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  const message = err instanceof Error ? err.message : 'Internal server error';
  console.error('[api] request failed:', err);
  if (!res.headersSent) {
    res.status(500).json({ success: false, error: message });
  }
});

const serverlessHandler = serverless(app);

export const handler = async (event: unknown, context: unknown) => {
  return serverlessHandler(event as Parameters<typeof serverlessHandler>[0], context as Parameters<typeof serverlessHandler>[1]);
};
