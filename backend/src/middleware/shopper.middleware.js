import { randomBytes } from 'node:crypto';
import { GuestSession } from '../database/model/guest-session.model.js';
import { authenticatedUser, cookieOptions } from './auth.middleware.js';
import { digest } from '../module/user/user.service.js';
import { mergeGuestCart } from '../module/cart/cart.service.js';

export const guestCookie = process.env.NODE_ENV === 'production' ? '__Host-yome_guest' : 'yome_guest';
export const guestDuration = 30 * 24 * 60 * 60 * 1000;

export async function requireShopper(req, res, next) {
  req.user = await authenticatedUser(req);
  const token = req.cookies?.[guestCookie];
  let guest = typeof token === 'string' && /^[a-f0-9]{64}$/.test(token)
    ? await GuestSession.findOne({ tokenHash: digest(token), expiresAt: { $gt: new Date() } }) : null;
  if (!req.user && !guest) {
    const secret = randomBytes(32).toString('hex');
    guest = await GuestSession.create({ tokenHash: digest(secret), expiresAt: new Date(Date.now() + guestDuration) });
    res.cookie(guestCookie, secret, { ...cookieOptions, maxAge: guestDuration });
  } else if (guest && guest.expiresAt.getTime() - Date.now() < guestDuration / 2) {
    await GuestSession.updateOne({ _id: guest._id }, { $set: { expiresAt: new Date(Date.now() + guestDuration) } });
    res.cookie(guestCookie, token, { ...cookieOptions, maxAge: guestDuration });
  }
  req.shopper = { ...(req.user ? { user: req.user.id } : {}), ...(guest ? { guest: guest._id.toString() } : {}) };
  if (req.user && guest?.items.length) req.cartNotice = await mergeGuestCart(req.user.id, guest._id);
  next();
}
