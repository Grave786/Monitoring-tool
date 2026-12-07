import { Router, Request, Response } from 'express';
import mongoose from 'mongoose';

export const healthRouter = Router();

const getHealthStatus = () => {
  const dbState = mongoose.connection.readyState;
  const dbStatusMap: Record<number, string> = {
    0: 'disconnected',
    1: 'connected',
    2: 'connecting',
    3: 'disconnecting',
  };

  const isHealthy = dbState === 1;

  return {
    success: true,
    message: isHealthy ? 'System is healthy' : 'System is experiencing degraded service',
    data: {
      status: isHealthy ? 'healthy' : 'degraded',
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.floor(process.uptime()),
      environment: process.env.NODE_ENV || 'development',
      version: '1.0.0',
      database: {
        state: dbStatusMap[dbState] || 'unknown',
        connected: isHealthy,
        host: mongoose.connection.host || 'unknown',
        databaseName: mongoose.connection.name || 'unknown',
      },
      system: {
        nodeVersion: process.version,
        memoryUsageMb: {
          rss: Math.round(process.memoryUsage().rss / 1024 / 1024),
          heapTotal: Math.round(process.memoryUsage().heapTotal / 1024 / 1024),
          heapUsed: Math.round(process.memoryUsage().heapUsed / 1024 / 1024),
        },
      },
    },
    meta: {
      serverTime: Date.now(),
    },
  };
};

healthRouter.get('/health', (req: Request, res: Response) => {
  const health = getHealthStatus();
  const statusCode = health.data.database.connected ? 200 : 503;
  res.status(statusCode).json(health);
});

healthRouter.get('/api/v1/health', (req: Request, res: Response) => {
  const health = getHealthStatus();
  const statusCode = health.data.database.connected ? 200 : 503;
  res.status(statusCode).json(health);
});
