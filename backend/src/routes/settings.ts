import { Router, Request, Response, NextFunction } from 'express';
import { z } from 'zod';
import { validateRequest } from '../middleware/validate.js';
import { ALLOWED_TTS_PROVIDERS, settingsService } from '../services/settingsService.js';

export const settingsRouter = Router();

settingsRouter.get('/api/settings', async (_req: Request, res: Response, next: NextFunction) => {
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
