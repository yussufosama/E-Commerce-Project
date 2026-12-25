import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { requireAuth, requireRole } from '../../middleware/auth.middleware.js';
import { createBostaClient, BostaError } from './bosta.client.js';
import * as service from './bosta.service.js';
import { createBostaSettingsStore, validateBostaKey } from '../../config/bosta.js';
import { fail, objectBody } from '../../utils/http-error.js';

export function bostaRoutes({ clientFactory = createBostaClient, settingsStore = createBostaSettingsStore() } = {}) {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));
  router.use(rateLimit({ windowMs: 60000, limit: 30, standardHeaders: 'draft-8', legacyHeaders: false }));
  router.get('/setup', (_req, res) => res.json({ keyConfigured: Boolean(process.env.BOSTA_API_KEY?.trim()),
    defaultPickupId: process.env.BOSTA_PICKUP_LOCATION_ID?.trim() || '',
    customerRateConfigured: Boolean(process.env.SHIPPING_FEE_PIASTRES?.trim()), canSaveKey: process.env.NODE_ENV !== 'production' }));
  router.put('/configuration', async (req, res) => {
    if (process.env.NODE_ENV === 'production') fail(409, 'Set BOSTA_API_KEY in your hosting provider secret settings.');
    if (!objectBody(req.body, ['apiKey'])) fail(400, 'Provide only a Bosta API key.');
    const apiKey = validateBostaKey(req.body.apiKey);
    const client = clientFactory({ apiKey });
    // Verify read access before replacing an existing working key; never book
    // a shipment as a connection test. No secret is returned in the response.
    const setup = await service.connection(client);
    await settingsStore.saveApiKey(apiKey);
    res.json({ keyConfigured: true, ...setup });
  });
  router.get('/orders', async (req, res) => res.json(await service.shippingOrders(req.query)));
  router.post('/connection', async (_req, res) => res.json(await service.connection(clientFactory())));
  router.get('/cities/:id/districts', async (req, res) => res.json({ districts: await service.districts(clientFactory(), req.params.id) }));
  router.post('/orders/:id/book', async (req, res) => res.status(201).json({ order: await service.book(clientFactory(), req.params.id, req.body) }));
  router.post('/orders/:id/sync', async (req, res) => res.json({ order: await service.sync(clientFactory(), req.params.id, req.body) }));
  router.post('/orders/:id/estimate', async (req, res) => res.json(await service.estimate(clientFactory(), req.params.id, req.body)));
  router.use((error, _req, res, next) => {
    if (!(error instanceof BostaError)) return next(error);
    res.status(error.status).json({ error: error.message });
  });
  return router;
}
