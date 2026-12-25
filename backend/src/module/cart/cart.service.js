import { Cart } from '../../database/model/cart.model.js';
import { Product } from '../../database/model/product.model.js';
import mongoose from 'mongoose';
import { GuestSession } from '../../database/model/guest-session.model.js';
import { shopper } from '../../utils/shopper.js';
import { sizes } from '../../database/model/product.model.js';
import { fail, objectBody, validId } from '../../utils/http-error.js';

export async function read(owner) {
  const { user, guest } = shopper(owner);
  const cart = await (user ? Cart.findOne({ user }) : GuestSession.findById(guest)).populate('items.product');
  const items = (cart?.items || []).map(item => {
    const p = item.product;
    const variant = p?.variants.find(v => v.size === item.size && v.color === item.color);
    return { productId: p?._id || null, name: p?.name || 'Unavailable', size: item.size, color: item.color, quantity: item.quantity,
      available: Boolean(p?.active && variant && variant.stock >= item.quantity), pricePiastres: p?.pricePiastres ?? null,
      image: p?.images?.[0] || null, stock: variant?.stock || 0,
      subtotalPiastres: p ? p.pricePiastres * item.quantity : 0 };
  });
  return { items, currency: 'EGP', subtotalPiastres: items.reduce((sum, item) => sum + item.subtotalPiastres, 0) };
}

export async function setItem(owner, body) {
  const { user, guest } = shopper(owner);
  if (!objectBody(body, ['productId', 'size', 'color', 'quantity']) || !validId(body.productId) || !sizes.includes(body.size)
    || typeof body.color !== 'string' || !body.color || body.color.length > 40 || !Number.isInteger(body.quantity) || body.quantity < 0 || body.quantity > 10) fail(400, 'Invalid cart item. Quantity must be 0–10; zero removes the item.');
  const product = await Product.findOne({ _id: body.productId, active: true });
  const variant = product?.variants.find(v => v.size === body.size && v.color === body.color);
  if (body.quantity > 0 && (!variant || variant.stock < body.quantity)) fail(409, 'Product variant unavailable or insufficient stock.');
  let cart = user ? await Cart.findOne({ user }) : await GuestSession.findById(guest);
  if (!cart && user) cart = new Cart({ user, items: [] });
  if (!cart) fail(409, 'Your bag session expired. Refresh the page and try again.');
  cart.items = cart.items.filter(item => !(item.product.toString() === body.productId.toLowerCase() && item.size === body.size && item.color === body.color));
  if (body.quantity > 0) cart.items.push({ product: body.productId, size: body.size, color: body.color, quantity: body.quantity });
  if (cart.items.length > 30) fail(400, 'Cart can contain at most 30 variants.');
  try { await cart.save(); }
  catch (error) { if (error.name === 'VersionError' || error.code === 11000) fail(409, 'Cart changed. Refresh and retry.'); throw error; }
  return read(owner);
}

export async function clear(owner) {
  const { user, guest } = shopper(owner);
  if (user) await Cart.deleteOne({ user });
  else await GuestSession.updateOne({ _id: guest }, { $set: { items: [] }, $inc: { __v: 1 } });
}

export async function mergeGuestCart(user, guestId) {
  return mongoose.connection.transaction(async session => {
    const guest = await GuestSession.findById(guestId).session(session);
    if (!guest?.items.length) return '';
    let cart = await Cart.findOne({ user }).session(session);
    if (!cart) cart = new Cart({ user, items: [] });
    for (const item of guest.items) {
      const existing = cart.items.find(line => line.product.equals(item.product) && line.size === item.size && line.color === item.color);
      if (existing) existing.quantity = Math.min(10, existing.quantity + item.quantity);
      else cart.items.push({ product: item.product, size: item.size, color: item.color, quantity: item.quantity });
    }
    if (cart.items.length > 30) return 'Your guest bag is saved separately because the combined bag exceeds 30 options. Reduce your account bag, or sign out to finish your guest order.';
    await cart.save({ session });
    guest.items = [];
    await guest.save({ session });
    return 'Your guest bag was combined with your account bag. Please review quantities; each size and colour is limited to 10.';
  });
}
