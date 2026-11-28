import express from 'express';
import serverless from 'serverless-http';
import { createApiRouter } from '../../server/controllers/apiRouter';
import { authService } from '../../server/services/authService';
import { mmsRepository } from '../../server/repositories/mmsRepository';

const app = express();
app.disable('x-powered-by');
app.use(express.json({ limit: '2mb' }));

// Ensure Google Sheet state hydration and env-configured Super Admin sync once per cold start
let bootPromise: Promise<void> | null = null;
function ensureBootstrapped(): Promise<void> {
  if (!bootPromise) {
    bootPromise = (async () => {
      await mmsRepository.ensureHydrated();
      await authService.ensureEnvAdminSync();
    })().catch((err) => {
      bootPromise = null;
      throw err;
    });
  }
  return bootPromise;
}

app.use(async (_req, _res, next) => {
  try {
    await ensureBootstrapped();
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

const serverlessHandler = serverless(app);

export const handler = async (event: unknown, context: unknown) => {
  return serverlessHandler(event as Parameters<typeof serverlessHandler>[0], context as Parameters<typeof serverlessHandler>[1]);
};
