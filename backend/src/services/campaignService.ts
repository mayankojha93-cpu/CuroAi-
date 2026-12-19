import { pool } from '../db/index.js';
import { logger } from '../config/logger.js';
import { env } from '../config/env.js';
import { callService } from './callService.js';
import { realEstateCallService } from './realEstateCallService.js';
import { complianceService } from './complianceService.js';
import { settingsService } from './settingsService.js';
import {
  CANONICAL_DISPOSITIONS,
  TERMINAL_DISPOSITIONS,
  matchCanonicalDisposition,
} from '../utils/dispositions.js';
import {
  REAL_ESTATE_CANONICAL_DISPOSITIONS,
  TERMINAL_RE_DISPOSITIONS,
  RETRIABLE_RE_DISPOSITIONS,
  matchRealEstateDisposition,
  isTerminalRealEstateDisposition,
} from '../utils/realEstateDispositions.js';
import { normalizeDate, extractPincode } from '../utils/csvParser.js';

function formatDateTime(val: any): string {
  if (!val) return '';
  const d = new Date(val);
  if (isNaN(d.getTime())) {
    const s = String(val).replace('T', ' ');
    const m = s.match(/^\d{4}-\d{2}-\d{2}\s\d{2}:\d{2}/);
    return m ? m[0] : s;
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const hr = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day} ${hr}:${min}`;
}

function formatDateOnly(val: any): string {
  if (!val) return '';
  const s = String(val).trim();
  const m = s.match(/^\d{4}-\d{2}-\d{2}/);
  if (m) return m[0];
  const d = new Date(val);
  if (isNaN(d.getTime())) return s;
  const y = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${month}-${day}`;
}

function formatMobileNumber(phone?: string | null): string {
  if (!phone) return '';
  const digits = phone.replace(/\D/g, '');
  if (digits.length === 12 && digits.startsWith('91')) {
    return digits.slice(2);
  }
  if (digits.length === 11 && digits.startsWith('0')) {
    return digits.slice(1);
  }
  if (digits.length === 10) {
    return digits;
  }
  return phone.replace(/^\+91/, '').replace(/^\+/, '');
}

export type CampaignStatus = 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'STOPPED' | 'Running' | 'Paused' | 'Completed' | 'Stopped';

export interface CampaignDbRow {
  id: string;
  name: string;
  description: string;
  status: string;
  service: string;
  progress_percent: number;
  total_contacts: number;
  unique_called: number;
  successful_calls: number;
  failed_calls: number;
  remaining_calls: number;
  credits_used: number;
  total_credits: number;
  execution_date: string;
  pipeline?: string;
  script?: string;
  language?: string;
  voice_pipeline?: string;
  tts_provider?: string;
  schedule_start_time?: string;
  schedule_end_time?: string;
  operating_days?: string[];
  paused_by_schedule?: boolean;
  max_concurrent_calls?: number;
  calls_per_minute?: number;
  retry_attempts?: number;
  retry_delay_minutes?: number;
  max_call_duration_minutes?: number;
  expected_dispositions?: string[];
  total_talk_time_seconds?: number;
  avg_duration_seconds?: number;
  created_at: string;
  updated_at: string;
}

function normalizePhoneNumber(raw: string): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 10) {
    return null; // Flagged: less than 10 digits
  }
  let cleaned = trimmed.replace(/[^\d+]/g, '');
  if (!cleaned.startsWith('+') && digits.length === 10) {
    cleaned = '+91' + digits;
  } else if (!cleaned.startsWith('+')) {
    cleaned = '+' + digits;
  }
  return cleaned;
}

/**
 * Resolves the property location / address from an uploaded contact row.
 * CSV headers differ between uploads ("Location", "Property Location", "Address", ...), so accept any of them.
 */
function resolveContactAddress(item: any): string {
  if (!item || typeof item !== 'object') return '';
  const PLACEHOLDERS = new Set([
    'location not specified', 'address on record', 'not specified', 'location on record',
    'n/a', 'na', 'none', 'null', 'undefined', '-', 'unknown',
  ]);
  const usable = (v: unknown): v is string =>
    typeof v === 'string' && v.trim() !== '' && !PLACEHOLDERS.has(v.trim().toLowerCase());

  // Known keys first (a placeholder in one key must not hide a real value in another)
  const direct = [item.location, item.property_location, item.propertyLocation, item.Location, item.address, item.Address];
  for (const v of direct) {
    if (usable(v)) return v.trim();
  }
  // Any other key that looks like a location / address column
  for (const [k, v] of Object.entries(item)) {
    const key = k.toLowerCase().replace(/[^a-z]/g, '');
    if ((key.includes('location') || key.includes('address')) && usable(v)) {
      return v.trim();
    }
  }
  return '';
}

function parseTimeToMinutes(hhmm?: string | null, fallbackMinutes: number = 9 * 60): number {
  const m = String(hhmm || '').trim().match(/^(\d{1,2}):(\d{2})$/);
  if (!m) return fallbackMinutes;
  const h = Number(m[1]);
  const min = Number(m[2]);
  if (h < 0 || h > 23 || min < 0 || min > 59) return fallbackMinutes;
  return h * 60 + min;
}

export function isWithinOperatingSchedule(
  scheduleStart?: string | null,
  scheduleEnd?: string | null,
  operatingDays?: unknown,
  now: Date = new Date()
): boolean {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Kolkata',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(now);

  const weekday = parts.find((p) => p.type === 'weekday')?.value || '';
  const hour = Number(parts.find((p) => p.type === 'hour')?.value || '0') % 24;
  const minute = Number(parts.find((p) => p.type === 'minute')?.value || '0');
  const curMins = hour * 60 + minute;

  let days: string[] = [];
  if (Array.isArray(operatingDays)) {
    days = operatingDays.map((d) => String(d).trim().slice(0, 3).toLowerCase()).filter(Boolean);
  } else if (typeof operatingDays === 'string' && operatingDays.trim()) {
    try {
      const parsed = JSON.parse(operatingDays);
      if (Array.isArray(parsed)) {
        days = parsed.map((d) => String(d).trim().slice(0, 3).toLowerCase()).filter(Boolean);
      }
    } catch {
      days = [];
    }
  }
  if (days.length > 0 && weekday && !days.includes(weekday.slice(0, 3).toLowerCase())) {
    return false;
  }

  const startMins = parseTimeToMinutes(scheduleStart, 9 * 60);
  const endMins = parseTimeToMinutes(scheduleEnd, 20 * 60);
  if (startMins === endMins) return true;
  if (startMins < endMins) {
    return curMins >= startMins && curMins < endMins;
  }
  // Overnight window (e.g. 22:00 to 06:00)
  return curMins >= startMins || curMins < endMins;
}

let scheduleColEnsured = false;
async function ensureScheduleColumn(): Promise<void> {
  if (scheduleColEnsured) return;
  await pool.query(
    `ALTER TABLE campaigns ADD COLUMN IF NOT EXISTS paused_by_schedule BOOLEAN NOT NULL DEFAULT FALSE`
  );
  scheduleColEnsured = true;
}

export class CampaignService {
  private static activeCampaignDispatches = new Set<string>();
  /**
   * List all campaigns with optional status filter, search query, and pipeline isolation
   */
  async listCampaigns(status?: string, search?: string, pipeline?: string): Promise<CampaignDbRow[]> {
    let query = `
      SELECT 
        c.*,
        COALESCE(cs.total_talk_time_seconds, 0)::INT as total_talk_time_seconds,
        COALESCE(cs.avg_duration_seconds, 0)::INT as avg_duration_seconds
      FROM campaigns c
      LEFT JOIN (
        SELECT 
          campaign_id,
          SUM(COALESCE(duration_seconds, 0))::INT as total_talk_time_seconds,
          CASE 
            WHEN COUNT(CASE WHEN duration_seconds > 0 THEN 1 END) > 0 
            THEN ROUND(SUM(COALESCE(duration_seconds, 0))::DECIMAL / COUNT(CASE WHEN duration_seconds > 0 THEN 1 END))::INT
            ELSE 0 
          END as avg_duration_seconds
        FROM calls
        GROUP BY campaign_id
      ) cs ON c.id = cs.campaign_id
      WHERE 1=1
    `;
    const params: any[] = [];

    if (pipeline && pipeline !== 'all') {
      params.push(pipeline);
      query += ` AND c.pipeline = $${params.length}`;
    }

    if (status && status !== 'ALL') {
      params.push(status.toUpperCase());
      query += ` AND UPPER(c.status) = $${params.length}`;
    }

    if (search && search.trim()) {
      params.push(`%${search.trim().toLowerCase()}%`);
      query += ` AND (LOWER(c.name) LIKE $${params.length} OR LOWER(c.description) LIKE $${params.length})`;
    }

    query += ` ORDER BY c.created_at DESC`;

    const res = await pool.query(query, params);
    return res.rows;
  }

  /**
   * Get single campaign by ID with optional pipeline isolation
   */
  async getCampaign(id: string, pipeline?: string): Promise<CampaignDbRow | null> {
    const isUuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id);
    if (!isUuid) return null;

    let query = `
      SELECT 
        c.*,
        COALESCE(cs.total_talk_time_seconds, 0)::INT as total_talk_time_seconds,
        COALESCE(cs.avg_duration_seconds, 0)::INT as avg_duration_seconds
      FROM campaigns c
      LEFT JOIN (
        SELECT 
          campaign_id,
          SUM(COALESCE(duration_seconds, 0))::INT as total_talk_time_seconds,
          CASE 
            WHEN COUNT(CASE WHEN duration_seconds > 0 THEN 1 END) > 0 
            THEN ROUND(SUM(COALESCE(duration_seconds, 0))::DECIMAL / COUNT(CASE WHEN duration_seconds > 0 THEN 1 END))::INT
            ELSE 0 
          END as avg_duration_seconds
        FROM calls
        GROUP BY campaign_id
      ) cs ON c.id = cs.campaign_id
      WHERE c.id = $1
    `;
    const params: any[] = [id];
    if (pipeline && pipeline !== 'all') {
      params.push(pipeline);
      query += ` AND c.pipeline = $2`;
    }
    const res = await pool.query(query, params);
    return res.rows[0] || null;
  }

  /**
   * Batch-upsert campaign contacts into customers, real_estate_leads (if applicable), and clear non-DNC suppressions.
   * Uses 500-row chunks via jsonb_to_recordset so 16,000+ contact uploads finish in ~1-2s instead of 48,000 round-trips.
   */
  private async upsertCampaignContactsBatch(params: {
    campaignId: string;
    campaignName?: string | null;
    pipeline: string;
    retryAttempts: number;
    custLang: string;
    contacts: Array<Record<string, any>>;
    preserveSameCampaignAttempts: boolean;
  }): Promise<number> {
    const { campaignId, campaignName, pipeline, retryAttempts, custLang, contacts, preserveSameCampaignAttempts } = params;
    const dedupMap = new Map<string, Record<string, any>>();
    for (const item of contacts) {
      if (item?.phone && !dedupMap.has(item.phone)) {
        dedupMap.set(item.phone, item);
      }
    }
    const deduped = Array.from(dedupMap.values());
    if (deduped.length === 0) return 0;

    const productName = pipeline === 'real_estate' ? 'My Estate Finder' : 'Airtel IP TV';
    const notesText = `Imported into Real Estate Campaign: ${campaignName || 'Property Intake'}`;
    const CHUNK_SIZE = 500;
    let processedCount = 0;

    for (let i = 0; i < deduped.length; i += CHUNK_SIZE) {
      const chunk = deduped.slice(i, i + CHUNK_SIZE);
      const rowsPayload = chunk.map((item) => {
        const email = item.cust_email || item.email || null;
        const altPhones = Array.isArray(item.alternate_phones) && item.alternate_phones.length > 0
          ? item.alternate_phones
          : (item.alternate_phone ? [item.alternate_phone] : null);
        const primaryAlt = item.alternate_phone || (altPhones && altPhones[0]) || null;
        const name = item.name && String(item.name).trim() ? String(item.name).trim() : `Contact ${item.phone.slice(-4)}`;
        const address = resolveContactAddress(item) || 'Address On Record';
        const custId = item.customer_identifier || null;
        const rawCategory = (item.category || '').trim();
        let category: string | null = null;
        if (rawCategory) {
          const low = rawCategory.toLowerCase();
          category = low.includes('comm') ? 'commercial' : (low.includes('res') ? 'residential' : rawCategory.slice(0, 32));
        }

        return {
          name,
          phone: item.phone,
          address,
          re_location: address === 'Address On Record' ? null : address,
          language: custLang,
          max_attempts: retryAttempts,
          campaign_id: campaignId,
          subs_del_no: item.subs_del_no || null,
          cust_email: email,
          customer_identifier: custId,
          service_end_date: normalizeDate(item.service_end_date) || null,
          r_date: normalizeDate(item.r_date) || null,
          alternate_phones: altPhones,
          alternate_phone: primaryAlt,
          account_no: item.account_no || custId || null,
          pincode: item.pincode || extractPincode(address) || null,
          zone: item.zone || null,
          town_flag: item.town_flag || null,
          service_city: item.service_city || null,
          disconnection_reason: item.disconnection_reason || null,
          circle_new: item.circle_new || null,
          circle_new20: item.circle_new20 || null,
          allocated_to: item.allocated_to || null,
          check_status: item.check_status || item.check || null,
          product_name: productName,
          category,
          notes: notesText,
        };
      });

      const payloadJson = JSON.stringify(rowsPayload);
      const custRes = await pool.query(
        `INSERT INTO customers (
           name, phone, address, language, total_attempts, max_attempts, next_attempt_time, campaign_id,
           subs_del_no, cust_email, customer_identifier, service_end_date, r_date, alternate_phones, alternate_phone,
           account_no, pincode, zone, town_flag, service_city, disconnection_reason, circle_new, circle_new20, allocated_to, check_status, product_name, category
         )
         SELECT
           x.name, x.phone, x.address, x.language, 0, x.max_attempts, NOW(), x.campaign_id::uuid,
           x.subs_del_no, x.cust_email, x.customer_identifier,
           NULLIF(x.service_end_date, '')::date, NULLIF(x.r_date, '')::date,
           CASE WHEN x.alternate_phones IS NOT NULL THEN ARRAY(SELECT jsonb_array_elements_text(x.alternate_phones)) ELSE NULL END,
           x.alternate_phone, x.account_no, x.pincode, x.zone, x.town_flag, x.service_city,
           x.disconnection_reason, x.circle_new, x.circle_new20, x.allocated_to, x.check_status, x.product_name, x.category
         FROM jsonb_to_recordset($1::jsonb) AS x(
           name text, phone text, address text, language text, max_attempts int, campaign_id text,
           subs_del_no text, cust_email text, customer_identifier text, service_end_date text, r_date text,
           alternate_phones jsonb, alternate_phone text, account_no text, pincode text, zone text,
           town_flag text, service_city text, disconnection_reason text, circle_new text, circle_new20 text,
           allocated_to text, check_status text, product_name text, category text
         )
         ON CONFLICT (phone)
         DO UPDATE SET
           campaign_id = EXCLUDED.campaign_id,
           max_attempts = EXCLUDED.max_attempts,
           total_attempts = ${preserveSameCampaignAttempts ? 'CASE WHEN customers.campaign_id = EXCLUDED.campaign_id THEN customers.total_attempts ELSE 0 END' : '0'},
           is_closed = ${preserveSameCampaignAttempts ? 'CASE WHEN customers.campaign_id = EXCLUDED.campaign_id THEN customers.is_closed ELSE FALSE END' : 'FALSE'},
           current_disposition = ${preserveSameCampaignAttempts ? "CASE WHEN customers.campaign_id = EXCLUDED.campaign_id THEN customers.current_disposition ELSE 'Pending Outreach' END" : "'Pending Outreach'"},
           next_attempt_time = ${preserveSameCampaignAttempts ? 'CASE WHEN customers.campaign_id = EXCLUDED.campaign_id THEN customers.next_attempt_time ELSE NOW() END' : 'NOW()'},
           name = CASE WHEN EXCLUDED.name != 'Airtel Subscriber' AND EXCLUDED.name NOT LIKE 'Contact %' THEN EXCLUDED.name ELSE customers.name END,
           address = CASE WHEN EXCLUDED.address != 'Address On Record' AND EXCLUDED.address != 'Location Not Specified' THEN EXCLUDED.address ELSE customers.address END,
           category = COALESCE(EXCLUDED.category, customers.category),
           subs_del_no = COALESCE(EXCLUDED.subs_del_no, customers.subs_del_no),
           cust_email = COALESCE(EXCLUDED.cust_email, customers.cust_email),
           customer_identifier = COALESCE(EXCLUDED.customer_identifier, customers.customer_identifier),
           service_end_date = COALESCE(EXCLUDED.service_end_date, customers.service_end_date),
           r_date = COALESCE(EXCLUDED.r_date, customers.r_date),
           alternate_phones = COALESCE(EXCLUDED.alternate_phones, customers.alternate_phones),
           alternate_phone = COALESCE(EXCLUDED.alternate_phone, customers.alternate_phone),
           account_no = COALESCE(EXCLUDED.account_no, customers.account_no),
           pincode = COALESCE(EXCLUDED.pincode, customers.pincode),
           zone = COALESCE(EXCLUDED.zone, customers.zone),
           town_flag = COALESCE(EXCLUDED.town_flag, customers.town_flag),
           service_city = COALESCE(EXCLUDED.service_city, customers.service_city),
           disconnection_reason = COALESCE(EXCLUDED.disconnection_reason, customers.disconnection_reason),
           circle_new = COALESCE(EXCLUDED.circle_new, customers.circle_new),
           circle_new20 = COALESCE(EXCLUDED.circle_new20, customers.circle_new20),
           allocated_to = COALESCE(EXCLUDED.allocated_to, customers.allocated_to),
           check_status = COALESCE(EXCLUDED.check_status, customers.check_status),
           product_name = COALESCE(EXCLUDED.product_name, customers.product_name)`,
        [payloadJson]
      );
      processedCount += custRes.rowCount || chunk.length;

      if (pipeline === 'real_estate') {
        await pool.query(
          `INSERT INTO real_estate_leads (
             id, campaign_id, owner_name, phone, alternate_phone, email, preferred_language,
             lead_status, current_disposition, total_attempts, max_attempts, next_attempt_time,
             property_location, category, notes
           )
           SELECT
             gen_random_uuid(), x.campaign_id::uuid, x.name, x.phone, x.alternate_phone, x.cust_email, x.language,
             'NEW', 'Pending Outreach', 0, x.max_attempts, NOW(),
             x.re_location, x.category, x.notes
           FROM jsonb_to_recordset($1::jsonb) AS x(
             campaign_id text, name text, phone text, alternate_phone text, cust_email text,
             language text, max_attempts int, re_location text, category text, notes text
           )
           ON CONFLICT (phone)
           DO UPDATE SET
             campaign_id = EXCLUDED.campaign_id,
             owner_name = CASE WHEN EXCLUDED.owner_name IS NOT NULL AND TRIM(EXCLUDED.owner_name) != '' AND EXCLUDED.owner_name != 'Airtel Subscriber' AND EXCLUDED.owner_name NOT LIKE 'Contact %' THEN EXCLUDED.owner_name ELSE real_estate_leads.owner_name END,
             property_location = CASE WHEN EXCLUDED.property_location IS NOT NULL AND TRIM(EXCLUDED.property_location) != '' AND EXCLUDED.property_location NOT IN ('Location Not Specified', 'Address On Record') THEN EXCLUDED.property_location ELSE real_estate_leads.property_location END,
             category = COALESCE(EXCLUDED.category, real_estate_leads.category),
             preferred_language = EXCLUDED.preferred_language,
             max_attempts = EXCLUDED.max_attempts,
             email = COALESCE(EXCLUDED.email, real_estate_leads.email),
             alternate_phone = COALESCE(EXCLUDED.alternate_phone, real_estate_leads.alternate_phone),
             total_attempts = ${preserveSameCampaignAttempts ? 'CASE WHEN real_estate_leads.campaign_id = EXCLUDED.campaign_id THEN real_estate_leads.total_attempts ELSE 0 END' : '0'},
             lead_status = ${preserveSameCampaignAttempts ? "CASE WHEN real_estate_leads.campaign_id = EXCLUDED.campaign_id THEN real_estate_leads.lead_status ELSE 'NEW' END" : "'NEW'"},
             current_disposition = ${preserveSameCampaignAttempts ? "CASE WHEN real_estate_leads.campaign_id = EXCLUDED.campaign_id THEN real_estate_leads.current_disposition ELSE 'Pending Outreach' END" : "'Pending Outreach'"},
             next_attempt_time = ${preserveSameCampaignAttempts ? 'CASE WHEN real_estate_leads.campaign_id = EXCLUDED.campaign_id THEN real_estate_leads.next_attempt_time ELSE NOW() END' : 'NOW()'},
             updated_at = NOW()`,
          [payloadJson]
        );
      }

      const phones = chunk.map((item) => item.phone);
      await pool.query(
        `DELETE FROM suppressed_contacts
         WHERE phone = ANY($1::text[])
           AND LOWER(COALESCE(reason, '')) NOT IN ('dnc', 'do not call', 'do_not_call')`,
        [phones]
      );
    }

    return processedCount;
  }

  /**
   * Create a new campaign with optional contacts deduplication and customer import
   */
  async createCampaign(data: {
    name: string;
    description?: string;
    status?: string;
    pipeline?: string;
    script?: string;
    language?: string;
    voice_pipeline?: string;
    tts_provider?: string;
    schedule_start_time?: string;
    schedule_end_time?: string;
    operating_days?: string[];
    max_concurrent_calls?: number;
    calls_per_minute?: number;
    retry_attempts?: number;
    retry_delay_minutes?: number;
    max_call_duration_minutes?: number;
    expected_dispositions?: string[];
    total_contacts?: number;
    total_credits?: number;
    contacts?: (string | {
      phone: string;
      name?: string;
      address?: string;
      cust_email?: string;
      email?: string;
      customer_identifier?: string;
      subs_del_no?: string;
      service_end_date?: string;
      r_date?: string;
      alternate_phones?: string[];
      alternate_phone?: string;
    })[];
  }): Promise<CampaignDbRow> {
    await ensureScheduleColumn();
    let status = (data.status || 'RUNNING').toUpperCase();
    const campaignPipeline = data.pipeline || 'airtel';
    const scheduleStart = data.schedule_start_time || '09:00';
    const scheduleEnd = data.schedule_end_time || '20:00';
    const opDays = data.operating_days || ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
    let pausedBySchedule = false;
    if (status === 'RUNNING' && !isWithinOperatingSchedule(scheduleStart, scheduleEnd, opDays)) {
      status = 'PAUSED';
      pausedBySchedule = true;
      logger.info({ name: data.name, scheduleStart, scheduleEnd, opDays }, 'Campaign created outside operating schedule -> starting PAUSED until schedule opens');
    }
    
    // Deduplicate phone numbers and discard any < 10 digits
    const rawList = Array.isArray(data.contacts) ? data.contacts : [];
    const uniqueContacts: any[] = [];
    const seen = new Set<string>();

    for (const item of rawList) {
      const rawPhone = typeof item === 'string' ? item : item?.phone;
      const norm = normalizePhoneNumber(rawPhone);
      if (norm && !seen.has(norm)) {
        seen.add(norm);
        uniqueContacts.push(typeof item === 'string' ? { phone: norm } : { ...item, phone: norm });
      }
    }

    const totalContacts = uniqueContacts.length > 0 ? uniqueContacts.length : (data.total_contacts || 0);
    const totalCredits = data.total_credits !== undefined && data.total_credits !== null ? Number(data.total_credits) : totalContacts;
    const retryAttempts = data.retry_attempts !== undefined && data.retry_attempts !== null ? Number(data.retry_attempts) : 3;
    const retryDelayMinutes = data.retry_delay_minutes !== undefined && data.retry_delay_minutes !== null ? Number(data.retry_delay_minutes) : 180;
    const maxConcurrent = data.max_concurrent_calls !== undefined && data.max_concurrent_calls !== null ? Number(data.max_concurrent_calls) : 5;
    const callsPerMin = data.calls_per_minute !== undefined && data.calls_per_minute !== null ? Number(data.calls_per_minute) : 30;
    const maxDuration = data.max_call_duration_minutes !== undefined && data.max_call_duration_minutes !== null ? Number(data.max_call_duration_minutes) : 5;

    const query = `
      INSERT INTO campaigns (
        name, description, status, total_contacts, total_credits, remaining_calls,
        script, language, voice_pipeline, tts_provider, schedule_start_time, schedule_end_time,
        operating_days, paused_by_schedule, max_concurrent_calls, calls_per_minute, retry_attempts,
        retry_delay_minutes, max_call_duration_minutes, expected_dispositions, pipeline
      )
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21)
      RETURNING *
    `;
    const res = await pool.query(query, [
      data.name.trim(),
      data.description?.trim() || null,
      status,
      totalContacts,
      totalCredits,
      totalContacts, // initial remaining_calls
      data.script || (campaignPipeline === 'real_estate' ? 'My Estate Finder — Property Intake (Priya)' : 'Airtel Delhi Wi-Fi (Routine Pickup)'),
      data.language || (campaignPipeline === 'real_estate' ? 'en-IN' : 'hi-IN'),
      data.voice_pipeline || (campaignPipeline === 'real_estate' ? 'Sarvam AI (Priya - hi/en)' : 'Sarvam AI (Priya - hi-IN)'),
      (data.tts_provider || (await settingsService.getTtsProvider())).toLowerCase(),
      scheduleStart,
      scheduleEnd,
      JSON.stringify(opDays),
      pausedBySchedule,
      maxConcurrent,
      callsPerMin,
      retryAttempts,
      retryDelayMinutes,
      maxDuration,
      JSON.stringify(data.expected_dispositions || (campaignPipeline === 'real_estate' ? REAL_ESTATE_CANONICAL_DISPOSITIONS : CANONICAL_DISPOSITIONS)),
      campaignPipeline,
    ]);
    const campaign = res.rows[0];

    // Insert deduplicated contacts linked to this campaign with full CSV metadata (batched in 500-row chunks)
    if (uniqueContacts.length > 0) {
      const custLang = data.language ? data.language.slice(0, 2).toLowerCase() : (campaignPipeline === 'real_estate' ? 'en' : 'hi');
      await this.upsertCampaignContactsBatch({
        campaignId: campaign.id,
        campaignName: campaign.name,
        pipeline: campaignPipeline,
        retryAttempts,
        custLang,
        contacts: uniqueContacts,
        preserveSameCampaignAttempts: false,
      });
    }

    logger.info({ campaignId: campaign.id, name: data.name, contactsCount: totalContacts }, 'Created new voice campaign');

    if (status === 'RUNNING' && totalContacts > 0) {
      this.startCampaign(campaign.id).catch((err) => {
        logger.error({ campaignId: campaign.id, err }, 'Failed to auto-dispatch campaign calls after creation');
      });
    }

    return campaign;
  }

  /**
   * Update campaign status between: RUNNING, PAUSED, COMPLETED, STOPPED
   */
  async updateCampaignStatus(id: string, status: string, pausedBySchedule: boolean = false): Promise<CampaignDbRow> {
    await ensureScheduleColumn();
    const normalized = status.toUpperCase();
    if (!['RUNNING', 'PAUSED', 'COMPLETED', 'STOPPED'].includes(normalized)) {
      throw new Error(`Invalid status: ${status}. Must be RUNNING, PAUSED, COMPLETED, or STOPPED.`);
    }

    const query = `
      UPDATE campaigns
      SET status = $1, paused_by_schedule = $2, updated_at = NOW()
      WHERE id = $3
      RETURNING *
    `;
    const res = await pool.query(query, [normalized, normalized === 'PAUSED' ? pausedBySchedule : false, id]);
    if (res.rows.length === 0) {
      throw new Error(`Campaign not found with ID: ${id}`);
    }
    logger.info({ campaignId: id, status: normalized, pausedBySchedule: normalized === 'PAUSED' ? pausedBySchedule : false }, 'Updated campaign status');
    return res.rows[0];
  }

  /**
   * Update campaign retry settings (attempts and delay) and sync customer contacts
   */
  async updateCampaignRetry(
    campaignId: string,
    retryAttempts: number,
    retryDelayMinutes?: number
  ): Promise<{ campaign: CampaignDbRow; eligibleForRetryCount: number }> {
    const campaign = await this.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign not found: ${campaignId}`);
    }

    const attempts = Math.max(1, Math.min(10, Math.floor(retryAttempts)));
    const delay = retryDelayMinutes && retryDelayMinutes > 0 ? Math.floor(retryDelayMinutes) : (campaign.retry_delay_minutes || 180);

    const updRes = await pool.query(
      `UPDATE campaigns
       SET retry_attempts = $1,
           retry_delay_minutes = $2,
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [attempts, delay, campaignId]
    );

    const isRealEstate = campaign.pipeline === 'real_estate';

    if (isRealEstate) {
      const retriableList = [...RETRIABLE_RE_DISPOSITIONS];

      const reopenRes = await pool.query(
        `UPDATE real_estate_leads
         SET max_attempts = $1,
             lead_status = CASE
               WHEN total_attempts = 0 THEN 'NEW'
               WHEN current_disposition = ANY($2::text[]) AND total_attempts < $1 THEN lead_status
               WHEN current_disposition = ANY($2::text[]) AND total_attempts >= $1 THEN 'FAILED'
               ELSE lead_status
             END,
             next_attempt_time = CASE
               WHEN total_attempts < $1 AND (total_attempts = 0 OR current_disposition = ANY($2::text[]))
               THEN NOW()
               ELSE NULL
             END
         WHERE campaign_id = $3
            OR id IN (SELECT re_lead_id FROM calls WHERE campaign_id = $3)
         RETURNING id, lead_status, current_disposition, total_attempts`,
        [attempts, retriableList, campaignId]
      );

      await pool.query(
        `UPDATE customers
         SET max_attempts = $1
         WHERE campaign_id = $2`,
        [attempts, campaignId]
      );

      const eligibleForRetryCount = reopenRes.rows.filter(
        (r) =>
          Number(r.total_attempts) < attempts &&
          (Number(r.total_attempts) === 0 || retriableList.includes(r.current_disposition))
      ).length;

      await pool.query(
        `UPDATE campaigns
         SET remaining_calls = (
           SELECT COUNT(*)::int
           FROM real_estate_leads
           WHERE (campaign_id = $1 OR id IN (SELECT re_lead_id FROM calls WHERE campaign_id = $1))
             AND (total_attempts = 0 OR current_disposition = ANY($3::text[]))
             AND lead_status NOT IN ('NOT_INTERESTED', 'DO_NOT_CALL', 'DNC', 'WRONG_NUMBER', 'QUALIFIED', 'CALLBACK', 'WHATSAPP_REQUESTED')
             AND total_attempts < $2
         ),
         updated_at = NOW()
         WHERE id = $1`,
        [campaignId, attempts, retriableList]
      );

      const finalCampRes = await pool.query('SELECT * FROM campaigns WHERE id = $1', [campaignId]);

      logger.info(
        { campaignId, retryAttempts: attempts, retryDelayMinutes: delay, eligibleForRetryCount },
        'Updated real estate campaign retry settings and synced leads'
      );

      return {
        campaign: finalCampRes.rows[0],
        eligibleForRetryCount,
      };
    }

    // Terminal dispositions that should remain closed
    const terminalList = [
      ...TERMINAL_DISPOSITIONS,
      'CONFIRMED_FOR_PICKUP', 'PICKUP_CONFIRMED', 'PICKUP_CONFIRMED_NEW_DATE',
      'REFUSED_TO_RETURN', 'PICKUP_DECLINED', 'ALREADY_RETURNED', 'ALREADY_PICKED_UP',
      'REFUND_REQUEST', 'REFUND_OR_OWNERSHIP_QUERY', 'RECHARGED_DEVICE', 'ALREADY_RECHARGED',
      'DAMAGED_DEVICE', 'LOST_DEVICE', 'WRONG_NUMBER', 'WRONG_NUMBER_OR_IDENTITY_NOT_CONFIRMED',
      'DO_NOT_CALL', 'COMPLAINT_ESCALATION', 'NEEDS_AIRTEL_SUPPORT', 'SHIFTED_DEVICE_WITH_CUSTOMER',
      'Goal completed', 'CONFIRMED_PICKUP'
    ];

    // Update customer contacts belonging to this campaign:
    // Update max_attempts, reopen contacts if total_attempts < new attempts and not terminal
    const reopenRes = await pool.query(
      `UPDATE customers
       SET max_attempts = $1,
           is_closed = CASE
             WHEN current_disposition = ANY($2::text[]) THEN TRUE
             WHEN total_attempts >= $1 THEN TRUE
             ELSE FALSE
           END,
           next_attempt_time = CASE
             WHEN total_attempts < $1 AND (current_disposition IS NULL OR NOT (current_disposition = ANY($2::text[])))
             THEN NOW()
             ELSE next_attempt_time
           END
       WHERE campaign_id = $3
          OR id IN (SELECT customer_id FROM calls WHERE campaign_id = $3)
       RETURNING id, is_closed, total_attempts`,
      [attempts, terminalList, campaignId]
    );

    const eligibleForRetryCount = reopenRes.rows.filter(
      (r) => !r.is_closed && Number(r.total_attempts) < attempts
    ).length;

    // Recalculate remaining calls on campaign
    await pool.query(
      `UPDATE campaigns
       SET remaining_calls = (
         SELECT COUNT(*)::int
         FROM customers
         WHERE (campaign_id = $1 OR id IN (SELECT customer_id FROM calls WHERE campaign_id = $1))
           AND is_closed = FALSE
           AND total_attempts < $2
       ),
       updated_at = NOW()
       WHERE id = $1`,
      [campaignId, attempts]
    );

    const finalCampRes = await pool.query('SELECT * FROM campaigns WHERE id = $1', [campaignId]);

    logger.info(
      { campaignId, retryAttempts: attempts, retryDelayMinutes: delay, eligibleForRetryCount },
      'Updated campaign retry settings and synced contacts'
    );

    return {
      campaign: finalCampRes.rows[0],
      eligibleForRetryCount,
    };
  }

  /**
   * Delete a campaign and clean up all associated records
   */
  async deleteCampaign(id: string): Promise<boolean> {
    CampaignService.activeCampaignDispatches.delete(id);
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      await client.query('DELETE FROM calls WHERE campaign_id = $1', [id]);
      await client.query('UPDATE real_estate_leads SET campaign_id = NULL WHERE campaign_id = $1', [id]);
      await client.query('UPDATE customers SET campaign_id = NULL WHERE campaign_id = $1', [id]);
      const res = await client.query('DELETE FROM campaigns WHERE id = $1 RETURNING id', [id]);
      await client.query('COMMIT');
      return (res.rowCount ?? 0) > 0;
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  /**
   * Get calls belonging to a specific campaign
   */
  async getCampaignCalls(campaignId: string): Promise<any[]> {
    const campaign = await this.getCampaign(campaignId);
    const isRealEstate = campaign?.pipeline === 'real_estate';

    const res = await pool.query(
      `SELECT 
         c.id,
         c.customer_id,
         c.re_lead_id,
         c.campaign_id,
         c.status,
         c.room_name,
         c.duration_seconds,
         c.created_at,
         COALESCE(rl.owner_name, cu.name) as customer_name,
         COALESCE(rl.phone, cu.phone) as customer_phone,
         COALESCE(rl.property_location, rp.sector_or_location, cu.subs_del_no) as contact_ref,
         COALESCE(rl.preferred_language, cu.language) as customer_language,
         COALESCE(ro.agent_summary, co.outcome) as call_outcome,
         COALESCE(ro.final_disposition, co.final_disposition, c.call_status, rl.current_disposition, cu.current_disposition, c.status) as call_result,
         COALESCE(ro.transcript, co.transcript) as transcript
       FROM calls c
       LEFT JOIN customers cu ON c.customer_id = cu.id
       LEFT JOIN real_estate_leads rl ON c.re_lead_id = rl.id
       LEFT JOIN call_outcomes co ON c.id = co.call_id
       LEFT JOIN real_estate_outcomes ro ON c.id = ro.call_id
       LEFT JOIN real_estate_properties rp ON (rp.id = COALESCE(ro.property_id, (SELECT id FROM real_estate_properties WHERE call_id = c.id LIMIT 1)))
       WHERE c.campaign_id = $1 OR cu.campaign_id = $1 OR rl.campaign_id = $1
       ORDER BY c.created_at DESC
       LIMIT 100`,
      [campaignId]
    );
    return res.rows.map((row: any) => {
      const canonical = isRealEstate
        ? (row.call_result ? matchRealEstateDisposition(row.call_result, row.duration_seconds, row.status, null, row.call_outcome) : null)
        : (row.call_result ? matchCanonicalDisposition(row.call_result, row.duration_seconds, row.status) : null);
      return {
        ...row,
        call_result: canonical || row.call_result,
        final_disposition: canonical,
      };
    });
  }

  /**
   * Compute per-attempt progress and retry eligibility in SQL across all contacts in a campaign (even 16k+ rows).
   */
  async getCampaignAttemptStats(campaignId: string): Promise<{
    maxAttempts: number;
    retryDelayMinutes: number;
    totalContacts: number;
    leadsWithAttemptsLeft: number;
    leadsExhausted: number;
    leadsCompleted: number;
    hasAttemptsAvailable: boolean;
    attempt0: number;
    attempt1: number;
    attempt2: number;
    attempt3Plus: number;
    eligibleForRetry: number;
    attemptRounds: Array<{ round: number; label: string; called: number; remaining: number; total: number; pct: number }>;
  }> {
    const campaign = await this.getCampaign(campaignId);
    const maxAtt = Math.max(1, campaign?.retry_attempts || 3);
    const retryDelayMinutes = campaign?.retry_delay_minutes || 180;
    const isRealEstate = campaign?.pipeline === 'real_estate';

    let rows: Array<{ att: number; is_completed: boolean; cnt: number }> = [];
    if (isRealEstate) {
      const reStats = await pool.query(
        `SELECT
           COALESCE(rl.total_attempts, 0)::int AS att,
           NOT (
             rl.lead_status NOT IN ('NOT_INTERESTED', 'DO_NOT_CALL', 'DNC', 'WRONG_NUMBER', 'QUALIFIED', 'CALLBACK', 'WHATSAPP_REQUESTED', 'DISCONNECTED')
             AND (
               (COALESCE(rl.total_attempts, 0) = 0 AND rl.lead_status = 'NEW')
               OR rl.current_disposition = ANY($2::text[])
             )
           ) AS is_completed,
           COUNT(*)::int AS cnt
         FROM real_estate_leads rl
         WHERE rl.campaign_id = $1
            OR rl.id IN (SELECT DISTINCT re_lead_id FROM calls WHERE campaign_id = $1 AND re_lead_id IS NOT NULL)
         GROUP BY COALESCE(rl.total_attempts, 0), is_completed`,
        [campaignId, RETRIABLE_RE_DISPOSITIONS]
      );
      rows = reStats.rows;
    }

    if (rows.length === 0) {
      const custStats = await pool.query(
        `SELECT
           COALESCE(cu.total_attempts, 0)::int AS att,
           (COALESCE(cu.is_closed, FALSE) AND COALESCE(cu.total_attempts, 0) < $2) AS is_completed,
           COUNT(*)::int AS cnt
         FROM customers cu
         WHERE cu.campaign_id = $1
            OR cu.id IN (SELECT DISTINCT customer_id FROM calls WHERE campaign_id = $1 AND customer_id IS NOT NULL)
         GROUP BY COALESCE(cu.total_attempts, 0), is_completed`,
        [campaignId, maxAtt]
      );
      rows = custStats.rows;
    }

    let totalContacts = 0;
    let leadsWithAttemptsLeft = 0;
    let leadsExhausted = 0;
    let leadsCompleted = 0;
    let attempt0 = 0;
    let attempt1 = 0;
    let attempt2 = 0;
    let attempt3Plus = 0;
    let eligibleForRetry = 0;

    for (const r of rows) {
      const att = Number(r.att) || 0;
      const cnt = Number(r.cnt) || 0;
      const isCompleted = Boolean(r.is_completed);
      totalContacts += cnt;
      if (att === 0) attempt0 += cnt;
      else if (att === 1) attempt1 += cnt;
      else if (att === 2) attempt2 += cnt;
      else attempt3Plus += cnt;

      if (isCompleted) {
        leadsCompleted += cnt;
      } else if (att >= maxAtt) {
        leadsExhausted += cnt;
      } else {
        leadsWithAttemptsLeft += cnt;
        if (att > 0) eligibleForRetry += cnt;
      }
    }

    const attemptRounds = Array.from({ length: maxAtt }, (_, idx) => {
      const round = idx + 1;
      const ordinal = round === 1 ? '1st' : round === 2 ? '2nd' : round === 3 ? '3rd' : `${round}th`;
      let called = 0;
      let remaining = 0;
      for (const r of rows) {
        const att = Number(r.att) || 0;
        const cnt = Number(r.cnt) || 0;
        const isCompleted = Boolean(r.is_completed);
        if (att >= round) {
          called += cnt;
        } else if (round === 1 && att === 0) {
          remaining += cnt;
        } else if (round > 1 && att === round - 1 && !isCompleted) {
          remaining += cnt;
        }
      }
      const total = called + remaining;
      const pct = total > 0 ? Math.round((called / total) * 100) : 0;
      return { round, label: `${ordinal} Attempt`, called, remaining, total, pct };
    });

    const hasAttemptsAvailable = leadsWithAttemptsLeft > 0 || campaign?.status !== 'COMPLETED';

    return {
      maxAttempts: maxAtt,
      retryDelayMinutes,
      totalContacts,
      leadsWithAttemptsLeft,
      leadsExhausted,
      leadsCompleted,
      hasAttemptsAvailable,
      attempt0,
      attempt1,
      attempt2,
      attempt3Plus,
      eligibleForRetry,
      attemptRounds,
    };
  }

  /**
   * Get target audience contacts for a campaign (supports optional limit/offset/search for large 16k+ campaigns)
   */
  async getCampaignContacts(
    campaignId: string,
    options?: { limit?: number; offset?: number; search?: string }
  ): Promise<{ contacts: any[]; total: number }> {
    const campaign = await this.getCampaign(campaignId);
    const isRealEstate = campaign?.pipeline === 'real_estate';
    const limit = options?.limit && options.limit > 0 ? Math.min(options.limit, 2000) : null;
    const offset = options?.offset && options.offset >= 0 ? options.offset : 0;
    const rawSearch = options?.search?.trim() || '';
    const search = rawSearch ? `%${rawSearch}%` : null;
    const digitsOnly = rawSearch.replace(/\D/g, '');
    const phoneDigitsSearch = digitsOnly.length >= 4
      ? `%${digitsOnly.length > 10 ? digitsOnly.slice(-10) : digitsOnly}%`
      : null;

    if (isRealEstate) {
      const params: any[] = [campaignId];
      let searchClause = '';
      if (search) {
        params.push(search);
        const sIdx = params.length;
        if (phoneDigitsSearch) {
          params.push(phoneDigitsSearch);
          const pIdx = params.length;
          searchClause = ` AND (COALESCE(rl.owner_name, '') ILIKE $${sIdx} OR COALESCE(rl.phone, '') ILIKE $${sIdx} OR COALESCE(rl.property_location, '') ILIKE $${sIdx} OR COALESCE(rl.current_disposition, '') ILIKE $${sIdx} OR COALESCE(latest_call.final_disposition, '') ILIKE $${sIdx} OR REGEXP_REPLACE(COALESCE(rl.phone, ''), '[^0-9]', '', 'g') ILIKE $${pIdx})`;
        } else {
          searchClause = ` AND (COALESCE(rl.owner_name, '') ILIKE $${sIdx} OR COALESCE(rl.phone, '') ILIKE $${sIdx} OR COALESCE(rl.property_location, '') ILIKE $${sIdx} OR COALESCE(rl.current_disposition, '') ILIKE $${sIdx} OR COALESCE(latest_call.final_disposition, '') ILIKE $${sIdx})`;
        }
      }
      let limitClause = '';
      if (limit !== null) {
        params.push(limit, offset);
        const limIdx = params.length - 1;
        const offIdx = params.length;
        limitClause = ` LIMIT $${limIdx} OFFSET $${offIdx}`;
      }

      const reQuery = `
        SELECT 
          rl.id as contact_id,
          rl.owner_name as contact_name,
          rl.phone as contact_phone,
          COALESCE(rl.property_location, 'Real Estate Owner') as contact_ref,
          COALESCE(rl.property_location, 'Location On Record') as address,
          rl.category as category,
          rl.email,
          COALESCE(rl.preferred_language, 'en') as language,
          COALESCE(rl.total_attempts, call_counts.count, 0)::INT as attempts,
          COALESCE(rl.max_attempts, 3)::INT as max_attempts,
          COALESCE(latest_call.final_disposition, 'Pending Outreach') as current_disposition,
          rl.created_at as contact_created_at,
          latest_call.id as last_call_id,
          latest_call.status as call_status,
          latest_call.duration_seconds,
          latest_call.created_at as last_called_at,
          latest_call.recording_url,
          latest_call.final_disposition,
          latest_call.call_outcome,
          COUNT(*) OVER()::INT as total_count
        FROM real_estate_leads rl
        LEFT JOIN LATERAL (
          SELECT COUNT(*)::INT as count 
          FROM calls 
          WHERE re_lead_id = rl.id AND campaign_id = $1
        ) call_counts ON true
        LEFT JOIN LATERAL (
          SELECT 
            c.id,
            c.status,
            c.duration_seconds,
            c.created_at,
            c.recording_url,
            COALESCE(ro.agent_summary, ro.final_disposition) as call_outcome,
            ro.final_disposition
          FROM calls c
          LEFT JOIN real_estate_outcomes ro ON c.id = ro.call_id
          WHERE c.re_lead_id = rl.id AND c.campaign_id = $1
          ORDER BY c.created_at DESC
          LIMIT 1
        ) latest_call ON true
        WHERE (
          rl.campaign_id = $1
          OR rl.id IN (SELECT DISTINCT re_lead_id FROM calls WHERE campaign_id = $1 AND re_lead_id IS NOT NULL)
        )${searchClause}
        ORDER BY COALESCE(latest_call.created_at, rl.created_at) DESC${limitClause}
      `;
      const reRes = await pool.query(reQuery, params);
      if (reRes.rows.length > 0 || search) {
        const total = reRes.rows[0]?.total_count ?? 0;
        const contacts = reRes.rows.map((row: any) => ({
          ...row,
          final_disposition: row.last_call_id && row.final_disposition
            ? matchRealEstateDisposition(row.final_disposition, row.duration_seconds, row.call_status, null, row.call_outcome)
            : null,
          current_disposition: row.last_call_id
            ? matchRealEstateDisposition(row.final_disposition || row.current_disposition, row.duration_seconds, row.call_status, null, row.call_outcome)
            : 'Pending Outreach',
        }));
        return { contacts, total };
      }
    }

    const params: any[] = [campaignId];
    let searchClause = '';
    if (search) {
      params.push(search);
      const sIdx = params.length;
      if (phoneDigitsSearch) {
        params.push(phoneDigitsSearch);
        const pIdx = params.length;
        searchClause = ` AND (COALESCE(cu.name, '') ILIKE $${sIdx} OR COALESCE(cu.phone, '') ILIKE $${sIdx} OR COALESCE(cu.subs_del_no, '') ILIKE $${sIdx} OR COALESCE(cu.current_disposition, '') ILIKE $${sIdx} OR COALESCE(latest_call.final_disposition, '') ILIKE $${sIdx} OR REGEXP_REPLACE(COALESCE(cu.phone, ''), '[^0-9]', '', 'g') ILIKE $${pIdx})`;
      } else {
        searchClause = ` AND (COALESCE(cu.name, '') ILIKE $${sIdx} OR COALESCE(cu.phone, '') ILIKE $${sIdx} OR COALESCE(cu.subs_del_no, '') ILIKE $${sIdx} OR COALESCE(cu.current_disposition, '') ILIKE $${sIdx} OR COALESCE(latest_call.final_disposition, '') ILIKE $${sIdx})`;
      }
    }
    let limitClause = '';
    if (limit !== null) {
      params.push(limit, offset);
      const limIdx = params.length - 1;
      const offIdx = params.length;
      limitClause = ` LIMIT $${limIdx} OFFSET $${offIdx}`;
    }

    const query = `
      SELECT 
        cu.id as contact_id,
        cu.name as contact_name,
        cu.phone as contact_phone,
        cu.subs_del_no as contact_ref,
        cu.language,
        COALESCE(cu.total_attempts, call_counts.count, 0)::INT as attempts,
        cu.max_attempts,
        COALESCE(latest_call.final_disposition, 'Pending Outreach') as current_disposition,
        cu.created_at as contact_created_at,
        latest_call.id as last_call_id,
        latest_call.status as call_status,
        latest_call.duration_seconds,
        latest_call.created_at as last_called_at,
        latest_call.recording_url,
        latest_call.final_disposition,
        latest_call.call_outcome,
        COUNT(*) OVER()::INT as total_count
      FROM customers cu
      LEFT JOIN LATERAL (
        SELECT COUNT(*)::INT as count 
        FROM calls 
        WHERE customer_id = cu.id AND campaign_id = $1
      ) call_counts ON true
      LEFT JOIN LATERAL (
        SELECT 
          c.id,
          c.status,
          c.duration_seconds,
          c.created_at,
          c.recording_url,
          co.outcome as call_outcome,
          co.final_disposition
        FROM calls c
        LEFT JOIN call_outcomes co ON c.id = co.call_id
        WHERE c.customer_id = cu.id AND c.campaign_id = $1
        ORDER BY c.created_at DESC
        LIMIT 1
      ) latest_call ON true
      WHERE (
        cu.campaign_id = $1 
        OR cu.id IN (SELECT customer_id FROM calls WHERE campaign_id = $1)
      )${searchClause}
      ORDER BY COALESCE(latest_call.created_at, cu.created_at) DESC${limitClause}
    `;
    const res = await pool.query(query, params);
    const total = res.rows[0]?.total_count ?? 0;
    const contacts = res.rows.map((row: any) => ({
      ...row,
      final_disposition: row.last_call_id && row.final_disposition
        ? (isRealEstate
            ? matchRealEstateDisposition(row.final_disposition, row.duration_seconds, row.call_status, null, row.call_outcome)
            : matchCanonicalDisposition(row.final_disposition, row.duration_seconds, row.call_status))
        : null,
      current_disposition: row.last_call_id
        ? (isRealEstate
            ? matchRealEstateDisposition(row.final_disposition || row.current_disposition, row.duration_seconds, row.call_status, null, row.call_outcome)
            : matchCanonicalDisposition(row.final_disposition || row.current_disposition, row.duration_seconds, row.call_status))
        : 'Pending Outreach',
    }));
    return { contacts, total };
  }

  /**
   * Start campaign and dispatch pending calls according to rate limits and schedule.
   */
  async startCampaign(campaignId: string, forceStart: boolean = false): Promise<{ campaign: CampaignDbRow; dispatchedCount: number }> {
    if (CampaignService.activeCampaignDispatches.has(campaignId)) {
      logger.warn({ campaignId }, 'Campaign dispatch already executing in another task, skipping duplicate dispatch');
      const existingCamp = await this.getCampaign(campaignId);
      return { campaign: existingCamp || ({} as any), dispatchedCount: 0 };
    }

    const existingCamp = await this.getCampaign(campaignId);
    if (!existingCamp) {
      return { campaign: {} as any, dispatchedCount: 0 };
    }

    // Never auto-start or unpause a campaign that was paused, completed, or cancelled unless explicitly requested by user
    if (!forceStart && (existingCamp.status === 'PAUSED' || existingCamp.status === 'COMPLETED' || existingCamp.status === 'CANCELLED')) {
      logger.info({ campaignId, status: existingCamp.status }, 'Campaign is paused or inactive, skipping auto-start');
      return { campaign: existingCamp, dispatchedCount: 0 };
    }

    if (!isWithinOperatingSchedule(existingCamp.schedule_start_time, existingCamp.schedule_end_time, existingCamp.operating_days)) {
      logger.info(
        {
          campaignId,
          start: existingCamp.schedule_start_time,
          end: existingCamp.schedule_end_time,
          days: existingCamp.operating_days,
        },
        'Outside Schedule & Operating Hours -> pausing campaign until schedule window opens'
      );
      const pausedCamp = await this.updateCampaignStatus(campaignId, 'PAUSED', true);
      return { campaign: pausedCamp, dispatchedCount: 0 };
    }

    CampaignService.activeCampaignDispatches.add(campaignId);
    try {
      const campaign = await this.updateCampaignStatus(campaignId, 'RUNNING');
      const maxConcurrent = campaign.max_concurrent_calls || 5;

      // Check currently active calls for this campaign
      const activeRes = await pool.query(
        `SELECT COUNT(*)::int as active_count
         FROM calls
         WHERE campaign_id = $1
           AND status IN ('initiated', 'dialing', 'answered')
           AND created_at > NOW() - INTERVAL '10 minutes'`,
        [campaignId]
      );
      const activeCount = activeRes.rows[0]?.active_count || 0;
      const availableSlots = Math.max(0, maxConcurrent - activeCount);

      let dispatchedCount = 0;
      if (availableSlots > 0) {
        if (campaign.pipeline === 'real_estate') {
          const pendingLeads = await pool.query(
            `WITH eligible AS (
               SELECT * FROM real_estate_leads
               WHERE (campaign_id = $1 OR id IN (SELECT re_lead_id FROM calls WHERE campaign_id = $1))
                 AND (
                   (total_attempts = 0 AND lead_status = 'NEW')
                   OR current_disposition = ANY($3::text[])
                 )
                 AND lead_status NOT IN ('NOT_INTERESTED', 'DO_NOT_CALL', 'DNC', 'WRONG_NUMBER', 'QUALIFIED', 'CALLBACK', 'WHATSAPP_REQUESTED')
                 AND total_attempts < COALESCE(max_attempts, 3)
             ),
             wave AS (
               SELECT MIN(total_attempts) AS min_attempt FROM eligible
             )
             SELECT e.*
             FROM eligible e
             CROSS JOIN wave w
             WHERE e.total_attempts = w.min_attempt
               AND (e.next_attempt_time IS NULL OR e.next_attempt_time <= NOW())
               AND e.id NOT IN (
                 SELECT re_lead_id FROM calls
                 WHERE status IN ('initiated', 'dialing', 'answered')
                   AND created_at > NOW() - INTERVAL '15 minutes'
                   AND re_lead_id IS NOT NULL
               )
             ORDER BY e.created_at ASC
             LIMIT $2`,
            [campaignId, availableSlots, RETRIABLE_RE_DISPOSITIONS]
          );

          for (const lead of pendingLeads.rows) {
            try {
              const dnd = await complianceService.isDndSuppressed(lead.phone);
              if (dnd.suppressed) {
                logger.info({ leadId: lead.id, phone: lead.phone }, 'Skipping RE lead on DND suppression list');
                await pool.query("UPDATE real_estate_leads SET lead_status = 'DO_NOT_CALL', current_disposition = 'Do Not Call' WHERE id = $1", [lead.id]);
                continue;
              }

              if (lead.campaign_id !== campaignId) {
                await pool.query('UPDATE real_estate_leads SET campaign_id = $1 WHERE id = $2', [campaignId, lead.id]);
              }

              await realEstateCallService.initiateCall(lead.id);
              dispatchedCount++;
            } catch (err) {
              logger.warn({ leadId: lead.id, err }, 'Failed to initiate campaign call for real estate lead');
            }
          }
        } else {
          const pendingCustomers = await pool.query(
            `WITH eligible AS (
               SELECT * FROM customers
               WHERE campaign_id = $1
                 AND is_closed = FALSE
                 AND total_attempts < COALESCE(max_attempts, 3)
             ),
             wave AS (
               SELECT MIN(total_attempts) AS min_attempt FROM eligible
             )
             SELECT e.*
             FROM eligible e
             CROSS JOIN wave w
             WHERE e.total_attempts = w.min_attempt
               AND (e.next_attempt_time IS NULL OR e.next_attempt_time <= NOW())
               AND e.id NOT IN (
                 SELECT customer_id FROM calls
                 WHERE status IN ('initiated', 'dialing', 'answered')
                   AND created_at > NOW() - INTERVAL '15 minutes'
                   AND customer_id IS NOT NULL
               )
             ORDER BY e.created_at ASC
             LIMIT $2`,
            [campaignId, availableSlots]
          );

          for (const cust of pendingCustomers.rows) {
            try {
              // Check DND suppression
              const dnd = await complianceService.isDndSuppressed(cust.phone);
              if (dnd.suppressed) {
                logger.info({ customerId: cust.id, phone: cust.phone }, 'Skipping customer on DND suppression list');
                await pool.query("UPDATE customers SET is_closed = TRUE, current_disposition = 'DO_NOT_CALL' WHERE id = $1", [cust.id]);
                continue;
              }

              await callService.initiateCall(cust.id);
              dispatchedCount++;
            } catch (err) {
              logger.warn({ customerId: cust.id, err }, 'Failed to initiate campaign call for customer');
            }
          }
        }
      }

      logger.info({ campaignId, dispatchedCount, activeCount, maxConcurrent }, 'Campaign start triggered');
      return { campaign, dispatchedCount };
    } finally {
      CampaignService.activeCampaignDispatches.delete(campaignId);
    }
  }

  /**
   * Continuous auto-dialer processor: scans for all RUNNING campaigns and dispatches pending leads.
   * If all contacts have been processed and no active calls remain, automatically marks the campaign COMPLETED.
   */
  async processRunningCampaigns(): Promise<void> {
    try {
      await ensureScheduleColumn();

      // 1. Auto-resume campaigns that were paused solely due to Schedule & Operating Hours
      const scheduledPausedRes = await pool.query(
        `SELECT id, name, schedule_start_time, schedule_end_time, operating_days
         FROM campaigns
         WHERE status = 'PAUSED' AND COALESCE(paused_by_schedule, FALSE) = TRUE`
      );
      for (const pausedCamp of scheduledPausedRes.rows) {
        if (isWithinOperatingSchedule(pausedCamp.schedule_start_time, pausedCamp.schedule_end_time, pausedCamp.operating_days)) {
          logger.info({ campaignId: pausedCamp.id, name: pausedCamp.name }, '⏰ Operating schedule opened -> auto-resuming campaign');
          await this.updateCampaignStatus(pausedCamp.id, 'RUNNING', false);
        }
      }

      const runningRes = await pool.query(
        `SELECT id, name, pipeline, max_concurrent_calls, schedule_start_time, schedule_end_time, operating_days
         FROM campaigns
         WHERE status = 'RUNNING'`
      );

      if (runningRes.rows.length === 0) return;

      for (const campaign of runningRes.rows) {
        const campaignId = campaign.id;

        if (!isWithinOperatingSchedule(campaign.schedule_start_time, campaign.schedule_end_time, campaign.operating_days)) {
          logger.info(
            {
              campaignId,
              name: campaign.name,
              start: campaign.schedule_start_time,
              end: campaign.schedule_end_time,
              days: campaign.operating_days,
            },
            '⏰ Outside operating schedule -> auto-pausing campaign'
          );
          await this.updateCampaignStatus(campaignId, 'PAUSED', true);
          continue;
        }

        // Check active calls currently in progress for this campaign
        const activeRes = await pool.query(
          `SELECT COUNT(*)::int as active_count
           FROM calls
           WHERE campaign_id = $1
             AND status IN ('initiated', 'dialing', 'answered')
             AND created_at > NOW() - INTERVAL '10 minutes'`,
          [campaignId]
        );
        const activeCount = activeRes.rows[0]?.active_count || 0;

        let readyCount = 0;
        let futureRetryCount = 0;
        if (campaign.pipeline === 'real_estate') {
          const pendingRes = await pool.query(
            `WITH eligible AS (
               SELECT id, total_attempts, next_attempt_time
               FROM real_estate_leads
               WHERE (campaign_id = $1 OR id IN (SELECT re_lead_id FROM calls WHERE campaign_id = $1))
                 AND (
                   (total_attempts = 0 AND lead_status = 'NEW')
                   OR current_disposition = ANY($2::text[])
                 )
                 AND lead_status NOT IN ('NOT_INTERESTED', 'DO_NOT_CALL', 'DNC', 'WRONG_NUMBER', 'QUALIFIED', 'CALLBACK', 'WHATSAPP_REQUESTED')
                 AND total_attempts < COALESCE(max_attempts, 3)
             ),
             wave AS (
               SELECT MIN(total_attempts) AS min_attempt FROM eligible
             )
             SELECT
               COUNT(*) FILTER (
                 WHERE e.total_attempts = w.min_attempt
                   AND (e.next_attempt_time IS NULL OR e.next_attempt_time <= NOW())
                   AND e.id NOT IN (
                     SELECT re_lead_id FROM calls
                     WHERE status IN ('initiated', 'dialing', 'answered')
                       AND created_at > NOW() - INTERVAL '15 minutes'
                       AND re_lead_id IS NOT NULL
                   )
               )::int as ready_count,
               COUNT(*) FILTER (
                 WHERE (e.next_attempt_time > NOW() OR e.total_attempts > w.min_attempt)
                   AND e.id NOT IN (
                     SELECT re_lead_id FROM calls
                     WHERE status IN ('initiated', 'dialing', 'answered')
                       AND created_at > NOW() - INTERVAL '15 minutes'
                       AND re_lead_id IS NOT NULL
                   )
               )::int as future_retry_count
             FROM eligible e
             CROSS JOIN wave w`,
            [campaignId, RETRIABLE_RE_DISPOSITIONS]
          );
          readyCount = pendingRes.rows[0]?.ready_count || 0;
          futureRetryCount = pendingRes.rows[0]?.future_retry_count || 0;
        } else {
          const pendingRes = await pool.query(
            `WITH eligible AS (
               SELECT id, total_attempts, next_attempt_time
               FROM customers
               WHERE campaign_id = $1
                 AND is_closed = FALSE
                 AND total_attempts < COALESCE(max_attempts, 3)
             ),
             wave AS (
               SELECT MIN(total_attempts) AS min_attempt FROM eligible
             )
             SELECT
               COUNT(*) FILTER (
                 WHERE e.total_attempts = w.min_attempt
                   AND (e.next_attempt_time IS NULL OR e.next_attempt_time <= NOW())
                   AND e.id NOT IN (
                     SELECT customer_id FROM calls
                     WHERE status IN ('initiated', 'dialing', 'answered')
                       AND created_at > NOW() - INTERVAL '15 minutes'
                       AND customer_id IS NOT NULL
                   )
               )::int as ready_count,
               COUNT(*) FILTER (
                 WHERE (e.next_attempt_time > NOW() OR e.total_attempts > w.min_attempt)
                   AND e.id NOT IN (
                     SELECT customer_id FROM calls
                     WHERE status IN ('initiated', 'dialing', 'answered')
                       AND created_at > NOW() - INTERVAL '15 minutes'
                       AND customer_id IS NOT NULL
                   )
               )::int as future_retry_count
             FROM eligible e
             CROSS JOIN wave w`,
            [campaignId]
          );
          readyCount = pendingRes.rows[0]?.ready_count || 0;
          futureRetryCount = pendingRes.rows[0]?.future_retry_count || 0;
        }

        const maxConcurrent = campaign.max_concurrent_calls || 5;
        if (readyCount > 0 && activeCount < maxConcurrent) {
          // Available slot exists! Trigger dispatch
          await this.startCampaign(campaignId).catch((err) => {
            logger.warn({ campaignId, err: err?.message }, 'Auto-dialer slot dispatch failed');
          });
        } else if (readyCount === 0 && futureRetryCount === 0 && activeCount === 0) {
          // All contacts have reached a final status or exhausted max retries, and no calls are active.
          const totalRes = campaign.pipeline === 'real_estate'
            ? await pool.query(`SELECT COUNT(*)::int as total FROM real_estate_leads WHERE campaign_id = $1`, [campaignId])
            : await pool.query(`SELECT COUNT(*)::int as total FROM customers WHERE campaign_id = $1`, [campaignId]);

          if ((totalRes.rows[0]?.total || 0) > 0) {
            await this.updateCampaignStatus(campaignId, 'COMPLETED');
            logger.info({ campaignId, name: campaign.name }, '🎉 All campaign contacts completed. Campaign marked COMPLETED.');
          }
        } else if (readyCount === 0 && futureRetryCount > 0 && activeCount === 0) {
          // Leads are waiting for retry cooldown period; leave campaign in RUNNING status so it automatically dials when due.
          logger.debug(
            { campaignId, name: campaign.name, futureRetryCount },
            'Campaign waiting for retry cooldown to elapse; remaining in RUNNING status.'
          );
        }
      }
    } catch (err: any) {
      logger.error({ err: err?.message }, 'Error in processRunningCampaigns');
    }
  }

  /**
   * Add contacts to an existing campaign from CSV upload.
   */
  async addContactsToCampaign(
    campaignId: string,
    contacts: (string | any)[]
  ): Promise<{ campaign: CampaignDbRow; addedCount: number; duplicatesCount: number; invalidCount: number }> {
    const campaign = await this.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign not found: ${campaignId}`);
    }

    const validContacts: any[] = [];
    const seen = new Set<string>();
    let invalidCount = 0;
    let duplicatesCount = 0;

    for (const item of contacts) {
      const rawPhone = typeof item === 'string' ? item : item?.phone;
      const norm = normalizePhoneNumber(rawPhone);

      if (!norm) {
        invalidCount++;
        continue;
      }
      if (seen.has(norm)) {
        duplicatesCount++;
        continue;
      }
      seen.add(norm);
      validContacts.push(typeof item === 'string' ? { phone: norm } : { ...item, phone: norm });
    }

    const retryAttempts = campaign.retry_attempts || 3;
    const custLang = campaign.language ? campaign.language.slice(0, 2).toLowerCase() : (campaign.pipeline === 'real_estate' ? 'en' : 'hi');
    const addedCount = await this.upsertCampaignContactsBatch({
      campaignId,
      campaignName: campaign.name,
      pipeline: campaign.pipeline || 'airtel',
      retryAttempts,
      custLang,
      contacts: validContacts,
      preserveSameCampaignAttempts: true,
    });

    const upd = await pool.query(
      `UPDATE campaigns
       SET total_contacts = total_contacts + $1,
           remaining_calls = remaining_calls + $1,
           total_credits = total_credits + $1,
           updated_at = NOW()
       WHERE id = $2
       RETURNING *`,
      [addedCount, campaignId]
    );

    logger.info({ campaignId, addedCount, duplicatesCount, invalidCount }, 'Added contacts to campaign');
    return {
      campaign: upd.rows[0],
      addedCount,
      duplicatesCount,
      invalidCount,
    };
  }

  /**
   * Generate per-lead report data for CSV download.
   * Returns: S.No, Lead Id, SUBS DEL NO, Mobile, Customer Name, Product Name, Address,
   *          Status, Attempts Count, Connected Attempts Count, Last Call Time,
   *          Attempt 1-8 Disposition, Final Disposition, Conclusion Date, Recording
   */
  async getCampaignReport(campaignId: string): Promise<any[]> {
    const campaign = await this.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign not found: ${campaignId}`);
    }

    const isRealEstate = campaign.pipeline === 'real_estate';

    if (isRealEstate) {
      const reQuery = `
        SELECT
          rl.id as lead_id,
          rl.phone as mobile,
          rl.owner_name as customer_name,
          rl.email,
          COALESCE(rl.property_location, 'Location On Record') as address,
          (rl.lead_status IN ('QUALIFIED', 'NOT_INTERESTED', 'DO_NOT_CALL')) as is_closed,
          rl.current_disposition,
          rl.total_attempts,
          rl.created_at as lead_created_at,
          COALESCE(rp.category, rl.category) as category,
          rp.intent,
          rp.project_or_society,
          rp.sector_or_location,
          rp.unit_number,
          rp.floor_number,
          rp.bhk_config,
          rp.commercial_type,
          rp.approx_area_sqft,
          rp.furnishing_status,
          COALESCE(rp.expected_sale_price, rp.expected_monthly_rent) as expected_price,
          ro.agent_summary
        FROM real_estate_leads rl
        LEFT JOIN LATERAL (
          SELECT * FROM real_estate_properties
          WHERE lead_id = rl.id
          ORDER BY created_at DESC LIMIT 1
        ) rp ON true
        LEFT JOIN LATERAL (
          SELECT * FROM real_estate_outcomes
          WHERE lead_id = rl.id
          ORDER BY created_at DESC LIMIT 1
        ) ro ON true
        WHERE rl.campaign_id = $1
           OR rl.id IN (SELECT DISTINCT re_lead_id FROM calls WHERE campaign_id = $1 AND re_lead_id IS NOT NULL)
        ORDER BY rl.created_at ASC
      `;
      const reLeadsRes = await pool.query(reQuery, [campaignId]);

      if (reLeadsRes.rows.length > 0) {
        const reportRows: any[] = [];
        for (let idx = 0; idx < reLeadsRes.rows.length; idx++) {
          const lead = reLeadsRes.rows[idx];
          const callsQuery = `
            SELECT
              c.id as call_id,
              c.attempt_number,
              c.status as call_status,
              c.duration_seconds,
              c.created_at as call_time,
              c.recording_url,
              c.ended_at,
              COALESCE(ro.final_disposition, c.call_status, c.status) as disposition,
              ro.final_disposition as outcome_disposition,
              ro.agent_summary as call_summary,
              COALESCE(ro.transcript, c.transcript) as transcript
            FROM calls c
            LEFT JOIN real_estate_outcomes ro ON c.id = ro.call_id
            WHERE c.re_lead_id = $1 OR (c.campaign_id = $2 AND c.re_lead_id = $1)
            ORDER BY c.created_at ASC
          `;
          const callsRes = await pool.query(callsQuery, [lead.lead_id, campaignId]);
          const calls = callsRes.rows;
          const attemptsCount = Math.max(lead.total_attempts || 0, calls.length);

          // Extract and format transcript across call attempts
          const callTranscripts: string[] = [];
          for (let i = 0; i < calls.length; i++) {
            const call = calls[i];
            const rawTr = call.transcript;
            let turns: any[] = [];
            if (Array.isArray(rawTr)) {
              turns = rawTr;
            } else if (typeof rawTr === 'string' && rawTr.trim()) {
              try {
                const parsed = JSON.parse(rawTr);
                if (Array.isArray(parsed)) turns = parsed;
              } catch {
                turns = [];
              }
            }
            if (turns.length > 0) {
              const formattedTurns = turns
                .map((t: any) => {
                  const role = (t.role === 'customer' || t.role === 'user') ? 'Customer' : 'Agent';
                  const text = (t.text || '').trim();
                  return text ? `${role}: ${text}` : '';
                })
                .filter(Boolean)
                .join('\n');

              if (formattedTurns) {
                if (calls.length > 1) {
                  const attNum = typeof call.attempt_number === 'number' && call.attempt_number >= 1
                    ? call.attempt_number
                    : (i + 1);
                  callTranscripts.push(`[Attempt ${attNum}]\n${formattedTurns}`);
                } else {
                  callTranscripts.push(formattedTurns);
                }
              }
            }
          }
          const fullTranscript = callTranscripts.join('\n\n');

          const attemptDispositions: (string | null)[] = Array(8).fill(null);
          for (let i = 0; i < calls.length; i++) {
            const call = calls[i];
            const rawDisp = call.outcome_disposition || call.disposition || call.call_status || '';
            const matched = rawDisp
              ? matchRealEstateDisposition(rawDisp, call.duration_seconds, call.call_status, null, call.call_summary)
              : '';
            const attemptNum = typeof call.attempt_number === 'number' && call.attempt_number >= 1
              ? call.attempt_number
              : (calls.length === 1 && attemptsCount > 1 ? attemptsCount : (i + 1));
            const attemptIdx = Math.min(Math.max(attemptNum - 1, 0), 7);
            attemptDispositions[attemptIdx] = matched || rawDisp || null;
          }

          const connectedCalls = calls.filter((c: any) => {
            const d = Number(c.duration_seconds) || 0;
            const st = (c.call_status || '').toLowerCase();
            return d > 0 || st === 'answered' || st === 'completed';
          });
          const connectedAttemptsCount = connectedCalls.length;

          const firstCallTime = calls.length > 1 && calls[0]?.call_time ? calls[0].call_time : null;
          const lastCall = calls.length > 0 ? calls[calls.length - 1] : null;
          const lastCallTime = lastCall?.call_time || null;
          const lastRecordingUrl = calls.slice().reverse().find((c: any) => c.recording_url)?.recording_url || '';

          const rawFinalDisp = lastCall?.outcome_disposition || lastCall?.disposition || lead.current_disposition || '';
          const finalDisposition = rawFinalDisp ? matchRealEstateDisposition(rawFinalDisp, lastCall?.duration_seconds, lastCall?.call_status, null, lastCall?.call_summary || lead.notes) : '';

          let overallStatus = 'Pending';
          if (lead.is_closed || isTerminalRealEstateDisposition(finalDisposition)) {
            overallStatus = 'Completed';
          } else if (attemptsCount > 0) {
            overallStatus = finalDisposition === 'Callback Requested' || finalDisposition === 'Engaged Intent Unclear' ? 'Callback' : 'Failed';
          }

          const agentSummary = lastCall?.call_summary || lead.agent_summary || '';

          reportRows.push({
            sno: idx + 1,
            s_no: idx + 1,
            lead_id: lead.lead_id,
            customer_name: lead.customer_name || 'Property Owner',
            mobile: formatMobileNumber(lead.mobile),
            address: lead.address || '',
            category: lead.category ? (lead.category.charAt(0).toUpperCase() + lead.category.slice(1).toLowerCase()) : '',
            intent: lead.intent ? (lead.intent.charAt(0).toUpperCase() + lead.intent.slice(1).toLowerCase()) : '',
            society: lead.project_or_society || '',
            unit_number: lead.unit_number || '',
            floor_number: lead.floor_number || '',
            bhk_config: lead.bhk_config || lead.commercial_type || '',
            approx_area_sqft: lead.approx_area_sqft ? `${lead.approx_area_sqft} sqft` : '',
            furnishing_status: lead.furnishing_status || '',
            expected_price: lead.expected_price || '',
            status: overallStatus,
            attempts_count: attemptsCount,
            connected_attempts_count: connectedAttemptsCount,
            first_call_time: firstCallTime ? formatDateTime(firstCallTime) : '',
            last_call_time: lastCallTime ? formatDateTime(lastCallTime) : '',
            attempt_1_disposition: attemptDispositions[0] || '',
            attempt_2_disposition: attemptDispositions[1] || '',
            attempt_3_disposition: attemptDispositions[2] || '',
            attempt_4_disposition: attemptDispositions[3] || '',
            attempt_5_disposition: attemptDispositions[4] || '',
            attempt_6_disposition: attemptDispositions[5] || '',
            attempt_7_disposition: attemptDispositions[6] || '',
            attempt_8_disposition: attemptDispositions[7] || '',
            attempt_1: attemptDispositions[0] || '',
            attempt_2: attemptDispositions[1] || '',
            attempt_3: attemptDispositions[2] || '',
            attempt_4: attemptDispositions[3] || '',
            attempt_5: attemptDispositions[4] || '',
            attempt_6: attemptDispositions[5] || '',
            attempt_7: attemptDispositions[6] || '',
            attempt_8: attemptDispositions[7] || '',
            final_disposition: finalDisposition,
            conclusion_date: lastCallTime ? formatDateTime(lastCallTime) : '',
            recording: lastRecordingUrl || '',
            agent_summary: agentSummary,
            transcript: fullTranscript || '',
          });
        }
        return reportRows;
      }
    }

    // Fetch all leads for this campaign with all their call attempts
    const query = `
      SELECT
        cu.id as lead_id,
        cu.subs_del_no,
        cu.phone as mobile,
        cu.name as customer_name,
        cu.product_name,
        cu.address,
        cu.pincode,
        cu.service_end_date,
        cu.account_no,
        cu.customer_identifier,
        cu.zone,
        cu.town_flag,
        cu.is_closed,
        cu.current_disposition,
        cu.total_attempts,
        cu.created_at as lead_created_at
      FROM customers cu
      WHERE cu.campaign_id = $1
         OR cu.id IN (SELECT customer_id FROM calls WHERE campaign_id = $1)
      ORDER BY cu.created_at ASC
    `;
    const leadsRes = await pool.query(query, [campaignId]);

    const reportRows: any[] = [];

    for (let idx = 0; idx < leadsRes.rows.length; idx++) {
      const lead = leadsRes.rows[idx];

      // Fetch all call attempts for this lead, ordered by attempt number / created_at
      const callsQuery = `
        SELECT
          c.id as call_id,
          c.attempt_number,
          c.status as call_status,
          c.duration_seconds,
          c.created_at as call_time,
          c.recording_url,
          c.ended_at,
          COALESCE(co.final_disposition, c.call_status, c.status) as disposition,
          co.final_disposition as outcome_disposition,
          COALESCE(co.transcript, c.transcript) as transcript
        FROM calls c
        LEFT JOIN call_outcomes co ON c.id = co.call_id
        WHERE c.customer_id = $1
        ORDER BY c.created_at ASC
      `;
      const callsRes = await pool.query(callsQuery, [lead.lead_id]);
      const calls = callsRes.rows;

      const attemptsCount = Math.max(lead.total_attempts || 0, calls.length);

      // Extract and format transcript across call attempts
      const callTranscripts: string[] = [];
      for (let i = 0; i < calls.length; i++) {
        const call = calls[i];
        const rawTr = call.transcript;
        let turns: any[] = [];
        if (Array.isArray(rawTr)) {
          turns = rawTr;
        } else if (typeof rawTr === 'string' && rawTr.trim()) {
          try {
            const parsed = JSON.parse(rawTr);
            if (Array.isArray(parsed)) turns = parsed;
          } catch {
            turns = [];
          }
        }
        if (turns.length > 0) {
          const formattedTurns = turns
            .map((t: any) => {
              const role = (t.role === 'customer' || t.role === 'user') ? 'Customer' : 'Agent';
              const text = (t.text || '').trim();
              return text ? `${role}: ${text}` : '';
            })
            .filter(Boolean)
            .join('\n');

          if (formattedTurns) {
            if (calls.length > 1) {
              const attNum = typeof call.attempt_number === 'number' && call.attempt_number >= 1
                ? call.attempt_number
                : (i + 1);
              callTranscripts.push(`[Attempt ${attNum}]\n${formattedTurns}`);
            } else {
              callTranscripts.push(formattedTurns);
            }
          }
        }
      }
      const fullTranscript = callTranscripts.join('\n\n');

      // Build attempt dispositions (up to 8)
      const attemptDispositions: (string | null)[] = Array(8).fill(null);
      let connectedCount = 0;
      let firstCallTime: string | null = null;
      let lastCallTime: string | null = null;
      let lastRecordingUrl: string | null = null;
      let finalDisposition: string | null = lead.current_disposition || null;
      let conclusionDate: string | null = null;

      if (calls.length > 1 && calls[0].call_time) {
        firstCallTime = calls[0].call_time;
      }

      for (let i = 0; i < calls.length; i++) {
        const call = calls[i];
        const rawDisp = call.outcome_disposition || call.disposition || call.call_status || '';
        const canonical = rawDisp ? matchCanonicalDisposition(rawDisp, call.duration_seconds, call.call_status) : '';
        const dispText = canonical || rawDisp || null;

        // Slot attempt disposition into the correct attempt position (1-based to 0-based)
        // If a call has an explicit attempt_number (e.g. 7), slot at index 6
        // If only 1 call is logged but total_attempts > 1, slot at attemptsCount - 1
        const attemptNum = typeof call.attempt_number === 'number' && call.attempt_number >= 1
          ? call.attempt_number
          : (calls.length === 1 && attemptsCount > 1 ? attemptsCount : (i + 1));
        const attemptIdx = Math.min(Math.max(attemptNum - 1, 0), 7);
        attemptDispositions[attemptIdx] = dispText;

        // Count connected attempts (answered / completed with duration > 0)
        const status = (call.call_status || call.disposition || '').toUpperCase();
        if (
          status === 'ANSWERED' ||
          status === 'COMPLETED' ||
          (call.duration_seconds && call.duration_seconds > 0)
        ) {
          connectedCount++;
        }

        // Track last call time
        if (call.call_time) {
          lastCallTime = call.call_time;
        }

        // Track recording URL (use the latest one available)
        if (call.recording_url) {
          lastRecordingUrl = call.recording_url;
        }

        // Final disposition = last call's disposition
        if (i === calls.length - 1) {
          finalDisposition = canonical || rawDisp || lead.current_disposition || null;
          if (call.ended_at) {
            conclusionDate = call.ended_at;
          } else if (call.call_time) {
            conclusionDate = call.call_time;
          }
        }
      }

      const pincode = lead.pincode || extractPincode(lead.address) || '';
      const accountNo = lead.account_no || lead.customer_identifier || '';
      const serviceEnd = formatDateOnly(lead.service_end_date);
      const leadStatus = attemptsCount > 0 ? 'Attempted' : (lead.is_closed ? 'Attempted' : 'Pending');

      reportRows.push({
        sno: idx + 1,
        lead_id: lead.lead_id,
        subs_del_no: lead.subs_del_no || '-',
        mobile: formatMobileNumber(lead.mobile),
        customer_name: lead.customer_name || '',
        product_name: lead.product_name || 'Airtel IP TV',
        address: lead.address || '',
        pincode,
        service_end: serviceEnd,
        account_no: accountNo,
        zone: lead.zone || '',
        town_flag: lead.town_flag || '',
        status: leadStatus,
        attempts_count: attemptsCount,
        connected_attempts_count: connectedCount,
        first_call_time: firstCallTime ? formatDateTime(firstCallTime) : '',
        last_call_time: lastCallTime ? formatDateTime(lastCallTime) : '',
        attempt_1_disposition: attemptDispositions[0] || '',
        attempt_2_disposition: attemptDispositions[1] || '',
        attempt_3_disposition: attemptDispositions[2] || '',
        attempt_4_disposition: attemptDispositions[3] || '',
        attempt_5_disposition: attemptDispositions[4] || '',
        attempt_6_disposition: attemptDispositions[5] || '',
        attempt_7_disposition: attemptDispositions[6] || '',
        attempt_8_disposition: attemptDispositions[7] || '',
        final_disposition: finalDisposition ? matchCanonicalDisposition(finalDisposition) : '',
        conclusion_date: conclusionDate ? formatDateTime(conclusionDate) : (lastCallTime ? formatDateTime(lastCallTime) : ''),
        recording: lastRecordingUrl || '',
        transcript: fullTranscript || '',
      });
    }

    return reportRows;
  }

  /**
   * Get disposition breakdown for a campaign
   */
  async getCampaignDispositions(campaignId: string): Promise<{
    expected: string[];
    dispositions: { name: string; count: number; percentage: number }[];
    totalCalls: number;
    totalUniqueContacts?: number;
  }> {
    const campaign = await this.getCampaign(campaignId);
    if (!campaign) {
      throw new Error(`Campaign not found: ${campaignId}`);
    }

    const isRealEstate = campaign.pipeline === 'real_estate';

    // Query latest call outcome for each UNIQUE contact called in this campaign
    const query = `
      SELECT DISTINCT ON (COALESCE(c.re_lead_id::text, c.customer_id::text, rl.phone, cu.phone, c.id::text))
        COALESCE(c.re_lead_id::text, c.customer_id::text, rl.phone, cu.phone, c.id::text) as contact_ref,
        COALESCE(
          NULLIF(TRIM(ro.final_disposition), ''),
          NULLIF(TRIM(co.final_disposition), ''),
          NULLIF(TRIM(c.call_status), ''),
          NULLIF(TRIM(rl.current_disposition), ''),
          NULLIF(TRIM(cu.current_disposition), ''),
          NULLIF(TRIM(c.status), '')
        ) as raw_disposition,
        c.duration_seconds,
        c.call_status,
        c.status,
        ro.agent_summary as agent_summary
      FROM calls c
      LEFT JOIN call_outcomes co ON c.id = co.call_id
      LEFT JOIN real_estate_outcomes ro ON c.id = ro.call_id
      LEFT JOIN real_estate_leads rl ON c.re_lead_id = rl.id
      LEFT JOIN customers cu ON c.customer_id = cu.id
      WHERE c.campaign_id = $1
         OR (c.campaign_id IS NULL AND (rl.campaign_id = $1 OR cu.campaign_id = $1))
      ORDER BY COALESCE(c.re_lead_id::text, c.customer_id::text, rl.phone, cu.phone, c.id::text), c.created_at DESC
    `;

    const res = await pool.query(query, [campaignId]);
    const totalUniqueContacts = res.rows.length;

    // Also get total calls count
    const totalCallsRes = await pool.query(
      `SELECT COUNT(*)::int as total FROM calls c
       LEFT JOIN real_estate_leads rl ON c.re_lead_id = rl.id
       LEFT JOIN customers cu ON c.customer_id = cu.id
       WHERE c.campaign_id = $1 OR (c.campaign_id IS NULL AND (rl.campaign_id = $1 OR cu.campaign_id = $1))`,
      [campaignId]
    );
    const totalCalls = totalCallsRes.rows[0]?.total || totalUniqueContacts;

    const targetList = isRealEstate ? REAL_ESTATE_CANONICAL_DISPOSITIONS : CANONICAL_DISPOSITIONS;
    const matcher = isRealEstate ? matchRealEstateDisposition : matchCanonicalDisposition;

    const expected: string[] = Array.isArray(campaign.expected_dispositions) && campaign.expected_dispositions.length > 0
      ? campaign.expected_dispositions.map((e) => matcher(e))
      : [...targetList];

    const dispMap = new Map<string, number>();

    // Seed all target canonical dispositions with 0
    targetList.forEach((d) => dispMap.set(d, 0));

    // Fill with latest disposition of each unique contact using full context
    res.rows.forEach((row) => {
      const canonicalName = isRealEstate
        ? matchRealEstateDisposition(
            row.raw_disposition,
            row.duration_seconds,
            row.call_status || row.status,
            null,
            row.agent_summary
          )
        : matchCanonicalDisposition(
            row.raw_disposition,
            row.duration_seconds,
            row.call_status || row.status
          );
      dispMap.set(canonicalName, (dispMap.get(canonicalName) || 0) + 1);
    });

    const dispositions = Array.from(dispMap.entries())
      .map(([name, count]) => ({
        name,
        count,
        percentage: totalUniqueContacts > 0 ? Math.round((count / totalUniqueContacts) * 100) : 0,
      }))
      .sort((a, b) => {
        if (b.count !== a.count) return b.count - a.count;
        return a.name.localeCompare(b.name);
      });

    return {
      expected,
      dispositions,
      totalCalls,
      totalUniqueContacts,
    };
  }
}

export const campaignService = new CampaignService();