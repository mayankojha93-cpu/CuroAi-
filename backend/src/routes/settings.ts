import { Router, Request, Response, NextFunction } from 'express';
import jwt from 'jsonwebtoken';
import { z } from 'zod';
import { env } from '../config/env.js';
import { validateRequest } from '../middleware/validate.js';
import { ALLOWED_TTS_PROVIDERS, settingsService } from '../services/settingsService.js';

export const settingsRouter = Router();

function requireSettingsUnlock(req: Request, res: Response, next: NextFunction): void {
  const token = String(req.headers['x-settings-token'] || '').trim();
  if (!token) {
    res.status(403).json({ error: 'Settings locked. Password verification required.', code: 'SETTINGS_LOCKED' });
    return;
  }
  try {
    const decoded = jwt.verify(token, env.JWT_SECRET) as { scope?: string };
    if (decoded?.scope !== 'settings:unlock') {
      res.status(403).json({ error: 'Invalid settings token.', code: 'SETTINGS_LOCKED' });
      return;
    }
    next();
  } catch {
    res.status(403).json({ error: 'Settings session expired. Please enter password again.', code: 'SETTINGS_LOCKED' });
  }
}

const verifyPasswordSchema = {
  body: z.object({
    password: z.string().min(1, 'Password is required'),
  }),
};

settingsRouter.post(
  '/api/settings/verify-password',
  validateRequest(verifyPasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const valid = await settingsService.verifySettingsPassword(req.body.password);
      if (!valid) {
        res.status(403).json({ error: 'Incorrect password' });
        return;
      }
      const settingsToken = jwt.sign(
        { scope: 'settings:unlock', userId: req.user?.id },
        env.JWT_SECRET,
        { expiresIn: '30m' }
      );
      res.json({ success: true, settingsToken });
    } catch (err) {
      next(err);
    }
  }
);

settingsRouter.get('/api/settings', requireSettingsUnlock, async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const settings = await settingsService.getSettings();
    res.json(settings);
  } catch (err) {
    next(err);
  }
});

const updateSettingsSchema = {
  body: z.object({
    tts_provider: z.enum(ALLOWED_TTS_PROVIDERS),
  }),
};

settingsRouter.put(
  '/api/settings',
  requireSettingsUnlock,
  validateRequest(updateSettingsSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const tts_provider = await settingsService.setTtsProvider(req.body.tts_provider);
      res.json({ success: true, tts_provider });
    } catch (err) {
      next(err);
    }
  }
);

const changePasswordSchema = {
  body: z.object({
    currentPassword: z.string().min(1, 'Current password is required'),
    newPassword: z.string().min(4, 'New password must be at least 4 characters'),
  }),
};

settingsRouter.put(
  '/api/settings/password',
  requireSettingsUnlock,
  validateRequest(changePasswordSchema),
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const updated = await settingsService.changeSettingsPassword(
        req.body.currentPassword,
        req.body.newPassword
      );
      if (!updated) {
        res.status(403).json({ error: 'Current password is incorrect' });
        return;
      }
      res.json({ success: true });
    } catch (err) {
      next(err);
    }
  }
);

settingsRouter.get(
  '/api/settings/usage-stats',
  requireSettingsUnlock,
  async (req: Request, res: Response, next: NextFunction) => {
    try {
      const rawGran = req.query.granularity;
      const granularity = rawGran === 'day' ? 'day' : rawGran === 'campaign' ? 'campaign' : 'month';
      const rawMonth = typeof req.query.month === 'string' ? req.query.month.trim() : undefined;
      const month = rawMonth && /^\d{4}-\d{2}$/.test(rawMonth) ? rawMonth : undefined;
      const rawCampaignId = typeof req.query.campaignId === 'string' ? req.query.campaignId.trim() : undefined;
      const campaignId =
        rawCampaignId && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(rawCampaignId)
          ? rawCampaignId
          : undefined;
      const stats = await settingsService.getRealEstateUsageStats(granularity, month, campaignId);
      res.json(stats);
    } catch (err) {
      next(err);
    }
  }
);
