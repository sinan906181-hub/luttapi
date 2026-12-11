import 'dotenv/config';
import http from 'node:http';
import path from 'node:path';
import cookieParser from 'cookie-parser';
import express from 'express';
import { createServer as createViteServer } from 'vite';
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

  // Clean expired sessions every 30 minutes
  cleanupExpiredSessions();
  setInterval(cleanupExpiredSessions, 30 * 60 * 1000).unref();

  const server = http.createServer(app);
  setupRealtimeServer(server);

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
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

  const PORT = 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MAGIC CHAT server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
