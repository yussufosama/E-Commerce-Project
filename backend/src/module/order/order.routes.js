import { Router } from 'express';
import { requireAuth, requireRole } from '../../middleware/auth.middleware.js';
import { requireShopper } from '../../middleware/shopper.middleware.js';
import { rateLimit } from 'express-rate-limit';
import * as controller from './order.controller.js';
export function orderRoutes() {
  const router = Router();
  router.use(requireShopper);
  router.post('/', rateLimit({ windowMs: 15 * 60 * 1000, limit: 20, standardHeaders: 'draft-8', legacyHeaders: false,
    message: { error: 'Too many checkout attempts. Please wait a few minutes before trying again.' } }), controller.checkout);
  router.get('/', controller.list);
  router.get('/quote', controller.quote);
  router.get('/:id', controller.get);
  router.post('/:id/cancel', controller.cancel);
  return router;
}
export function adminOrderRoutes() {
  const router = Router();
  router.use(requireAuth, requireRole('admin'));
  router.get('/', controller.adminList);
  router.get('/:id', controller.adminGet);
  router.patch('/:id/status', controller.adminUpdate);
  return router;
}
