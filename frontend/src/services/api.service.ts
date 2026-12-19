import type { CampaignSummary, CallRecord, Customer, CustomerCreateInput, SystemHealth, CampaignItem } from '../types';
import { getStoredAuthToken } from '../context/AuthContext';

const API_BASE = '';

/**
 * Custom fetch wrapper that automatically appends Authorization Bearer token
 */
async function authFetch(input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> {
  const token = getStoredAuthToken();
  const headers = new Headers(init.headers || {});
  if (token && !headers.has('Authorization')) {
    headers.set('Authorization', `Bearer ${token}`);
  }

  const res = await fetch(input, { ...init, headers, cache: 'no-store' });
  if (res.status === 401) {
    localStorage.removeItem('curo_auth_token');
    localStorage.removeItem('curo_auth_user');
    window.dispatchEvent(new Event('auth:unauthorized'));
  }
  return res;
}

/**
 * Checks system and database connectivity health (public)
 */
export async function fetchHealth(): Promise<SystemHealth> {
  const res = await fetch(`${API_BASE}/api/health`, { cache: 'no-store' });
  if (!res.ok) throw new Error(`Health check failed: ${res.statusText}`);
  return res.json();
}

/**
 * Fetches the audited Airtel IP TV Campaign Summary (MIS)
 */
export async function fetchCampaignSummary(): Promise<CampaignSummary> {
  const res = await authFetch(`${API_BASE}/api/campaign/summary`);
  if (!res.ok) throw new Error(`Failed to fetch campaign summary: ${res.statusText}`);
  const data = await res.json();
  return data.summary;
}

/**
 * Fetches recent call history with latency and recording details
 */
export async function fetchRecentCalls(): Promise<CallRecord[]> {
  const res = await authFetch(`${API_BASE}/api/calls`);
  if (!res.ok) throw new Error(`Failed to fetch calls: ${res.statusText}`);
  const data = await res.json();
  return data.calls || [];
}

/**
 * Fetches full details and turn-by-turn transcript for a specific call
 */
export async function fetchCallDetail(callId: string): Promise<CallRecord> {
  const res = await authFetch(`${API_BASE}/api/calls/${callId}`);
  if (!res.ok) throw new Error(`Failed to fetch call details: ${res.statusText}`);
  const data = await res.json();
  return data.call;
}

/**
 * Fetches customer leads with attempts and disposition status
 */
export async function fetchCustomers(): Promise<Customer[]> {
  const res = await authFetch(`${API_BASE}/api/customers`);
  if (!res.ok) throw new Error(`Failed to fetch customers: ${res.statusText}`);
  const data = await res.json();
  return data.customers || [];
}

/**
 * Fetches pending leads eligible for retry under the 3-hour cooldown rule
 */
export async function fetchPendingRetries(): Promise<Customer[]> {
  const res = await authFetch(`${API_BASE}/api/retries/pending`);
  if (!res.ok) throw new Error(`Failed to fetch pending retries: ${res.statusText}`);
  const data = await res.json();
  return data.pending || [];
}

/**
 * Triggers outbound SIP call dispatched to agent Priya
 */
export async function initiateCall(customerId: string): Promise<{ id: string; status: string; roomName: string }> {
  const res = await authFetch(`${API_BASE}/api/calls`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customerId }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to initiate call: ${res.statusText}`);
  }
  const data = await res.json();
  return data.call;
}

/**
 * Imports campaign leads batch
 */
export async function importLeads(leads: Partial<CustomerCreateInput>[]): Promise<{ count: number }> {
  const res = await authFetch(`${API_BASE}/api/leads/import`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ leads }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to import leads: ${res.statusText}`);
  }
  return res.json();
}

export interface TestCallInput {
  phone: string;
  name?: string;
  customer_name?: string;
  company_name?: string;
  script?: string;
  language?: string;
  voice_pipeline?: string;
  tts_provider?: string;
  address?: string;
  property_location?: string;
  category?: string;
  account_no?: string;
  subs_del_no?: string;
  service_end_date?: string;
  r_date?: string;
  caller_id?: string;
}

export async function fetchTestCallerIds(): Promise<{ callerIds: string[]; defaultCallerId: string }> {
  const res = await authFetch(`${API_BASE}/api/calls/caller-ids`);
  if (!res.ok) {
    return { callerIds: [], defaultCallerId: '' };
  }
  return res.json();
}

/**
 * Initiates customized developer test call with AI agent dispatch
 */
export async function initiateTestCall(payload: TestCallInput): Promise<{
  success: boolean;
  message: string;
  call: {
    id: string;
    customerId: string;
    status: string;
    roomName: string;
    phone: string;
    customerName: string;
    companyName?: string;
    script?: string;
    voicePipeline?: string;
    language?: string;
    accountNo?: string;
    subsDelNo?: string;
    serviceEndDate?: string;
    createdAt: string;
  };
}> {
  const res = await authFetch(`${API_BASE}/api/calls/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to initiate test call: ${res.statusText}`);
  }
  return res.json();
}

/**
 * Fetches test call history from PostgreSQL
 */
export async function fetchTestCallHistory(): Promise<CallRecord[]> {
  try {
    const res = await authFetch(`${API_BASE}/api/calls/test-history`);
    if (!res.ok) {
      const fallbackRes = await authFetch(`${API_BASE}/api/calls`);
      const fallbackData = await fallbackRes.json();
      return fallbackData.calls || [];
    }
    const data = await res.json();
    return data.calls || [];
  } catch {
    return [];
  }
}

/**
 * Fetches campaigns from PostgreSQL with optional status and search filters
 */
export async function fetchCampaigns(status?: string, search?: string): Promise<CampaignItem[]> {
  const params = new URLSearchParams();
  if (status && status !== 'ALL' && status !== 'All campaigns') params.set('status', status);
  if (search && search.trim()) params.set('search', search.trim());
  const queryString = params.toString() ? `?${params.toString()}` : '';
  const res = await authFetch(`${API_BASE}/api/campaigns${queryString}`);
  if (!res.ok) throw new Error(`Failed to fetch campaigns: ${res.statusText}`);
  const data = await res.json();
  return data.campaigns || [];
}

/**
 * Updates campaign status between Running, Paused, Completed, Stopped
 */
export async function updateCampaignStatus(id: string, status: string): Promise<CampaignItem> {
  const res = await authFetch(`${API_BASE}/api/campaigns/${id}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to update campaign status: ${res.statusText}`);
  }
  const data = await res.json();
  return data.campaign;
}

/**
 * Updates campaign retry settings (attempts and delay)
 */
export async function updateCampaignRetry(
  id: string,
  retryAttempts: number,
  retryDelayMinutes?: number
): Promise<{ campaign: CampaignItem; eligibleForRetryCount: number }> {
  const res = await authFetch(`${API_BASE}/api/campaigns/${id}/retry`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      retry_attempts: retryAttempts,
      retry_delay_minutes: retryDelayMinutes,
    }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to update retry settings: ${res.statusText}`);
  }
  return await res.json();
}

/**
 * Creates a new campaign
 */
export async function createCampaign(data: Partial<CampaignItem>): Promise<CampaignItem> {
  const res = await authFetch(`${API_BASE}/api/campaigns`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to create campaign: ${res.statusText}`);
  }
  const result = await res.json();
  return result.campaign;
}

/**
 * Deletes a voice campaign and unlinks associated records
 */
export async function deleteCampaign(id: string): Promise<boolean> {
  const res = await authFetch(`${API_BASE}/api/campaigns/${id}`, {
    method: 'DELETE',
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to delete campaign: ${res.statusText}`);
  }
  return true;
}

/**
 * Fetches a single campaign by ID
 */
export async function fetchCampaignById(campaignId: string): Promise<CampaignItem | null> {
  try {
    const res = await authFetch(`${API_BASE}/api/campaigns/${campaignId}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.campaign || null;
  } catch {
    return null;
  }
}

/**
 * Fetches call records for a specific campaign
 */
export async function fetchCampaignCalls(campaignId: string): Promise<CallRecord[]> {
  const res = await authFetch(`${API_BASE}/api/campaigns/${campaignId}/calls`);
  if (!res.ok) return [];
  const data = await res.json();
  return data.calls || [];
}

/**
 * Fetches billing balance (credits)
 */
export async function fetchBillingBalance(): Promise<{ available_credits: number; currency: string }> {
  const res = await authFetch(`${API_BASE}/api/billing/balance`);
  if (!res.ok) {
    return { available_credits: 21874, currency: 'credits' };
  }
  return res.json();
}

export async function verifySettingsPassword(password: string): Promise<{ settingsToken: string }> {
  const res = await authFetch(`${API_BASE}/api/settings/verify-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || 'Incorrect password');
  }
  return res.json();
}

export async function fetchSettings(settingsToken: string): Promise<{ tts_provider: string }> {
  const res = await authFetch(`${API_BASE}/api/settings`, {
    headers: { 'x-settings-token': settingsToken },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(err.error || 'Failed to load settings') as Error & { code?: string };
    error.code = err.code || (res.status === 401 || res.status === 403 ? 'SETTINGS_LOCKED' : undefined);
    throw error;
  }
  return res.json();
}

export interface SettingsUsageStats {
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
}

export async function fetchSettingsUsageStats(
  settingsToken: string,
  granularity: 'day' | 'month' | 'campaign' = 'month',
  month?: string,
  campaignId?: string
): Promise<SettingsUsageStats> {
  const params = new URLSearchParams({ granularity });
  if (granularity === 'day' && month) {
    params.set('month', month);
  }
  if (campaignId) {
    params.set('campaignId', campaignId);
  }
  const res = await authFetch(`${API_BASE}/api/settings/usage-stats?${params.toString()}`, {
    headers: { 'x-settings-token': settingsToken },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(err.error || 'Failed to load usage stats') as Error & { code?: string };
    error.code = err.code || (res.status === 401 || res.status === 403 ? 'SETTINGS_LOCKED' : undefined);
    throw error;
  }
  return res.json();
}

export async function updateSettings(
  payload: { tts_provider: string },
  settingsToken: string
): Promise<{ tts_provider: string }> {
  const res = await authFetch(`${API_BASE}/api/settings`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'x-settings-token': settingsToken,
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(err.error || `Failed to save settings: ${res.statusText}`) as Error & { code?: string };
    error.code = err.code || (res.status === 401 || res.status === 403 ? 'SETTINGS_LOCKED' : undefined);
    throw error;
  }
  return res.json();
}

export async function changeSettingsPassword(
  currentPassword: string,
  newPassword: string,
  settingsToken: string
): Promise<{ success: boolean }> {
  const res = await authFetch(`${API_BASE}/api/settings/password`, {
    method: 'PUT',
    headers: {
      'Content-Type': 'application/json',
      'x-settings-token': settingsToken,
    },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    const error = new Error(err.error || 'Failed to update password') as Error & { code?: string };
    error.code = err.code || (err.code === 'SETTINGS_LOCKED' ? 'SETTINGS_LOCKED' : undefined);
    throw error;
  }
  return res.json();
}

/**
 * Adds credits to billing balance (+1000, +5000, +10000)
 */
export async function addBillingCredits(amount: number): Promise<{ success: boolean; available_credits: number }> {
  const res = await authFetch(`${API_BASE}/api/billing/add-credits`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ amount }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to add credits: ${res.statusText}`);
  }
  return res.json();
}

/**
 * Starts campaign outbound calling dispatch according to rate limits
 */
export async function startCampaignCalls(campaignId: string): Promise<{
  success: boolean;
  message: string;
  campaign: CampaignItem;
  dispatchedCount: number;
}> {
  const res = await authFetch(`${API_BASE}/api/campaigns/${campaignId}/start`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to start campaign: ${res.statusText}`);
  }
  return res.json();
}

/**
 * Uploads audience contacts CSV/array to an existing campaign
 */
export async function uploadCampaignContacts(
  campaignId: string,
  contacts: (string | any)[]
): Promise<{
  success: boolean;
  message: string;
  campaign: CampaignItem;
  addedCount: number;
  duplicatesCount: number;
  invalidCount: number;
}> {
  const res = await authFetch(`${API_BASE}/api/campaigns/${campaignId}/contacts`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ contacts }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to upload contacts: ${res.statusText}`);
  }
  return res.json();
}

export interface DispositionBreakdownItem {
  name: string;
  count: number;
  percentage: number;
}

/**
 * Fetches call disposition breakdown for a campaign
 */
export async function fetchCampaignDispositions(campaignId: string): Promise<{
  expected: string[];
  dispositions: DispositionBreakdownItem[];
  totalCalls: number;
}> {
  const res = await authFetch(`${API_BASE}/api/campaigns/${campaignId}/dispositions`);
  if (!res.ok) {
    return { expected: [], dispositions: [], totalCalls: 0 };
  }
  const data = await res.json();
  return {
    expected: data.expected || [],
    dispositions: data.dispositions || [],
    totalCalls: data.totalCalls || 0,
  };
}

export interface CampaignContactRecord {
  contact_id: string;
  contact_name: string;
  contact_phone: string;
  contact_ref?: string;
  language?: string;
  attempts: number;
  max_attempts?: number;
  current_disposition?: string;
  contact_created_at: string;
  last_call_id?: string;
  call_status?: string;
  duration_seconds?: number;
  last_called_at?: string;
  recording_url?: string;
  final_disposition?: string;
  call_outcome?: string;
}

export interface CampaignAttemptStats {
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
}

/**
 * Fetches paginated target audience contacts + SQL-aggregated attempt stats for a campaign
 */
export async function fetchCampaignContactsPage(
  campaignId: string,
  options?: { limit?: number; offset?: number; search?: string }
): Promise<{ contacts: CampaignContactRecord[]; total: number; attemptStats?: CampaignAttemptStats }> {
  const qs = new URLSearchParams();
  if (options?.limit !== undefined) qs.set('limit', String(options.limit));
  if (options?.offset !== undefined) qs.set('offset', String(options.offset));
  if (options?.search?.trim()) qs.set('search', options.search.trim());
  const suffix = qs.toString() ? `?${qs.toString()}` : '';
  const res = await authFetch(`${API_BASE}/api/campaigns/${campaignId}/contacts${suffix}`);
  if (!res.ok) {
    throw new Error(`Failed to fetch campaign contacts: ${res.statusText}`);
  }
  const data = await res.json();
  return {
    contacts: data.contacts || [],
    total: typeof data.total === 'number' ? data.total : (data.contacts?.length || 0),
    attemptStats: data.attemptStats,
  };
}

/**
 * Fetches target audience contacts for a campaign
 */
export async function fetchCampaignContacts(campaignId: string): Promise<CampaignContactRecord[]> {
  const page = await fetchCampaignContactsPage(campaignId);
  return page.contacts;
}

export interface AirtelCampaignReportRow {
  sno: number;
  lead_id: string;
  subs_del_no: string;
  mobile: string;
  customer_name: string;
  product_name: string;
  address: string;
  pincode?: string;
  service_end?: string;
  account_no?: string;
  zone?: string;
  town_flag?: string;
  status: string;
  attempts_count: number;
  connected_attempts_count: number;
  first_call_time?: string;
  last_call_time: string;
  attempt_1_disposition: string;
  attempt_2_disposition: string;
  attempt_3_disposition: string;
  attempt_4_disposition: string;
  attempt_5_disposition: string;
  attempt_6_disposition: string;
  attempt_7_disposition: string;
  attempt_8_disposition: string;
  final_disposition: string;
  conclusion_date: string;
  recording: string;
  transcript?: string;
}

export interface RealEstateCampaignReportRow {
  sno: number;
  lead_id: string;
  customer_name: string;
  mobile: string;
  address: string;
  category?: string;
  intent?: string;
  society?: string;
  unit_number?: string;
  floor_number?: string;
  bhk_config?: string;
  approx_area_sqft?: string;
  furnishing_status?: string;
  expected_price?: string;
  status: string;
  attempts_count: number;
  connected_attempts_count: number;
  first_call_time?: string;
  last_call_time: string;
  attempt_1_disposition: string;
  attempt_2_disposition: string;
  attempt_3_disposition: string;
  attempt_4_disposition: string;
  attempt_5_disposition: string;
  attempt_6_disposition: string;
  attempt_7_disposition: string;
  attempt_8_disposition: string;
  final_disposition: string;
  conclusion_date: string;
  recording: string;
  agent_summary?: string;
  transcript?: string;
}

export type CampaignReportRow = AirtelCampaignReportRow | RealEstateCampaignReportRow;

/**
 * Fetches per-lead report data for a campaign (used for CSV download)
 */
export async function fetchCampaignReport(campaignId: string): Promise<CampaignReportRow[]> {
  const res = await authFetch(`${API_BASE}/api/campaigns/${campaignId}/report`);
  if (!res.ok) {
    throw new Error(`Failed to fetch campaign report: ${res.statusText}`);
  }
  const data = await res.json();
  return data.report || [];
}

/**
 * Real Estate Pipeline APIs (My Estate Finder)
 */
export async function fetchRealEstateLeads(status?: string): Promise<any[]> {
  const q = status ? `?status=${encodeURIComponent(status)}` : '';
  const res = await authFetch(`${API_BASE}/api/real-estate/leads${q}`);
  if (!res.ok) throw new Error(`Failed to fetch RE leads: ${res.statusText}`);
  const data = await res.json();
  return data.leads || [];
}

export async function fetchRealEstateProperties(category?: string, intent?: string): Promise<any[]> {
  const params = new URLSearchParams();
  if (category) params.set('category', category);
  if (intent) params.set('intent', intent);
  const qs = params.toString() ? `?${params.toString()}` : '';
  const res = await authFetch(`${API_BASE}/api/real-estate/properties${qs}`);
  if (!res.ok) throw new Error(`Failed to fetch properties: ${res.statusText}`);
  const data = await res.json();
  return data.properties || [];
}

export async function initiateRealEstateTestCall(input: {
  phone: string;
  owner_name?: string;
  name?: string;
  language?: string;
  notes?: string;
}): Promise<any> {
  const res = await authFetch(`${API_BASE}/api/real-estate/calls/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.error || `Failed to initiate RE test call: ${res.statusText}`);
  }
  return res.json();
}

export interface ProviderAlertItem {
  provider: 'openrouter' | 'sarvam' | 'soniox' | 'exotel';
  severity: 'critical' | 'warning';
  code: string;
  message: string;
  autoPausedCount: number;
  detectedAt: string;
  lastSeenAt: string;
}

export async function fetchProviderAlerts(): Promise<ProviderAlertItem[]> {
  try {
    const res = await authFetch(`${API_BASE}/api/system/provider-alerts`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data?.alerts) ? data.alerts : [];
  } catch {
    return [];
  }
}

export async function recheckProviderAlerts(): Promise<ProviderAlertItem[]> {
  const res = await authFetch(`${API_BASE}/api/system/provider-alerts/recheck`, {
    method: 'POST',
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.alerts) ? data.alerts : [];
}

export async function dismissProviderAlert(provider: ProviderAlertItem['provider']): Promise<ProviderAlertItem[]> {
  const res = await authFetch(`${API_BASE}/api/system/provider-alerts/${provider}`, {
    method: 'DELETE',
  });
  if (!res.ok) return [];
  const data = await res.json();
  return Array.isArray(data?.alerts) ? data.alerts : [];
}


