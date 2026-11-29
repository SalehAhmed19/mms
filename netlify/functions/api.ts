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

const serverlessHandler = serverless(app);

export const handler = async (event: unknown, context: unknown) => {
  return serverlessHandler(event as Parameters<typeof serverlessHandler>[0], context as Parameters<typeof serverlessHandler>[1]);
};
