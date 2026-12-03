import 'dotenv/config';
import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { Server as SocketIOServer } from 'socket.io';
import { createAuthRouter } from './server/authRoutes.ts';
import { SightlineDb } from './server/db.ts';
import { GameServer } from './server/gameServer.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

async function startServer(): Promise<void> {
  const app = express();
  const httpServer = http.createServer(app);
  const PORT = Number(process.env.PORT) || 3000;
  const isProd = process.env.NODE_ENV === 'production';

  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  const db = new SightlineDb();

  // Attach Socket.IO to the same HTTP server on port 3000
  const io = new SocketIOServer(httpServer, {
    path: '/socket.io',
    transports: ['websocket', 'polling'],
    perMessageDeflate: false,
    pingInterval: 10000,
    pingTimeout: 15000,
    maxHttpBufferSize: 16 * 1024,
  });

  const gameServer = new GameServer(io, db);

  // SQLite-backed operator authentication API
  app.use('/api/auth', createAuthRouter(db));

  // Health & room telemetry API endpoint
  app.get('/api/health', (_req, res) => {
    const stats = gameServer.getStats();
    res.json({
      status: 'ok',
      service: 'sightline-sniper-server',
      developer: 'Cris Manzano',
      ...stats,
      uptimeSeconds: Math.round(process.uptime()),
    });
  });

  if (!isProd) {
    // Development mode: mount Vite middleware cleanly (never inside vite.config.ts)
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    // Production mode: serve compiled static bundle
    // Never cache index.html so mobile browsers immediately pick up new deployments
    const distPath = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distPath, 'assets'), { maxAge: '1y', immutable: true }),
    );
    app.use(
      express.static(distPath, {
        index: false,
        maxAge: '10m',
      }),
    );
    app.get('*', (_req, res) => {
      res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
      res.setHeader('Pragma', 'no-cache');
      res.setHeader('Expires', '0');
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`[SIGHTLINE] Server listening on http://0.0.0.0:${PORT} (${isProd ? 'production' : 'development'})`);
  });

  const shutdown = () => {
    gameServer.dispose();
    io.close();
    db.close();
    httpServer.close(() => {
      process.exit(0);
    });
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('[SIGHTLINE] Fatal server startup error:', err);
  process.exit(1);
});
