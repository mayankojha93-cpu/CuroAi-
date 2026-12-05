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

  async getRealEstateUsageStats(
    granularity: 'day' | 'month' | 'campaign' = 'month',
    month?: string,
    campaignId?: string
  ): Promise<{
    granularity: 'day' | 'month' | 'campaign';
    month: string | null;
    campaign_id: string | null;
    available_months: string[];
    available_campaigns: Array<{ id: string; name: string }>;
    summary: {
      total_connected_calls: number;
      total_attempts: number;
      total_seconds_spoken: number;
      total_minutes_spoken: number;
    };
    breakdown: Array<{
      period: string;
      connected_calls: number;
      total_attempts: number;
      seconds_spoken: number;
      minutes_spoken: number;
    }>;
  }> {
    const campaignsRes = await query(
      `SELECT id, name
       FROM campaigns
       WHERE pipeline = 'real_estate'
       ORDER BY created_at DESC`
    );
    const available_campaigns = campaignsRes.rows.map((r: any) => ({
      id: String(r.id),
      name: String(r.name),
    }));

    const baseParams: any[] = [];
    let campaignFilterSql = '';
    if (campaignId) {
      baseParams.push(campaignId);
      campaignFilterSql = `AND c.campaign_id = $${baseParams.length}`;
    }

    const summaryRes = await query(
      `SELECT
         COUNT(*) FILTER (
           WHERE GREATEST(COALESCE(ro.duration_seconds, 0), COALESCE(c.duration_seconds, 0)) > 0
              OR c.answered_at IS NOT NULL
         )::int AS total_connected_calls,
         COUNT(*)::int AS total_attempts,
         COALESCE(SUM(GREATEST(COALESCE(ro.duration_seconds, 0), COALESCE(c.duration_seconds, 0))), 0)::bigint AS total_seconds_spoken
       FROM calls c
       LEFT JOIN campaigns cam ON cam.id = c.campaign_id
       LEFT JOIN real_estate_outcomes ro ON ro.call_id = c.id
       WHERE (c.re_lead_id IS NOT NULL OR cam.pipeline = 'real_estate')
         ${campaignFilterSql}`,
      baseParams
    );

    const monthsRes = await query(
      `SELECT DISTINCT TO_CHAR(c.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') AS ym
       FROM calls c
       LEFT JOIN campaigns cam ON cam.id = c.campaign_id
       WHERE (c.re_lead_id IS NOT NULL OR cam.pipeline = 'real_estate')
         ${campaignFilterSql}
       ORDER BY ym DESC`,
      baseParams
    );
    const available_months = monthsRes.rows.map((r: any) => String(r.ym)).filter(Boolean);

    let breakdownRes;
    if (granularity === 'campaign') {
      breakdownRes = await query(
        `SELECT
           COALESCE(cam.name, 'Manual / Single Calls') AS period,
           COUNT(*) FILTER (
             WHERE GREATEST(COALESCE(ro.duration_seconds, 0), COALESCE(c.duration_seconds, 0)) > 0
                OR c.answered_at IS NOT NULL
           )::int AS connected_calls,
           COUNT(*)::int AS total_attempts,
           COALESCE(SUM(GREATEST(COALESCE(ro.duration_seconds, 0), COALESCE(c.duration_seconds, 0))), 0)::bigint AS seconds_spoken
         FROM calls c
         LEFT JOIN campaigns cam ON cam.id = c.campaign_id
         LEFT JOIN real_estate_outcomes ro ON ro.call_id = c.id
         WHERE (c.re_lead_id IS NOT NULL OR cam.pipeline = 'real_estate')
           ${campaignFilterSql}
         GROUP BY COALESCE(cam.name, 'Manual / Single Calls')
         ORDER BY connected_calls DESC, total_attempts DESC`,
        baseParams
      );
    } else {
      const periodExpr =
        granularity === 'day'
          ? `TO_CHAR(c.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM-DD')`
          : `TO_CHAR(c.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM')`;

      const params = [...baseParams];
      let monthFilterSql = '';
      if (granularity === 'day' && month) {
        params.push(month);
        monthFilterSql = `AND TO_CHAR(c.created_at AT TIME ZONE 'Asia/Kolkata', 'YYYY-MM') = $${params.length}`;
      }

      breakdownRes = await query(
        `SELECT
           ${periodExpr} AS period,
           COUNT(*) FILTER (
             WHERE GREATEST(COALESCE(ro.duration_seconds, 0), COALESCE(c.duration_seconds, 0)) > 0
                OR c.answered_at IS NOT NULL
           )::int AS connected_calls,
           COUNT(*)::int AS total_attempts,
           COALESCE(SUM(GREATEST(COALESCE(ro.duration_seconds, 0), COALESCE(c.duration_seconds, 0))), 0)::bigint AS seconds_spoken
         FROM calls c
         LEFT JOIN campaigns cam ON cam.id = c.campaign_id
         LEFT JOIN real_estate_outcomes ro ON ro.call_id = c.id
         WHERE (c.re_lead_id IS NOT NULL OR cam.pipeline = 'real_estate')
           ${campaignFilterSql}
           ${monthFilterSql}
         GROUP BY period
         ORDER BY period DESC
         LIMIT ${granularity === 'day' ? 62 : 24}`,
        params
      );
    }

    const row = summaryRes.rows[0] || {};
    const totalSeconds = Number(row.total_seconds_spoken || 0);

    return {
      granularity,
      month: granularity === 'day' ? (month || null) : null,
      campaign_id: campaignId || null,
      available_months,
      available_campaigns,
      summary: {
        total_connected_calls: Number(row.total_connected_calls || 0),
        total_attempts: Number(row.total_attempts || 0),
        total_seconds_spoken: totalSeconds,
        total_minutes_spoken: Math.round((totalSeconds / 60) * 10) / 10,
      },
      breakdown: breakdownRes.rows.map((r: any) => {
        const secs = Number(r.seconds_spoken || 0);
        return {
          period: String(r.period),
          connected_calls: Number(r.connected_calls || 0),
          total_attempts: Number(r.total_attempts || 0),
          seconds_spoken: secs,
          minutes_spoken: Math.round((secs / 60) * 10) / 10,
        };
      }),
    };
  },
};
