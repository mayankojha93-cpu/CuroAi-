import { Router, Request, Response, NextFunction } from 'express';
import { providerAlertService, type ProviderName } from '../services/providerAlertService.js';

export const systemRouter = Router();

const VALID_PROVIDERS = new Set<ProviderName>(['openrouter', 'sarvam', 'soniox', 'exotel']);

systemRouter.get('/api/system/provider-alerts', (_req: Request, res: Response) => {
  res.json({ alerts: providerAlertService.getAlerts() });
});

systemRouter.post('/api/system/provider-alerts/recheck', async (_req: Request, res: Response, next: NextFunction) => {
  try {
    const alerts = await providerAlertService.recheckAll();
    res.json({ alerts });
  } catch (err) {
    next(err);
  }
});

systemRouter.delete('/api/system/provider-alerts/:provider', (req: Request, res: Response) => {
  const provider = String(req.params.provider || '').toLowerCase() as ProviderName;
  if (!VALID_PROVIDERS.has(provider)) {
    return res.status(400).json({ error: 'Invalid provider name' });
  }
  const alerts = providerAlertService.dismissAlert(provider);
  return res.json({ alerts });
});
