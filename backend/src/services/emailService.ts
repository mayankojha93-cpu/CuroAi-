import { env } from '../config/env.js';
import { logger } from '../config/logger.js';

export interface DemoRequestEmailPayload {
  requestId: number;
  name: string;
  email: string;
  company?: string;
  workflow?: string;
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Send landing page "Book a Demo" submission to the configured inbox via Resend.
 */
export async function sendDemoRequestEmail(payload: DemoRequestEmailPayload): Promise<void> {
  if (!env.RESEND_API_KEY) {
    throw new Error('RESEND_API_KEY is not configured');
  }

  const companyLine = payload.company?.trim() ? payload.company.trim() : 'Not provided';
  const workflowLine = payload.workflow?.trim() ? payload.workflow.trim() : 'Not provided';
  const safeName = payload.name.replace(/[\r\n]+/g, ' ').trim();
  const safeCompany = payload.company ? payload.company.replace(/[\r\n]+/g, ' ').trim() : '';
  const subject = `New Demo Request: ${safeName}${safeCompany ? ` (${safeCompany})` : ''}`;

  const textBody = [
    'New demo request from Curo AI landing page',
    '------------------------------------------',
    `Request ID: #${payload.requestId}`,
    `Name:       ${payload.name}`,
    `Work Email: ${payload.email}`,
    `Company:    ${companyLine}`,
    `Workflow:   ${workflowLine}`,
    `Submitted:  ${new Date().toISOString()}`,
  ].join('\n');

  const htmlBody = `
    <div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; max-width: 560px; margin: 0 auto; padding: 24px; background: #111018; color: #f1eff7; border-radius: 12px; border: 1px solid #2a2838;">
      <div style="font-size: 11px; letter-spacing: 0.18em; text-transform: uppercase; color: #ff6a13; font-weight: 700;">
        [ NEW DEMO REQUEST ]
      </div>
      <h2 style="margin: 8px 0 18px; font-size: 20px; color: #ffffff;">
        ${escapeHtml(payload.name)} wants to book a demo
      </h2>
      <table style="width: 100%; border-collapse: collapse; font-size: 14px;">
        <tr>
          <td style="padding: 8px 0; color: #8f8da3; width: 120px;">Name</td>
          <td style="padding: 8px 0; color: #f1eff7; font-weight: 600;">${escapeHtml(payload.name)}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #8f8da3;">Work Email</td>
          <td style="padding: 8px 0;"><a href="mailto:${escapeHtml(payload.email)}" style="color: #ff6a13; text-decoration: none;">${escapeHtml(payload.email)}</a></td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #8f8da3;">Company</td>
          <td style="padding: 8px 0; color: #f1eff7;">${escapeHtml(companyLine)}</td>
        </tr>
        <tr>
          <td style="padding: 8px 0; color: #8f8da3; vertical-align: top;">Workflow</td>
          <td style="padding: 8px 0; color: #f1eff7;">${escapeHtml(workflowLine)}</td>
        </tr>
      </table>
      <div style="margin-top: 20px; padding-top: 14px; border-top: 1px solid #2a2838; font-size: 12px; color: #8f8da3;">
        Request #${payload.requestId} &middot; Reply directly to this email to reach ${escapeHtml(payload.name)}.
      </div>
    </div>
  `;

  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    signal: AbortSignal.timeout(10000),
    headers: {
      Authorization: `Bearer ${env.RESEND_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      from: env.CONTACT_FROM_EMAIL,
      to: [env.CONTACT_TO_EMAIL],
      reply_to: payload.email,
      subject,
      text: textBody,
      html: htmlBody,
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    logger.error({ status: response.status, body: errText }, 'Resend API request failed');
    throw new Error(`Resend API error (${response.status}): ${errText}`);
  }
}
