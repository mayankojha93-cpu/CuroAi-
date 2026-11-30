import crypto from 'crypto';
import { query } from '../db/index.js';
import { logger } from '../config/logger.js';

export const ALLOWED_TTS_PROVIDERS = ['sarvam', 'indic_tiny', 'elevenlabs', 'smallest', 'soniox'] as const;
export type TtsProvider = (typeof ALLOWED_TTS_PROVIDERS)[number];

const DEFAULT_TTS_PROVIDER: TtsProvider = 'sarvam';

let tableEnsured = false;

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPasswordHash(password: string, stored: string): boolean {
  const parts = stored.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derivedBuf = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHex, 'hex');
  if (derivedBuf.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derivedBuf, expectedBuf);
}

async function ensureTable(): Promise<void> {
  if (tableEnsured) return;
  await query(`
    CREATE TABLE IF NOT EXISTS app_settings (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `);
  tableEnsured = true;
}

export function normalizeTtsProvider(raw?: string | null): TtsProvider {
  const val = (raw || '').trim().toLowerCase();
  if ((ALLOWED_TTS_PROVIDERS as readonly string[]).includes(val)) {
    return val as TtsProvider;
  }
  return DEFAULT_TTS_PROVIDER;
}

export const settingsService = {
  async getTtsProvider(): Promise<TtsProvider> {
    try {
      await ensureTable();
      const res = await query(`SELECT value FROM app_settings WHERE key = 'tts_provider' LIMIT 1`);
      if (res.rows[0]?.value) {
        return normalizeTtsProvider(res.rows[0].value);
      }
    } catch (err) {
      logger.warn({ err }, 'Failed to read tts_provider from app_settings, falling back to sarvam');
    }
    return DEFAULT_TTS_PROVIDER;
  },

  async setTtsProvider(raw: string): Promise<TtsProvider> {
    const provider = normalizeTtsProvider(raw);
    await ensureTable();
    await query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('tts_provider', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [provider]
    );
    return provider;
  },

  async getSettings(): Promise<{ tts_provider: TtsProvider }> {
    const tts_provider = await this.getTtsProvider();
    return { tts_provider };
  },

  async verifySettingsPassword(password: string): Promise<boolean> {
    await ensureTable();
    const res = await query(`SELECT value FROM app_settings WHERE key = 'settings_password_hash' LIMIT 1`);
    const storedHash = res.rows[0]?.value;
    if (!storedHash) return false;
    return verifyPasswordHash(password, storedHash);
  },

  async changeSettingsPassword(currentPassword: string, newPassword: string): Promise<boolean> {
    const valid = await this.verifySettingsPassword(currentPassword);
    if (!valid) return false;
    const newHash = hashPassword(newPassword);
    await query(
      `INSERT INTO app_settings (key, value, updated_at)
       VALUES ('settings_password_hash', $1, NOW())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
      [newHash]
    );
    return true;
  },
};
