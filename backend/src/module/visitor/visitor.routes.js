import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import { authenticatedUser } from '../../middleware/auth.middleware.js';
import { recordVisit, visitorStats } from './visitor.service.js';

export function visitorRoutes() {
  const router = Router();
  router.post('/', rateLimit({ windowMs: 60000, limit: 90, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many visitor events.' } }), async (req, res) => {
    if (req.get('DNT') === '1' || req.get('Sec-GPC') === '1'
      || /bot\b|crawler|spider|slurp|facebookexternalhit|bingpreview/i.test(req.get('User-Agent') || '')
      || (await authenticatedUser(req))?.role === 'admin') return res.status(204).end();
    await recordVisit(req.body);
    res.status(204).end();
  });
  return router;
}

export async function adminVisitors(req, res) {
  const days = req.query.days ?? '30';
  if (Object.keys(req.query).some(key => key !== 'days') || typeof days !== 'string' || !['7', '30', '90'].includes(days)) return res.status(400).json({ error: 'Choose 7, 30 or 90 days.' });
  res.json(await visitorStats(Number(days)));
}
