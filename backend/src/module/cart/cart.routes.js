import { Router } from 'express';
import { requireShopper } from '../../middleware/shopper.middleware.js';
import * as controller from './cart.controller.js';
export function cartRoutes() {
  const router = Router();
  router.use(requireShopper);
  router.get('/', controller.read);
  router.put('/items', controller.setItem);
  router.delete('/', controller.clear);
  return router;
}
