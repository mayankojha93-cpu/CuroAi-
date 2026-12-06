import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { pool } from '../db/index.js';
import { logger } from '../config/logger.js';
import { sendDemoRequestEmail } from '../services/emailService.js';

export const contactRouter = Router();

const contactSchema = z.object({
  name: z.string().trim().min(1, 'Please enter your name').max(120, 'Name is too long'),
  email: z.string().trim().email('Please enter a valid work email').max(200, 'Email is too long'),
  company: z.string().trim().max(120, 'Company name is too long').optional().default(''),
  workflow: z.string().trim().max(500, 'Workflow description is too long').optional().default(''),
  // Honeypot field: real users leave this empty
  website: z.string().optional().default(''),
});

// Simple in-memory rate limit: max 5 submissions per IP per 15 minutes
const RATE_LIMIT_WINDOW_MS = 15 * 60 * 1000;
const RATE_LIMIT_MAX = 5;
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function isRateLimited(ip: string): boolean {
  const now = Date.now();
  const entry = rateLimitMap.get(ip);

  if (!entry || now > entry.resetAt) {
    if (rateLimitMap.size > 5000) {
      for (const [key, val] of rateLimitMap.entries()) {
        if (now > val.resetAt) rateLimitMap.delete(key);
      }
    }
    rateLimitMap.set(ip, { count: 1, resetAt: now + RATE_LIMIT_WINDOW_MS });
    return false;
  }

  if (entry.count >= RATE_LIMIT_MAX) {
    return true;
  }

  entry.count += 1;
  return false;
}

/**
 * POST /api/contact - Submit landing page demo request and email via Resend
 */
contactRouter.post('/api/contact', async (req: Request, res: Response) => {
  const clientIp =
    (req.headers['x-forwarded-for'] as string)?.split(',')[0]?.trim() ||
    req.ip ||
    'unknown';

  if (isRateLimited(clientIp)) {
    res.status(429).json({ error: 'Too many requests. Please try again in a few minutes.' });
    return;
  }

  const parsed = contactSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid form input' });
    return;
  }

  const { name, email, company, workflow, website } = parsed.data;

  // Silently accept honeypot bot submissions without saving or emailing
  if (website && website.trim().length > 0) {
    res.status(200).json({ success: true });
    return;
  }

  const userAgent = req.get('user-agent') || null;
  let requestId: number;

  try {
    const insertResult = await pool.query<{ id: number }>(
      `INSERT INTO demo_requests (name, email, company, workflow, source, ip_address, user_agent)
       VALUES ($1, $2, $3, $4, 'landing_contact', $5, $6)
       RETURNING id`,
      [name, email, company || null, workflow || null, clientIp, userAgent]
    );
    requestId = insertResult.rows[0].id;
  } catch (err) {
    logger.error({ err }, 'Failed to save demo request to database');
    res.status(500).json({ error: 'Unable to submit your request right now. Please try again.' });
    return;
  }

  try {
    await sendDemoRequestEmail({ requestId, name, email, company, workflow });
    await pool.query('UPDATE demo_requests SET email_sent = TRUE WHERE id = $1', [requestId]);
    logger.info({ requestId, email }, 'Demo request saved and emailed via Resend');
    res.status(201).json({ success: true, id: requestId });
  } catch (err: any) {
    const errMsg = err?.message || 'Failed to send email';
    await pool
      .query('UPDATE demo_requests SET email_error = $1 WHERE id = $2', [errMsg, requestId])
      .catch(() => {});
    logger.error({ err, requestId }, 'Demo request saved to DB but email delivery failed');
    res.status(502).json({ error: 'Request saved, but email notification failed. Please try again shortly.' });
  }
});
