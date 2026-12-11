import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { csrfCookieGuard } from './server/auth.ts';
import { cleanupExpiredSessions } from './server/db.ts';
import { setupRealtimeServer } from './server/realtime.ts';
import { createApiRouter } from './server/routes.ts';

async function startServer(): Promise<void> {
  const app = express();
  app.set('trust proxy', 1);

  // Security headers compatible with AI Studio iframe
  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    next();
  });

  app.use(express.json({ limit: '4mb' }));
  app.use(cookieParser());
  app.use('/api', csrfCookieGuard);
  app.use('/api', createApiRouter());
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  app.use((err: unknown, req: express.Request, res: express.Response, _next: express.NextFunction) => {
    console.error('Unhandled request error:', req.method, req.originalUrl, err);
    if (res.headersSent) return;
    if (req.path.startsWith('/api')) {
      res.status(500).json({ error: 'Server error while processing request.' });
      return;
    }
    res.status(500).send('Internal Server Error');
  });

  // Clean expired sessions every 30 minutes
  cleanupExpiredSessions();
  setInterval(cleanupExpiredSessions, 30 * 60 * 1000).unref();

  const server = http.createServer(app);
  setupRealtimeServer(server);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MAGIC CHAT server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
