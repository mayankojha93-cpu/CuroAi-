import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { query } from '../db/index.js';

export type ProviderName = 'openrouter' | 'sarvam' | 'soniox' | 'exotel';
export type AlertSeverity = 'critical' | 'warning';

export interface ProviderAlert {
  provider: ProviderName;
  severity: AlertSeverity;
  code: string;
  message: string;
  autoPausedCount: number;
  detectedAt: string;
  lastSeenAt: string;
}

const PROVIDER_LABELS: Record<ProviderName, string> = {
  openrouter: 'OpenRouter',
  sarvam: 'Sarvam',
  soniox: 'Soniox',
  exotel: 'Exotel',
};

function sanitizeAlertMessage(
  provider: ProviderName,
  severity: AlertSeverity,
  code: string,
  rawMessage: string
): string {
  const label = PROVIDER_LABELS[provider] || provider;
  const combined = `${code} ${rawMessage}`.toLowerCase();
  if (severity === 'warning' || combined.includes('low')) {
    return `${label} credits are running low. Please top up credits.`;
  }
  if (/(401|unauthoriz|invalid.*key|invalid.*sid|auth)/.test(combined)) {
    return `${label} API authentication issue detected. Please check API credentials.`;
  }
  if (/(402|403|limit|credit|balance|quota|exhaust|insufficient|exceeded|payment)/.test(combined)) {
    return `${label} API credit or limit reached. Please check provider credits.`;
  }
  return `${label} API alert detected. Please check provider status.`;
}

class ProviderAlertService {
  private alerts = new Map<ProviderName, ProviderAlert>();

  getAlerts(): ProviderAlert[] {
    return Array.from(this.alerts.values()).sort((a, b) =>
      a.severity === b.severity ? b.lastSeenAt.localeCompare(b.lastSeenAt) : a.severity === 'critical' ? -1 : 1
    );
  }

  dismissAlert(provider: ProviderName): ProviderAlert[] {
    const existing = this.alerts.get(provider);
    if (existing && existing.severity === 'critical') {
      // Critical credit/limit alerts stay pinned until recharged/fixed and verified via recheck
      return this.getAlerts();
    }
    this.alerts.delete(provider);
    return this.getAlerts();
  }

  async reportAlert(params: {
    provider: ProviderName;
    severity?: AlertSeverity;
    code: string;
    message: string;
    autoPause?: boolean;
  }): Promise<ProviderAlert> {
    const nowIso = new Date().toISOString();
    const severity: AlertSeverity = params.severity || 'critical';
    const existing = this.alerts.get(params.provider);

    let autoPausedCount = existing?.autoPausedCount || 0;
    const shouldAutoPause =
      params.autoPause !== false &&
      severity === 'critical' &&
      (!existing || existing.severity !== 'critical');

    if (shouldAutoPause) {
      try {
        const res = await query(
          `UPDATE campaigns
           SET status = 'PAUSED', updated_at = NOW()
           WHERE status = 'RUNNING'
           RETURNING id, name`
        );
        autoPausedCount = res.rowCount || 0;
        if (autoPausedCount > 0) {
          logger.error(
            { provider: params.provider, autoPausedCount, campaigns: res.rows.map((r) => r.name) },
            '🛑 Auto-paused running campaigns due to provider API credit/limit error'
          );
        }
      } catch (err: any) {
        logger.error({ err: err?.message }, 'Failed to auto-pause campaigns on provider alert');
      }
    }

    const publicMessage = sanitizeAlertMessage(params.provider, severity, params.code, params.message);

    const alert: ProviderAlert = {
      provider: params.provider,
      severity,
      code: params.code,
      message: publicMessage,
      autoPausedCount,
      detectedAt: existing?.detectedAt || nowIso,
      lastSeenAt: nowIso,
    };

    this.alerts.set(params.provider, alert);
    logger.warn({ alert, rawMessage: params.message }, `🚨 Provider alert active: [${params.provider}] ${params.message}`);
    return alert;
  }

  async checkOpenRouterKeyUsage(): Promise<void> {
    const apiKey = env.OPENROUTER_API_KEY;
    if (!apiKey) return;

    try {
      const controller = new AbortController();
      const timeoutId = setTimeout(() => controller.abort(), 5000);
      const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
        headers: { Authorization: `Bearer ${apiKey}` },
        signal: controller.signal,
      });
      clearTimeout(timeoutId);

      if (res.status === 401 || res.status === 403) {
        await this.reportAlert({
          provider: 'openrouter',
          severity: 'critical',
          code: `HTTP_${res.status}`,
          message: 'OpenRouter API key is invalid or unauthorized.',
          autoPause: true,
        });
        return;
      }

      if (!res.ok) return;
      const body: any = await res.json();
      const data = body?.data;
      if (!data) return;

      const limit = typeof data.limit === 'number' ? data.limit : null;
      const remaining = typeof data.limit_remaining === 'number' ? data.limit_remaining : null;

      if (limit !== null && remaining !== null) {
        if (remaining <= 0) {
          await this.reportAlert({
            provider: 'openrouter',
            severity: 'critical',
            code: 'KEY_LIMIT_EXCEEDED',
            message: 'OpenRouter API key limit exceeded. Please top up or update credits.',
            autoPause: true,
          });
          return;
        }
        if (limit > 0 && remaining / limit <= 0.1) {
          await this.reportAlert({
            provider: 'openrouter',
            severity: 'warning',
            code: 'KEY_LIMIT_LOW',
            message: 'OpenRouter credits are running low. Please top up credits.',
            autoPause: false,
          });
          return;
        }
      }

      // Also check OpenRouter account/workspace credit balance (`total_credits - total_usage`)
      try {
        const creditsController = new AbortController();
        const creditsTimeout = setTimeout(() => creditsController.abort(), 5000);
        const creditsRes = await fetch('https://openrouter.ai/api/v1/credits', {
          headers: { Authorization: `Bearer ${apiKey}` },
          signal: creditsController.signal,
        });
        clearTimeout(creditsTimeout);
        if (creditsRes.ok) {
          const creditsBody: any = await creditsRes.json();
          const cData = creditsBody?.data;
          const totalCredits = typeof cData?.total_credits === 'number' ? cData.total_credits : null;
          const totalUsage = typeof cData?.total_usage === 'number' ? cData.total_usage : null;
          if (totalCredits !== null && totalUsage !== null) {
            const walletRemaining = totalCredits - totalUsage;
            if (walletRemaining <= 0.01) {
              await this.reportAlert({
                provider: 'openrouter',
                severity: 'critical',
                code: 'ACCOUNT_CREDITS_EXHAUSTED',
                message: 'OpenRouter account credits exhausted. Please add more credits.',
                autoPause: true,
              });
              return;
            }
            if (totalCredits > 0 && walletRemaining / totalCredits <= 0.05 && walletRemaining <= 1.0) {
              await this.reportAlert({
                provider: 'openrouter',
                severity: 'warning',
                code: 'ACCOUNT_CREDITS_LOW',
                message: 'OpenRouter account credits are running low. Please add more credits.',
                autoPause: false,
              });
              return;
            }
          }
        }
      } catch (creditsErr: any) {
        logger.debug({ err: creditsErr?.message }, 'OpenRouter /credits check skipped');
      }

      // Healthy -> clear any previous openrouter alert
      if (this.alerts.has('openrouter')) {
        this.alerts.delete('openrouter');
        logger.info('✅ OpenRouter API key & credits check healthy; cleared previous alert');
      }
    } catch (err: any) {
      logger.debug({ err: err?.message }, 'OpenRouter key usage check skipped/failed');
    }
  }

  async recheckAll(): Promise<ProviderAlert[]> {
    // Allow explicit manual re-check to clear non-OpenRouter alerts (which will re-trigger if still failing)
    for (const p of ['sarvam', 'soniox', 'exotel'] as ProviderName[]) {
      this.alerts.delete(p);
    }
    await this.checkOpenRouterKeyUsage();
    return this.getAlerts();
  }
}

export const providerAlertService = new ProviderAlertService();
