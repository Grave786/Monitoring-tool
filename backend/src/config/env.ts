import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const envSchema = z.object({
  PORT: z.string().default('5000').transform((val) => parseInt(val, 10)),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  MONGODB_URI: z.string().default('mongodb://127.0.0.1:27017/monitoring_platform'),
  MONGODB_DB_NAME: z.string().trim().min(1).default('Monitoring-tool'),
  HRMS_DB_NAME: z.string().trim().min(1).default('HRMS'),
  HRMS_AUTH_ENABLED: z
    .string()
    .optional()
    .transform((val) => (val || '').trim().toLowerCase() === 'true'),
  ENABLE_BACKGROUND_JOBS: z
    .string()
    .optional()
    .transform((val) => (val || '').trim().toLowerCase() === 'true'),
  CORS_ORIGIN: z.string().default('http://localhost:5173'),
  TRUST_PROXY: z
    .string()
    .optional()
    .transform((val) => {
      if (val !== undefined && val !== '') {
        const num = Number(val);
        return Number.isNaN(num) ? val === 'true' : num;
      }
      return process.env.NODE_ENV === 'production' ? 1 : 0;
    }),
  JWT_SECRET: z.string().default('default-insecure-dev-jwt-secret'),
  JWT_REFRESH_SECRET: z.string().default('default-insecure-dev-refresh-secret'),
  LOG_LEVEL: z.string().default('info'),
  DO_SPACES_ENDPOINT: z.string().default('https://nyc3.digitaloceanspaces.com'),
  DO_SPACES_REGION: z.string().default('nyc3'),
  DO_SPACES_BUCKET: z.string().default('workforceiq-screenshots-demo'),
  AWS_ACCESSKEYID: z.string().default(''),
  AWS_SECRETACCESSKEY: z.string().default(''),
  ALLOW_PUBLIC_REGISTRATION: z
    .string()
    .optional()
    .transform((val) => (val || '').trim().toLowerCase() === 'true'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('Invalid environment variables:', parsed.error.format());
  process.exit(1);
}

export const env = parsed.data;
