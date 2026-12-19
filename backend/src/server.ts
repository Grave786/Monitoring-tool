import { createApp } from './app.js';
import { env } from './config/env.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { startRetentionCron, stopRetentionCron } from './services/retention.service.js';
import { startIdleAlertCron, stopIdleAlertCron } from './services/idleAlert.service.js';
import { logger } from './utils/logger.js';
async function bootstrap() {
  try {
    logger.info('Initializing Workforce Monitoring Backend Service...');

    // Connect to database
    await connectDatabase();

    logger.info(`HRMS authentication: ${env.HRMS_AUTH_ENABLED ? 'ENABLED' : 'DISABLED'}`);

    const runBackgroundJobs = env.NODE_ENV === 'production' || env.ENABLE_BACKGROUND_JOBS;
    if (runBackgroundJobs) {
      startRetentionCron();
      startIdleAlertCron();
      logger.info('Background jobs started: retentionCron, idleAlertCron');
    } else {
      logger.info('Background jobs skipped (NODE_ENV !== production and ENABLE_BACKGROUND_JOBS !== true).');
    }

    const app = createApp();

    const server = app.listen(env.PORT, '0.0.0.0', () => {
      logger.info(`Backend API server running in [${env.NODE_ENV}] mode on 0.0.0.0:${env.PORT}`);
      logger.info(`Health check available at http://localhost:${env.PORT}/api/v1/health`);
    });

    // Graceful shutdown handling
    const shutdown = async (signal: string) => {
      logger.info(`Received ${signal}. Shutting down gracefully...`);
      stopRetentionCron();
      stopIdleAlertCron();
      server.close(async () => {
        logger.info('HTTP server closed.');
        await disconnectDatabase();
        process.exit(0);
      });

      // Force shutdown after 10 seconds timeout
      setTimeout(() => {
        logger.error('Forced shutdown due to timeout.');
        process.exit(1);
      }, 10000);
    };

    process.on('SIGINT', () => shutdown('SIGINT'));
    process.on('SIGTERM', () => shutdown('SIGTERM'));

  } catch (error) {
    logger.error(`Failed to start server: ${(error as Error).message}`);
    process.exit(1);
  }
}

bootstrap();
