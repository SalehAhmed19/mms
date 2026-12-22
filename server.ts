import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { createApiRouter } from './server/controllers/apiRouter';
import { authService } from './server/services/authService';
import { mmsRepository } from './server/repositories/mmsRepository';
import { injectPublicSeoIntoHtml } from './src/lib/seoMeta';

async function startServer() {
  // Hydrate repository (Supabase when configured, local JSON store fallback in dev) and sync env-configured admin
  await mmsRepository.ensureHydrated();
  mmsRepository.load();
  await authService.ensureEnvAdminSync();

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '2mb' }));

  // Mount versioned institutional API (/api/v1)
  app.use('/api/v1', createApiRouter());

  const isProd = process.env.NODE_ENV === 'production';

  const getPublicHtmlWithSeo = (rawHtml: string, req: express.Request): string => {
    const db = mmsRepository.loadLive();
    const canonicalBase =
      process.env.APP_URL?.trim() || `${req.protocol}://${req.get('host') || 'localhost:3000'}`;
    const canonicalUrl = `${canonicalBase.replace(/\/$/, '')}/`;
    return injectPublicSeoIntoHtml(rawHtml, db.websiteSettings, canonicalUrl);
  };

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });

    // Serve dynamically SEO-hydrated HTML for public root link shares (WhatsApp, Facebook, X, crawlers)
    app.get(['/', '/index.html'], async (req, res, next) => {
      try {
        const indexPath = path.resolve(process.cwd(), 'index.html');
        const rawTemplate = fs.readFileSync(indexPath, 'utf-8');
        const withSeo = getPublicHtmlWithSeo(rawTemplate, req);
        const transformed = await vite.transformIndexHtml(req.originalUrl, withSeo);
        res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).end(transformed);
      } catch (err) {
        next(err);
      }
    });

    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    const distIndexPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir, { index: false }));
    app.get('*', (req, res) => {
      const rawHtml = fs.readFileSync(distIndexPath, 'utf-8');
      const withSeo = getPublicHtmlWithSeo(rawHtml, req);
      res.status(200).set({ 'Content-Type': 'text/html; charset=utf-8' }).send(withSeo);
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
