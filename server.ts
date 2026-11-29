import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './server/controllers/apiRouter';
import { authService } from './server/services/authService';
import { mmsRepository } from './server/repositories/mmsRepository';

async function startServer() {
  // Initialize repository, hydrate from Google Sheet if configured, and sync env-configured admin
  mmsRepository.load();
  await mmsRepository.ensureHydrated();
  await authService.ensureEnvAdminSync();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Mount versioned institutional API (/api/v1)
  app.use('/api/v1', createApiRouter());

  const isProd = process.env.NODE_ENV === 'production';

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[MMS] Mentorium Management System running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[MMS] Failed to start server:', err);
  process.exit(1);
});
