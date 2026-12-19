import path from 'path';
import dotenv from 'dotenv';
import { z } from 'zod';

// Load from local backend/.env and search all candidate parent locations for root .env
dotenv.config();
for (const p of [
  path.resolve(process.cwd(), '.env'),
  path.resolve(process.cwd(), '../.env'),
  path.resolve(__dirname, '../../../.env'),
  path.resolve(__dirname, '../../../../.env')
]) {
  dotenv.config({ path: p });
}

const envSchema = z.object({
  PORT: z.coerce.number().default(3000),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  DATABASE_URL: z.string().default('postgresql://localhost:5432/ai_calling'),
  BACKEND_URL: z.string().default('http://localhost:3000'),
  INTERNAL_SECRET: z.string().default('dev-secret-key-12345'),
  CALL_MAX_DURATION_SECONDS: z.coerce.number().default(200),

  // Auth / JWT
  JWT_SECRET: z.string().default('curo-ai-super-secret-jwt-key-2026-auth'),
  JWT_EXPIRES_IN: z.string().default('24h'),
  DEFAULT_ADMIN_EMAIL: z.string().default('admin@curoai.in'),
  DEFAULT_ADMIN_PASSWORD: z.string().default('admin12345'),
  LOGISTICS_ADMIN_EMAIL: z.string().default('logistics.admin@curoai.in'),
  LOGISTICS_ADMIN_PASSWORD: z.string().default('MittalLogistics@2026'),
  OPENROUTER_API_KEY: z.string().optional().default(''),

  // Agent Personas
  AGENT_NAME: z.string().default('telecom-router-pickup-agent'),
  REAL_ESTATE_AGENT_NAME: z.string().default('my-estate-finder-agent'),

  // Exotel SIP Outbound & Inbound Trunk credentials
  SIP_PROVIDER: z.string().default('exotel'),
  SIP_OUTBOUND_TRUNK_ID: z.string().optional().default(''),
  SIP_INBOUND_TRUNK_ID: z.string().optional().default(''),
  SIP_DISPATCH_RULE_ID: z.string().optional().default(''),
  SIP_DOMAIN: z.string().optional().default(''),
  SIP_CALLER_ID: z.string().optional().default(''),
  SIP_USERNAME: z.string().optional().default(''),
  SIP_PASSWORD: z.string().optional().default(''),

  // Exotel specific credentials & aliases
  EXOTEL_ACCOUNT_SID: z.string().optional().default(''),
  EXOTEL_API_KEY: z.string().optional().default(''),
  EXOTEL_API_TOKEN: z.string().optional().default(''),
  EXOTEL_SUBDOMAIN: z.string().optional().default(''),
  EXOTEL_CALLER_ID: z.string().optional().default(''),
  EXOTEL_CALLER_IDS: z.string().optional().default(''),
  EXOTEL_SIP_DOMAIN: z.string().optional().default(''),
  EXOTEL_SIP_USERNAME: z.string().optional().default(''),
  EXOTEL_SIP_PASSWORD: z.string().optional().default(''),
  EXOTEL_OUTBOUND_TRUNK_ID: z.string().optional().default(''),
  EXOTEL_INBOUND_TRUNK_ID: z.string().optional().default(''),
  // Exotel v1 REST API credentials for recording download (call-details API)
  EXOTEL_SID: z.string().optional().default(''),    // Same as EXOTEL_ACCOUNT_SID or separate API SID
  EXOTEL_TOKEN: z.string().optional().default(''),  // API token for Basic Auth on call-details API
  EXOTEL_USE_WSS: z.string().optional().default('true'),
  EXOTEL_STREAM_URL: z.string().optional().default(''),
  EXOTEL_RING_TIMEOUT_SECONDS: z.string().optional().default('30'),
  PUBLIC_WEBHOOK_URL: z.string().optional().default(''),
  EXOTEL_BRIDGE_HOST: z.string().optional().default('127.0.0.1'),
  EXOTEL_BRIDGE_PORT: z.string().optional().default('8088'),

  // Recording storage: local path for downloaded audio files (swap for S3/GCS bucket URL in prod)
  RECORDING_STORAGE_DIR: z.string().optional().default(''),

  // S3 / Object Storage for Audio Recording Archive
  S3_BUCKET: z.string().optional().default(''),
  S3_REGION: z.string().optional().default(''),
  S3_ENDPOINT: z.string().optional().default(''),
  AWS_ACCESS_KEY_ID: z.string().optional().default(''),
  AWS_SECRET_ACCESS_KEY: z.string().optional().default(''),

  // AI Providers
  SARVAM_API_KEY: z.string().optional().default(''),
  INDIC_TINY_TTS_URL: z.string().optional().default('http://127.0.0.1:8010'),
  INDIC_TINY_TTS_API_KEY: z.string().optional().default(''),
  GROQ_API_KEY: z.string().optional().default(''),
  LLM_MODEL: z.string().default('meta-llama/llama-3.3-70b-instruct'),

  // Resend / Landing Page Contact Email
  RESEND_API_KEY: z.string().optional().default(''),
  CONTACT_TO_EMAIL: z.string().default('hello@curoai.in'),
  CONTACT_FROM_EMAIL: z.string().default('Curo AI <onboarding@resend.dev>'),

  // Seed / Test customer
  TEST_PHONE: z.string().default('+919999999999'),
  TEST_CUSTOMER_NAME: z.string().default('Raja Nayak'),
  TEST_CUSTOMER_ADDRESS: z
    .string()
    .default('Flat 402, Sunshine Heights, Koramangala 4th Block, Bengaluru, Karnataka 560034'),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  console.error('❌ Environment validation failed:', parsed.error.format());
  process.exit(1);
}

const rawEnv = parsed.data;
const defaultCallerId = rawEnv.SIP_CALLER_ID || rawEnv.EXOTEL_CALLER_ID || '';
const parsedCallerIds = Array.from(
  new Set(
    [
      defaultCallerId,
      ...rawEnv.EXOTEL_CALLER_IDS.split(/[\s,;]+/),
    ]
      .map((s) => s.trim())
      .filter(Boolean)
  )
);

export const env = {
  ...rawEnv,
  SIP_PROVIDER: rawEnv.SIP_PROVIDER || 'exotel',
  SIP_OUTBOUND_TRUNK_ID: rawEnv.SIP_OUTBOUND_TRUNK_ID || rawEnv.EXOTEL_OUTBOUND_TRUNK_ID || '',
  SIP_INBOUND_TRUNK_ID: rawEnv.SIP_INBOUND_TRUNK_ID || rawEnv.EXOTEL_INBOUND_TRUNK_ID || '',
  SIP_DISPATCH_RULE_ID: rawEnv.SIP_DISPATCH_RULE_ID || '',
  SIP_DOMAIN: rawEnv.SIP_DOMAIN || rawEnv.EXOTEL_SIP_DOMAIN || '',
  SIP_CALLER_ID: defaultCallerId,
  EXOTEL_CALLER_IDS_LIST: parsedCallerIds,
  SIP_USERNAME: rawEnv.SIP_USERNAME || rawEnv.EXOTEL_SIP_USERNAME || '',
  SIP_PASSWORD: rawEnv.SIP_PASSWORD || rawEnv.EXOTEL_SIP_PASSWORD || '',
};
