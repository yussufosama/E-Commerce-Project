import * as service from './cart.service.js';
export async function read(req, res) { res.json({ ...await service.read(req.shopper), ...(req.cartNotice ? { notice: req.cartNotice } : {}) }); }
export async function setItem(req, res) { res.json(await service.setItem(req.shopper, req.body)); }
export async function clear(req, res) { await service.clear(req.shopper); res.status(204).end(); }
