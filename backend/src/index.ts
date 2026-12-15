import http from 'http';
import type { Socket } from 'net';
import express, { Request, Response } from 'express';
import cors from 'cors';
import { pinoHttp } from 'pino-http';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { pool } from './db/index.js';
import { errorHandler } from './middleware/errorHandler.js';
import { healthRouter } from './routes/health.js';
import { callsRouter } from './routes/calls.js';
import { internalRouter } from './routes/internal.js';
import { callService } from './services/callService.js';
import { downloadPendingRecordings, getRecordingsDir } from './services/recordingDownloader.js';
import { s3Service } from './services/s3Service.js';
import { authRouter } from './routes/auth.js';
import { contactRouter } from './routes/contact.js';
import { campaignsRouter } from './routes/campaigns.js';
import { billingRouter } from './routes/billing.js';
import { settingsRouter } from './routes/settings.js';
import { realEstateRouter } from './routes/realEstate.js';
import { logisticsRouter } from './routes/logistics.js';
import { systemRouter } from './routes/system.js';
import { requireAuth } from './middleware/auth.js';
import { authService } from './services/authService.js';
import { realEstateCallService } from './services/realEstateCallService.js';
import { campaignService } from './services/campaignService.js';
import { providerAlertService } from './services/providerAlertService.js';

export const app = express();

// Disable ETag generation to prevent 304 Not Modified caching on API responses
app.set('etag', false);

// Prevent browser/client-side caching on all API responses
app.use((_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Expires', '0');
  next();
});

// Enable CORS for frontend Vite dev server and production
app.use(cors());

// Structured request logging with Pino (filtered to suppress repetitive dashboard polling spam)
app.use(
  pinoHttp({
    logger,
    autoLogging: {
      ignore: (req) => {
        const url = req.url || '';
        // Silence health checks, favicon, and routine frontend polling GET requests
        return (
          url === '/health' ||
          url.startsWith('/favicon') ||
          (req.method === 'GET' && (
            url.startsWith('/api/calls') ||
            url.startsWith('/api/retries') ||
            url.startsWith('/api/campaigns') ||
            url.startsWith('/api/billing') ||
            url.startsWith('/api/auth/me') ||
            url.startsWith('/api/leads') ||
            url.startsWith('/api/real-estate') ||
            url.startsWith('/api/logistics')
          ))
        );
      },
    },
    customSuccessMessage: (req, res) => `${req.method} ${req.url} ${res.statusCode}`,
    customErrorMessage: (req, res, err) => `${req.method} ${req.url} ${res.statusCode}: ${err.message}`,
    serializers: {
      req: (req) => ({
        method: req.method,
        url: req.url,
      }),
      res: (res) => ({
        statusCode: res.statusCode,
      }),
    },
  })
);

// Body parsers for all other endpoints
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true, limit: '50mb' }));
app.use(express.text({ type: ['text/csv', 'text/plain'], limit: '50mb' }));

// Register routes
app.use(healthRouter);
app.use(internalRouter);
app.use(authRouter);
app.use(contactRouter);
app.use(realEstateRouter);
app.use(logisticsRouter);
app.use(requireAuth, callsRouter);
app.use(requireAuth, campaignsRouter);
app.use(requireAuth, billingRouter);
app.use(requireAuth, settingsRouter);
app.use(requireAuth, systemRouter);

// 404 handler
app.use((req: Request, res: Response) => {
  res.status(404).json({ error: `Route not found: ${req.method} ${req.path}` });
});

// Central error handler
app.use(errorHandler);

// Background timers
let sweeperInterval: NodeJS.Timeout | null = null;
let recordingInterval: NodeJS.Timeout | null = null;
let campaignInterval: NodeJS.Timeout | null = null;

// A slow run (e.g. many Exotel lookups) must not overlap the next tick: overlapping reconciler runs finalized the
// same call twice (duplicate outcomes / campaign counters).
const running = { sweeper: false, recording: false };
async function runGuarded(key: keyof typeof running, label: string, fn: () => Promise<unknown>) {
  if (running[key]) {
    logger.warn(`${label} still running from the previous tick; skipping this tick`);
    return;
  }
  running[key] = true;
  try {
    await fn();
  } catch (err: any) {
    logger.error({ err }, `Error running ${label}`);
  } finally {
    running[key] = false;
  }
}

process.on('unhandledRejection', (reason) => {
  logger.error({ reason }, 'Unhandled promise rejection');
});

// Start server if not imported as module in tests
if (process.env.NODE_ENV !== 'test') {
  const server = app.listen(env.PORT, () => {
    logger.info(`🚀 AI Calling Backend listening on port ${env.PORT} (${env.NODE_ENV})`);
    logger.info(`👉 Health check: http://localhost:${env.PORT}/health`);
    logger.info(`👉 Calls API:    http://localhost:${env.PORT}/calls`);

    // Ensure default admin user is seeded
    authService.ensureDefaultAdmin().catch((err: any) => {
      logger.error({ err }, 'Error checking/seeding default admin');
    });

    // Auto-backfill any missing real estate property details from call transcripts
    realEstateCallService.autoBackfillMissingDetails().catch((err: any) => {
      logger.error({ err }, 'Error auto-backfilling real estate property details');
    });

    // Start stuck calls reconciler every 30 seconds
    sweeperInterval = setInterval(() => {
      void runGuarded('sweeper', 'stuck calls reconciler', () => callService.reconcileStuckCalls());
    }, 30000);

    // Start continuous campaign auto-dialer processor every 10 seconds
    campaignInterval = setInterval(() => {
      campaignService.processRunningCampaigns().catch((err: any) => {
        logger.error({ err }, 'Error running campaign auto-dialer');
      });
    }, 10000);
    // Run once on startup to resume any ongoing campaigns
    campaignService.processRunningCampaigns().catch(() => {});

    // Start recording downloader every 5 minutes
    // Per spec: Exotel recording appears 1–15 min after call, valid for 24 h
    recordingInterval = setInterval(() => {
      void runGuarded('recording', 'recording downloader', () => downloadPendingRecordings());
    }, 5 * 60 * 1000);
    // Run once on startup to catch any recordings missed during downtime
    void runGuarded('recording', 'recording downloader', () => downloadPendingRecordings());

    // Sync any local recordings to AWS S3 on startup
    if (s3Service.isConfigured()) {
      s3Service.syncLocalRecordings(getRecordingsDir()).catch((err) => {
        logger.warn({ err: err?.message }, 'Error during startup S3 recording sync');
      });
    }

    // Monitor OpenRouter key credit/limit every 2 minutes
    providerAlertService.checkOpenRouterKeyUsage().catch(() => {});
    setInterval(() => {
      providerAlertService.checkOpenRouterKeyUsage().catch(() => {});
    }, 2 * 60 * 1000);
  });

  // Proxy Exotel WebSocket media stream upgrades from port 3000 to Python Audio Bridge on port 8088
  server.on('upgrade', (req, socket, head) => {
    socket.on('error', (err) => {
      logger.debug({ err: err.message }, 'Incoming upgrade socket error');
    });

    if (req.url && req.url.startsWith('/api/exotel/media-stream')) {
      const proxyReq = http.request({
        port: Number(env.EXOTEL_BRIDGE_PORT || 8088),
        host: env.EXOTEL_BRIDGE_HOST || '127.0.0.1',
        method: req.method,
        path: req.url,
        headers: req.headers,
      });

      proxyReq.on('upgrade', (proxyRes, proxySocket, proxyHead) => {
        // Disable Nagle's algorithm on both legs: 20-40 ms audio packets must be sent immediately,
        // otherwise TCP can hold them back and add jitter/latency to the call audio.
        (socket as Socket).setNoDelay?.(true);
        proxySocket.setNoDelay(true);

        socket.on('error', (err) => {
          logger.debug({ err: err.message }, 'Client socket error in Exotel proxy');
          if (!proxySocket.destroyed) proxySocket.destroy();
        });
        proxySocket.on('error', (err) => {
          logger.debug({ err: err.message }, 'Proxy socket error in Exotel proxy');
          if (!socket.destroyed) socket.destroy();
        });

        let rawHeaders = `HTTP/1.1 101 Switching Protocols\r\n`;
        for (const [k, v] of Object.entries(proxyRes.headers)) {
          if (Array.isArray(v)) {
            for (const item of v) rawHeaders += `${k}: ${item}\r\n`;
          } else if (v) {
            rawHeaders += `${k}: ${v}\r\n`;
          }
        }
        rawHeaders += '\r\n';
        socket.write(rawHeaders);
        if (proxyHead && proxyHead.length) socket.write(proxyHead);
        if (head && head.length) proxySocket.write(head);
        proxySocket.pipe(socket);
        socket.pipe(proxySocket);

        proxySocket.on('close', () => {
          if (!socket.destroyed) socket.destroy();
        });
        socket.on('close', () => {
          if (!proxySocket.destroyed) proxySocket.destroy();
        });
      });

      proxyReq.on('response', (proxyRes) => {
        // Bridge refused the upgrade (wrong path, crashed handler...). Without this the Exotel socket just hung.
        logger.error({ status: proxyRes.statusCode, url: req.url }, 'Python bridge did not accept the WebSocket upgrade');
        proxyRes.resume();
        socket.write(`HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n`);
        socket.destroy();
      });

      proxyReq.setTimeout(8000, () => {
        logger.error({ url: req.url }, 'Python bridge upgrade timed out');
        proxyReq.destroy();
      });

      proxyReq.on('error', (err) => {
        logger.error({ err: err.message }, 'Exotel WebSocket upgrade proxy error (is the Python bridge running?)');
        socket.write('HTTP/1.1 502 Bad Gateway\r\nConnection: close\r\n\r\n');
        socket.destroy();
      });

      proxyReq.end();
    } else {
      // Unknown upgrade path: close it instead of leaking a half-open socket
      socket.write('HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n');
      socket.destroy();
    }
  });

  const gracefulShutdown = (signal: string) => {
    logger.info(`Received ${signal}. Shutting down gracefully...`);
    if (sweeperInterval) clearInterval(sweeperInterval);
    if (recordingInterval) clearInterval(recordingInterval);
    if (campaignInterval) clearInterval(campaignInterval);
    // Live Exotel call sockets keep server.close() waiting forever: force-exit after a grace period.
    setTimeout(() => {
      logger.warn('Graceful shutdown timed out; forcing exit.');
      process.exit(1);
    }, 15000).unref();
    server.close(async () => {
      logger.info('HTTP server closed.');
      try {
        await pool.end();
        logger.info('Database pool closed.');
      } catch (err) {
        logger.error({ err }, 'Error closing database pool');
      }
      process.exit(0);
    });
  };

  process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));
  process.on('SIGINT', () => gracefulShutdown('SIGINT'));
}
