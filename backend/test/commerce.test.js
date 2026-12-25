import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { execFileSync } from 'node:child_process';
import { createApp } from '../src/app.js';
import { User } from '../src/database/model/user.model.js';
import { Session } from '../src/database/model/session.model.js';
import { Product } from '../src/database/model/product.model.js';
import { Cart } from '../src/database/model/cart.model.js';
import { GuestSession } from '../src/database/model/guest-session.model.js';
import { VisitorSession, PageView } from '../src/database/model/visitor.model.js';
import { recordVisit, visitorStats } from '../src/module/visitor/visitor.service.js';
import { Order } from '../src/database/model/order.model.js';
import { OrderNotificationJob } from '../src/database/model/order-notification-job.model.js';
import { hashPassword } from '../src/module/user/password.js';
import { digest } from '../src/module/user/user.service.js';
import { cookieOptions } from '../src/middleware/auth.middleware.js';
import { getServerConfig } from '../src/config/env.js';
import { createRecoveryService } from '../src/module/user/recovery.service.js';
import { EmailJob } from '../src/database/model/email-job.model.js';
import { Site, Media } from '../src/database/model/site.model.js';
import { defaultSiteSettings } from '../../shared/site-settings.js';
import sharp from 'sharp';

const dbName = `triple_seven_test_${randomUUID().replaceAll('-', '')}`;
const password = 'A long test passphrase 777!';
const address = { name: 'Test Customer', phone: '01012345678', governorate: 'Cairo', city: 'Cairo', street: '1 Test Street', country: 'EG' };
let server, base, user, other, admin, product, customerCookie, otherCookie, adminCookie, passwordHash;
const models = [User, Session, GuestSession, VisitorSession, PageView, Product, Cart, Order, OrderNotificationJob, EmailJob, Site, Media];
before(async () => {
  if (!process.env.TEST_MONGODB_URI) throw new Error('Run npm test to start the isolated replica set.');
  process.env.SHIPPING_FEE_PIASTRES = '5000';
  process.env.APP_ORIGIN = 'http://127.0.0.1:5000';
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  await Promise.all(models.map(model => model.init()));
  passwordHash = await hashPassword(password);
});
beforeEach(async () => {
  await Promise.all(models.map(model => model.deleteMany({})));
  [user, other, admin] = await User.create([
    { name: 'Customer', email: 'customer@example.test', passwordHash, emailVerified: true },
    { name: 'Other', email: 'other@example.test', passwordHash, emailVerified: true },
    { name: 'Admin', email: 'admin@example.test', passwordHash, role: 'admin', emailVerified: true },
  ]);
  async function session(account) {
    const token = randomBytes(32).toString('hex');
    await Session.create({ user: account._id, tokenHash: digest(token), version: 0, expiresAt: new Date(Date.now() + 60000) });
    return `triple_seven_session=${token}`;
  }
  customerCookie = await session(user); otherCookie = await session(other); adminCookie = await session(admin);
  product = await Product.create({ name: 'Test Tee', slug: 'test-tee', description: 'Test product', category: 't-shirts', pricePiastres: 65000,
    variants: [{ size: 'M', color: 'Black', stock: 2 }] });
  server = createApp().listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve));
  base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => { if (server) await new Promise(resolve => server.close(resolve)); });
after(async () => {
  if (mongoose.connection.name === dbName && dbName.startsWith('triple_seven_test_')) await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});

async function request(url, { method = 'GET', body, cookie, headers = {} } = {}) {
  const response = await fetch(base + url, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TripleSeven', ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(body !== undefined ? { body: JSON.stringify(body) } : {}) });
  const text = await response.text();
  return { status: response.status, body: text ? JSON.parse(text) : null, cookie: response.headers.get('set-cookie'), headers: response.headers };
}
const cartItem = quantity => ({ productId: product._id.toString(), size: 'M', color: 'Black', quantity });

test('website editor is admin-only and public storefront excludes saved drafts', async () => {
  assert.equal((await request('/api/admin/site')).status, 401);
  assert.equal((await request('/api/admin/site', { cookie: customerCookie })).status, 403);
  const live = await request('/api/site');
  assert.deepEqual(live.body.settings, defaultSiteSettings);
  assert.equal(live.body.draft, undefined);
  const draft = structuredClone(defaultSiteSettings);
  draft.hero.caption = 'A new YOME campaign';
  draft.sections = [...draft.sections].reverse();
  const saved = await request('/api/admin/site/draft', { method: 'PUT', cookie: adminCookie, body: { settings: draft, revision: 0 } });
  assert.equal(saved.status, 200);
  assert.equal(saved.body.revision, 1);
  assert.equal((await request('/api/site')).body.settings.hero.caption, defaultSiteSettings.hero.caption);
  // Refreshing the editor retains the draft separately from the public design.
  assert.deepEqual((await request('/api/admin/site', { cookie: adminCookie })).body.draft, draft);
  const published = await request('/api/admin/site/publish', { method: 'POST', cookie: adminCookie, body: { revision: 1 } });
  assert.equal(published.status, 200);
  assert.equal(published.body.revision, 2);
  assert.deepEqual((await request('/api/site')).body.settings, draft);
});

test('editor rejects stale saves, invalid settings, unsafe image URLs and cross-origin writes', async () => {
  const url = '/api/admin/site/draft';
  await request('/api/admin/site', { cookie: adminCookie });
  const valid = { settings: structuredClone(defaultSiteSettings), revision: 0 };
  assert.equal((await request(url, { method: 'PUT', cookie: customerCookie, body: valid })).status, 403);
  assert.equal((await request(url, { method: 'PUT', cookie: adminCookie, body: valid, headers: { Origin: 'https://untrusted.example' } })).status, 403);
  for (const modify of [s => { s.hero.image = 'javascript:alert(1)'; }, s => { s.hero.image = 'https://user:secret@example.test/image.jpg'; }, s => { s.header.logo = '/media/../../.env'; }, s => { s.theme.accent = 'red;display:none'; }, s => { s.collection.columns = 99; }, s => { s.sections[0].id = s.sections[1].id; }, s => { s.sections.forEach(section => { section.visible = false; }); }, s => { s.extra = 'unknown'; }]) {
    const settings = structuredClone(defaultSiteSettings); modify(settings);
    assert.equal((await request(url, { method: 'PUT', cookie: adminCookie, body: { settings, revision: 0 } })).status, 400);
  }
  assert.equal((await request(url, { method: 'PUT', cookie: adminCookie, body: valid })).status, 200);
  assert.equal((await request(url, { method: 'PUT', cookie: adminCookie, body: valid })).status, 409);
  assert.equal((await request('/api/admin/site/publish', { method: 'POST', cookie: adminCookie, body: { revision: 0 } })).status, 409);
  assert.equal((await request('/api/site')).body.publishedAt, null);
});

test('designs saved before contact and policy settings existed are completed, then validate and publish', async () => {
  const legacy = structuredClone(defaultSiteSettings); delete legacy.contact; delete legacy.policies;
  await Site.create({ _id: 'storefront', draft: legacy, published: legacy, revision: 3 });
  const live = await request('/api/site');
  assert.deepEqual(live.body.settings, defaultSiteSettings);
  assert.equal(live.body.shippingPiastres, 5000);
  assert.deepEqual((await request('/api/admin/site', { cookie: adminCookie })).body.draft, defaultSiteSettings);
  const settings = structuredClone(defaultSiteSettings);
  settings.contact = { whatsapp: '01012345678', instagram: 'yome.eg', tiktok: 'yome', facebook: '' };
  settings.policies.sizeGuide = 'Size | Chest\nM | 60';
  const url = '/api/admin/site/draft';
  for (const modify of [s => { s.contact.whatsapp = 'call me'; }, s => { s.contact.whatsapp = '123'; }, s => { s.contact.instagram = 'https://untrusted.example/x'; }, s => { s.policies.returns = 'x'.repeat(2001); }, s => { delete s.contact; }]) {
    const invalid = structuredClone(settings); modify(invalid);
    assert.equal((await request(url, { method: 'PUT', cookie: adminCookie, body: { settings: invalid, revision: 3 } })).status, 400);
  }
  assert.equal((await request(url, { method: 'PUT', cookie: adminCookie, body: { settings, revision: 3 } })).status, 200);
  assert.equal((await request('/api/admin/site/publish', { method: 'POST', cookie: adminCookie, body: { revision: 4 } })).status, 200);
  assert.deepEqual((await request('/api/site')).body.settings, settings);
});

test('an optional original price is admin-only, public on the product and removable', async () => {
  const url = `/api/admin/products/${product._id}`;
  assert.equal((await request(url, { method: 'PATCH', cookie: customerCookie, body: { compareAtPiastres: 80000 } })).status, 403);
  for (const compareAtPiastres of [-1, 1.5, '80000', 100000001]) {
    assert.equal((await request(url, { method: 'PATCH', cookie: adminCookie, body: { compareAtPiastres } })).status, 400);
  }
  assert.equal((await request(url, { method: 'PATCH', cookie: adminCookie, body: { compareAtPiastres: 80000 } })).status, 200);
  assert.equal((await request('/api/products/test-tee')).body.product.compareAtPiastres, 80000);
  assert.equal((await request(url, { method: 'PATCH', cookie: adminCookie, body: { compareAtPiastres: null } })).status, 200);
  assert.equal((await request('/api/products/test-tee')).body.product.compareAtPiastres, null);
});

test('PC image uploads restrict access, validate and re-encode images, and work as product photos', async () => {
  const png = await sharp({ create: { width: 16, height: 12, channels: 4, background: '#b70017' } }).png().toBuffer();
  const body = { data: `data:image/png;base64,${png.toString('base64')}`, name: 'test-photo.png' };
  const url = '/api/admin/media';
  assert.equal((await request(url, { method: 'POST', body })).status, 401);
  assert.equal((await request(url, { method: 'POST', cookie: customerCookie, body })).status, 403);
  assert.equal((await request(url, { method: 'POST', cookie: adminCookie, body, headers: { Origin: 'https://untrusted.example' } })).status, 403);
  assert.equal((await request(url, { method: 'POST', cookie: adminCookie, body: { ...body, data: 'data:image/svg+xml;base64,PHN2Zz4=' } })).status, 400);
  assert.equal((await request(url, { method: 'POST', cookie: adminCookie, body: { ...body, data: 'data:image/png;base64,bm90IGFuIGltYWdl' } })).status, 400);
  assert.equal((await request(url, { method: 'POST', cookie: adminCookie, body: { ...body, data: `data:image/png;base64,${Buffer.alloc(5 * 1024 * 1024 + 1).toString('base64')}` } })).status, 413);
  const uploaded = await request(url, { method: 'POST', cookie: adminCookie, body });
  assert.equal(uploaded.status, 201);
  assert.match(uploaded.body.url, /^\/media\/[a-f0-9-]{36}$/);
  const response = await fetch(base + uploaded.body.url);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get('content-type'), 'image/webp');
  assert.match(response.headers.get('cache-control'), /immutable/);
  assert.equal((await sharp(Buffer.from(await response.arrayBuffer())).metadata()).format, 'webp');
  const updated = await request(`/api/admin/products/${product._id}`, { method: 'PATCH', cookie: adminCookie, body: { images: [uploaded.body.url] } });
  assert.equal(updated.status, 200);
  assert.deepEqual(updated.body.product.images, [uploaded.body.url]);
  const settings = structuredClone(defaultSiteSettings); settings.hero.image = uploaded.body.url;
  assert.equal((await request('/api/admin/site/draft', { method: 'PUT', cookie: adminCookie, body: { settings, revision: 0 } })).status, 200);
  assert.equal(await Media.countDocuments(), 1);
});

test('shipping setup is admin-only and never returns provider credentials', async () => {
  const url = '/api/admin/dashboard/shipping';
  assert.equal((await request(url)).status, 401);
  assert.equal((await request(url, { cookie: customerCookie })).status, 403);
  const previousKey = process.env.BOSTA_API_KEY;
  try {
    process.env.BOSTA_API_KEY = 'test-secret-never-return';
    const result = await request(url, { cookie: adminCookie });
    assert.equal(result.status, 200);
    assert.equal(result.body.keyConfigured, true);
    assert.equal(JSON.stringify(result.body).includes('test-secret-never-return'), false);
    assert.deepEqual(Object.keys(result.body).sort(), ['keyConfigured', 'pickupConfigured', 'shippingConfigured']);
  } finally {
    if (previousKey === undefined) delete process.env.BOSTA_API_KEY;
    else process.env.BOSTA_API_KEY = previousKey;
  }
});

test('analytics restrict access, validate periods, fill empty days and exclude cancelled orders', async () => {
  const url = '/api/admin/dashboard/analytics';
  assert.equal((await request(url)).status, 401);
  assert.equal((await request(url, { cookie: customerCookie })).status, 403);
  for (const query of ['days=365', 'days=7&days=30', 'days[$gt]=1']) {
    assert.equal((await request(`${url}?${query}`, { cookie: adminCookie })).status, 400);
  }
  const empty = await request(`${url}?days=7`, { cookie: adminCookie });
  assert.equal(empty.body.daily.length, 7);
  assert.equal(empty.body.current.sales, 0);
  await add();
  const created = await checkout();
  const sales = await request(`${url}?days=7`, { cookie: adminCookie });
  assert.equal(sales.body.current.sales, 65000);
  assert.equal(sales.body.current.orders, 1);
  assert.equal(sales.body.current.average, 65000);
  assert.equal(sales.body.current.collected, 0);
  assert.equal(sales.body.topProducts[0].units, 1);
  assert.equal(sales.body.daily.reduce((sum, row) => sum + row.sales, 0), 65000);
  assert.equal((await request(`/api/orders/${created.body.order._id}/cancel`, { method: 'POST', cookie: customerCookie, body: {} })).status, 200);
  const cancelled = await request(`${url}?days=7`, { cookie: adminCookie });
  assert.equal(cancelled.body.current.orders, 0);
  assert.equal(cancelled.body.topProducts.length, 0);
});

test('admin dashboard rejects customers and reports stock, fulfilment and collected payments', async () => {
  assert.equal((await request('/api/admin/dashboard')).status, 401);
  assert.equal((await request('/api/admin/dashboard', { cookie: customerCookie })).status, 403);
  const initial = await request('/api/admin/dashboard', { cookie: adminCookie });
  assert.equal(initial.status, 200);
  assert.equal(initial.body.activeProducts, 1);
  assert.equal(initial.body.lowStockVariants, 1);
  assert.equal(initial.body.collectedPiastres, 0);
  await add();
  const created = await checkout();
  assert.equal(created.status, 201);
  const pending = await request('/api/admin/dashboard', { cookie: adminCookie });
  assert.equal(pending.body.ordersByStatus.pending, 1);
  assert.equal(pending.body.collectedPiastres, 0);
  for (const status of ['confirmed', 'shipped', 'delivered']) {
    assert.equal((await request(`/api/admin/orders/${created.body.order._id}/status`, { method: 'PATCH', cookie: adminCookie, body: { status } })).status, 200);
  }
  const result = await request('/api/admin/dashboard', { cookie: adminCookie });
  assert.equal(result.body.ordersByStatus.pending, 0);
  assert.equal(result.body.ordersByStatus.delivered, 1);
  assert.equal(result.body.collectedPiastres, 70000);
  assert.equal(result.body.recentOrders.length, 1);
  assert.equal(result.body.recentOrders[0].requestHash, undefined);
  assert.equal(result.body.recentOrders[0].address, undefined);
});
const checkoutBody = (subtotal = 65000) => ({ address, paymentMethod: 'cash_on_delivery', expectedSubtotalPiastres: subtotal, expectedTotalPiastres: subtotal + 5000 });
async function add(cookie = customerCookie, quantity = 1) {
  const result = await request('/api/cart/items', { method: 'PUT', cookie, body: cartItem(quantity) });
  assert.equal(result.status, 200);
}
async function checkout(cookie = customerCookie, key = randomUUID(), subtotal = 65000) {
  return request('/api/orders', { method: 'POST', cookie, headers: { 'Idempotency-Key': key }, body: checkoutBody(subtotal) });
}

test('order responses omit internal retry fields on create, replay and cancellation', async () => {
  await add();
  const key = randomUUID();
  const created = await checkout(customerCookie, key);
  assert.equal(created.status, 201);
  const replay = await checkout(customerCookie, key);
  const cancelled = await request(`/api/orders/${created.body.order._id}/cancel`, {
    method: 'POST', cookie: customerCookie, body: {},
  });
  assert.equal(replay.status, 201);
  assert.equal(cancelled.status, 200);
  for (const result of [created, replay, cancelled]) {
    for (const field of ['requestHash', 'idempotencyKey', '__v']) assert.equal(result.body.order[field], undefined);
  }
  const stored = await Order.findById(created.body.order._id);
  assert.equal(stored.idempotencyKey, key);
  assert.ok(stored.requestHash);
});

test('registration hashes passwords, normalizes email and never accepts role injection', async () => {
  const body = { name: 'New Customer', email: 'NEW@example.test', password };
  assert.equal((await request('/api/users/register', { method: 'POST', body: { ...body, role: 'admin' } })).status, 400);
  const result = await request('/api/users/register', { method: 'POST', body });
  assert.equal(result.status, 200);
  const stored = await User.findOne({ email: 'new@example.test' }).select('+passwordHash');
  assert.equal(stored.role, 'customer'); assert.notEqual(stored.passwordHash, password);
  assert.equal(result.cookie, null);
  assert.deepEqual((await request('/api/users/register', { method: 'POST', body })).body, result.body);
});
test('login returns safe profile and protected cookie; logout revokes server-side session', async () => {
  const result = await request('/api/users/login', { method: 'POST', body: { email: user.email, password } });
  assert.equal(result.status, 200);
  assert.match(result.cookie, /HttpOnly/); assert.match(result.cookie, /SameSite=Strict/);
  assert.equal(result.body.user.passwordHash, undefined);
  assert.equal(result.body.token, undefined);
  const cookie = result.cookie.split(';')[0];
  assert.equal((await request('/api/users/me', { cookie })).status, 200);
  assert.equal((await request('/api/users/logout', { method: 'POST', cookie, body: {} })).status, 204);
  assert.equal((await request('/api/users/me', { cookie })).status, 401);
});
test('bad password and nonexistent email have the same login response', async () => {
  const first = await request('/api/users/login', { method: 'POST', body: { email: user.email, password: 'incorrect password' } });
  const second = await request('/api/users/login', { method: 'POST', body: { email: 'missing@example.test', password: 'incorrect password' } });
  assert.equal(first.status, 401); assert.deepEqual(first.body, second.body);
});
test('expired sessions, forged cookies and anonymous users are rejected', async () => {
  await Session.updateMany({ user: user._id }, { expiresAt: new Date(0) });
  for (const cookie of [undefined, 'triple_seven_session=forged', customerCookie]) {
    assert.equal((await request('/api/users/me', { cookie })).status, 401);
  }
});
test('CSRF protection rejects foreign origins, missing custom headers and form bodies', async () => {
  assert.equal((await request('/api/users/logout', { method: 'POST', cookie: customerCookie, body: {}, headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal((await request('/api/users/logout', { method: 'POST', cookie: customerCookie, body: {}, headers: { 'X-Requested-With': '' } })).status, 403);
  assert.equal((await request('/api/users/logout', { method: 'POST', cookie: customerCookie, body: {}, headers: { 'Content-Type': 'text/plain' } })).status, 403);
  assert.equal((await request('/api/users/me', { cookie: customerCookie })).status, 200);
});
test('authentication rate limiting blocks repeated attempts', async () => {
  for (let i = 0; i < 10; i++) assert.equal((await request('/api/users/login', { method: 'POST', body: {} })).status, 400);
  assert.equal((await request('/api/users/login', { method: 'POST', body: {} })).status, 429);
});
test('password change revokes sessions and old password stops working', async () => {
  const nextPassword = 'A different test passphrase 888!';
  assert.equal((await request('/api/users/change-password', { method: 'POST', cookie: customerCookie, body: { currentPassword: password, newPassword: nextPassword } })).status, 204);
  assert.equal((await request('/api/users/me', { cookie: customerCookie })).status, 401);
  assert.equal((await request('/api/users/login', { method: 'POST', body: { email: user.email, password } })).status, 401);
  assert.equal((await request('/api/users/login', { method: 'POST', body: { email: user.email, password: nextPassword } })).status, 200);
});
test('logout-all invalidates a session that races in with an old version', async () => {
  assert.equal((await request('/api/users/logout-all', { method: 'POST', cookie: customerCookie, body: {} })).status, 204);
  const token = customerCookie.split('=')[1];
  await Session.create({ user: user._id, tokenHash: digest(token), version: 0, expiresAt: new Date(Date.now() + 60000) });
  assert.equal((await request('/api/users/me', { cookie: customerCookie })).status, 401);
});
test('only admin can create products, change inventory and archive', async () => {
  const body = { name: 'New Hoodie', slug: 'new-hoodie', description: 'Test', category: 'hoodies', pricePiastres: 100000, variants: [{ size: 'L', color: 'Blue', stock: 3 }] };
  assert.equal((await request('/api/admin/products', { method: 'POST', cookie: customerCookie, body })).status, 403);
  assert.equal((await request('/api/admin/products', { method: 'POST', body })).status, 401);
  const created = await request('/api/admin/products', { method: 'POST', cookie: adminCookie, body });
  assert.equal(created.status, 201);
  const id = created.body.product._id;
  assert.equal((await request(`/api/admin/products/${id}/inventory`, { method: 'PATCH', cookie: adminCookie, body: { size: 'L', color: 'Blue', adjustment: -4 } })).status, 409);
  assert.equal((await request(`/api/admin/products/${id}/inventory`, { method: 'PATCH', cookie: adminCookie, body: { size: 'L', color: 'Blue', adjustment: 2 } })).status, 200);
  assert.equal((await request(`/api/admin/products/${id}`, { method: 'DELETE', cookie: adminCookie, body: {} })).status, 200);
  assert.equal((await request('/api/products/new-hoodie')).status, 404);
});
test('product writes reject operators, type coercion, duplicate variants and invalid URLs', async () => {
  for (const body of [{ $set: { active: true } }, { pricePiastres: '12' }, { images: ['javascript:alert(1)'] }, { variants: [] }]) {
    assert.equal((await request(`/api/admin/products/${product._id}`, { method: 'PATCH', cookie: adminCookie, body })).status, 400);
  }
});
test('cart validates quantity and ownership; client cannot supply a price', async () => {
  assert.equal((await request('/api/cart/items', { method: 'PUT', cookie: customerCookie, body: { ...cartItem(1), pricePiastres: 1 } })).status, 400);
  assert.equal((await request('/api/cart/items', { method: 'PUT', cookie: customerCookie, body: cartItem(3) })).status, 409);
  await add();
  assert.equal((await request('/api/cart', { cookie: otherCookie })).body.items.length, 0);
  assert.equal((await request('/api/cart', { cookie: customerCookie })).body.subtotalPiastres, 65000);
  await add(customerCookie, 0);
  assert.equal((await request('/api/cart', { cookie: customerCookie })).body.items.length, 0);
});
test('checkout computes total, consumes stock once and retries return the same order', async () => {
  await add();
  const key = randomUUID();
  const result = await checkout(customerCookie, key);
  assert.equal(result.status, 201);
  assert.equal(result.body.order.totalPiastres, 70000);
  const retry = await checkout(customerCookie, key);
  assert.equal(retry.body.order._id, result.body.order._id);
  assert.equal(await OrderNotificationJob.countDocuments({ order: result.body.order._id }), 1);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 1);
  assert.equal(await Order.countDocuments(), 1);
  assert.equal((await request('/api/cart', { cookie: customerCookie })).body.items.length, 0);
});
test('price changes roll back stock and preserve cart', async () => {
  await add();
  const result = await checkout(customerCookie, randomUUID(), 1);
  assert.equal(result.status, 409);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 2);
  assert.equal(await Order.countDocuments(), 0);
  assert.equal((await Cart.findOne({ user: user._id })).items.length, 1);
});
test('two buyers cannot buy the same last item', async () => {
  await Product.updateOne({ _id: product._id }, { $set: { 'variants.0.stock': 1 } });
  await add(customerCookie); await add(otherCookie);
  const results = await Promise.all([checkout(customerCookie), checkout(otherCookie)]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 0);
  assert.equal(await Order.countDocuments(), 1);
});
test('order ownership and cancellation restore stock exactly once', async () => {
  await add();
  const result = await checkout();
  const id = result.body.order._id;
  assert.equal((await request(`/api/orders/${id}`, { cookie: otherCookie })).status, 404);
  assert.equal((await request(`/api/orders/${id}/cancel`, { method: 'POST', cookie: otherCookie, body: {} })).status, 404);
  assert.equal((await request(`/api/orders/${id}/cancel`, { method: 'POST', cookie: customerCookie, body: {} })).status, 200);
  assert.equal((await request(`/api/orders/${id}/cancel`, { method: 'POST', cookie: customerCookie, body: {} })).status, 403);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 2);
});
test('admin order transitions require the correct sequence', async () => {
  await add();
  const id = (await checkout()).body.order._id;
  const status = value => request(`/api/admin/orders/${id}/status`, { method: 'PATCH', cookie: adminCookie, body: { status: value } });
  assert.equal((await status('delivered')).status, 409);
  for (const state of ['confirmed', 'shipped', 'delivered']) assert.equal((await status(state)).status, 200);
  assert.equal((await Order.findById(id)).paymentStatus, 'paid');
  assert.equal((await status('cancelled')).status, 409);
});
test('production requires HTTPS origin and cookie flags are HttpOnly and strict', () => {
  const previous = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try { assert.throws(() => getServerConfig(), /HTTPS/); }
  finally { process.env.NODE_ENV = previous; }
  assert.equal(cookieOptions.httpOnly, true); assert.equal(cookieOptions.sameSite, 'strict');
  const production = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', 'import {cookieOptions,sessionCookie} from "./src/middleware/auth.middleware.js"; console.log(JSON.stringify({cookieOptions,sessionCookie}));'], {
    env: { ...process.env, NODE_ENV: 'production' }, encoding: 'utf8', windowsHide: true,
  }));
  assert.equal(production.cookieOptions.secure, true);
  assert.equal(production.sessionCookie, '__Host-triple_seven_session');
});

test('simultaneous checkout retries create exactly one order', async () => {
  await add();
  const key = randomUUID();
  const results = await Promise.all([checkout(customerCookie, key), checkout(customerCookie, key)]);
  assert.deepEqual(results.map(result => result.status), [201, 201]);
  assert.equal(results[0].body.order._id, results[1].body.order._id);
  assert.equal(await Order.countDocuments(), 1);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 1);
});
test('failed multi-item checkout rolls back earlier stock deductions', async () => {
  await add();
  const unavailable = await Product.create({ name: 'Other Tee', slug: 'other-tee', description: 'Test', category: 't-shirts', pricePiastres: 100,
    variants: [{ size: 'M', color: 'Black', stock: 1 }] });
  assert.equal((await request('/api/cart/items', { method: 'PUT', cookie: customerCookie, body: { productId: unavailable._id.toString(), size: 'M', color: 'Black', quantity: 1 } })).status, 200);
  await Product.updateOne({ _id: unavailable._id }, { active: false });
  assert.equal((await checkout(customerCookie, randomUUID(), 65100)).status, 409);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 2);
  assert.equal((await Cart.findOne({ user: user._id })).items.length, 2);
});
test('checkout quote includes shipping and fee changes require reconfirmation', async () => {
  await add();
  const quote = await request('/api/orders/quote', { cookie: customerCookie });
  assert.equal(quote.body.totalPiastres, 70000); assert.equal(quote.body.canCheckout, true);
  process.env.SHIPPING_FEE_PIASTRES = '6000';
  try { assert.equal((await checkout()).status, 409); }
  finally { process.env.SHIPPING_FEE_PIASTRES = '5000'; }
  assert.equal((await Product.findById(product._id)).variants[0].stock, 2);
});
test('missing shipping configuration blocks checkout without losing cart or stock', async () => {
  await add();
  delete process.env.SHIPPING_FEE_PIASTRES;
  try { assert.equal((await checkout()).status, 409); }
  finally { process.env.SHIPPING_FEE_PIASTRES = '5000'; }
  assert.equal((await Product.findById(product._id)).variants[0].stock, 2);
});
test('reusing an idempotency key with a changed address is rejected', async () => {
  await add();
  const key = randomUUID(); await checkout(customerCookie, key);
  const body = checkoutBody(); body.address = { ...address, street: 'Different Street' };
  const result = await request('/api/orders', { method: 'POST', cookie: customerCookie, body, headers: { 'Idempotency-Key': key } });
  assert.equal(result.status, 409);
});
test('oversized requests and operator-shaped login values are rejected', async () => {
  assert.equal((await request('/api/users/login', { method: 'POST', body: { email: { $ne: null }, password } })).status, 400);
  const large = await request('/api/users/register', { method: 'POST', body: { name: 'x'.repeat(30000), email: user.email, password } });
  assert.equal(large.status, 413); assert.deepEqual(large.body, { error: 'Request body is too large.' });
});
test('live role checks revoke admin permissions on existing sessions', async () => {
  assert.equal((await request('/api/admin/orders', { cookie: adminCookie })).status, 200);
  await User.updateOne({ _id: admin._id }, { role: 'customer' });
  assert.equal((await request('/api/admin/orders', { cookie: adminCookie })).status, 403);
});

test('unverified accounts cannot log in; verification tokens are hashed and single-use', async () => {
  await User.updateOne({ _id: user._id }, { emailVerified: false });
  assert.equal((await request('/api/users/login', { method: 'POST', body: { email: user.email, password } })).status, 403);
  const emails = [];
  const recovery = createRecoveryService({ configured: () => true, sendMail: async message => emails.push(message) });
  await recovery.requestEmail(user.email, 'verify');
  const token = emails[0].text.match(/verify-email=([a-f0-9]{64})/)[1];
  const stored = await User.findById(user._id).select('+verificationHash');
  assert.equal(stored.verificationHash, digest(token)); assert.notEqual(stored.verificationHash, token);
  assert.equal((await request('/api/users/verify-email', { method: 'POST', body: { token, newPassword: password } })).status, 200);
  assert.equal((await request('/api/users/verify-email', { method: 'POST', body: { token, newPassword: password } })).status, 400);
  assert.equal((await request('/api/users/me', { cookie: customerCookie })).status, 401);
  assert.equal((await request('/api/users/login', { method: 'POST', body: { email: user.email, password } })).status, 200);
});
test('password reset changes password, invalidates sessions and rejects token replay', async () => {
  const emails = [];
  const recovery = createRecoveryService({ configured: () => true, sendMail: async message => emails.push(message) });
  await recovery.requestEmail(user.email, 'reset');
  const token = emails[0].text.match(/reset-password=([a-f0-9]{64})/)[1];
  const body = { token, newPassword: 'A different recovery passphrase!' };
  assert.equal((await request('/api/users/reset-password', { method: 'POST', body })).status, 200);
  assert.equal((await request('/api/users/reset-password', { method: 'POST', body })).status, 400);
  assert.equal((await request('/api/users/me', { cookie: customerCookie })).status, 401);
  assert.equal((await request('/api/users/login', { method: 'POST', body: { email: user.email, password: body.newPassword } })).status, 200);
});
test('expired reset tokens and unknown accounts cannot change passwords', async () => {
  const emails = [];
  const recovery = createRecoveryService({ configured: () => true, sendMail: async message => emails.push(message) });
  await recovery.requestEmail('unknown@example.test', 'reset'); assert.equal(emails.length, 0);
  await recovery.requestEmail(user.email, 'reset');
  const token = emails[0].text.match(/reset-password=([a-f0-9]{64})/)[1];
  await User.updateOne({ _id: user._id }, { resetExpiresAt: new Date(0) });
  assert.equal((await request('/api/users/reset-password', { method: 'POST', body: { token, newPassword: password } })).status, 400);
});
test('email request endpoints queue indistinguishable work for known and unknown emails', async () => {
  const keys = ['SMTP_HOST', 'SMTP_USER', 'SMTP_PASSWORD', 'MAIL_FROM'];
  const old = Object.fromEntries(keys.map(k => [k, process.env[k]]));
  for (const key of keys) process.env[key] = 'test-placeholder';
  try {
    const known = await request('/api/users/forgot-password', { method: 'POST', body: { email: user.email } });
    const unknown = await request('/api/users/forgot-password', { method: 'POST', body: { email: 'unknown@example.test' } });
    assert.equal(known.status, 202); assert.deepEqual(known.body, unknown.body);
    assert.equal(await EmailJob.countDocuments(), 2);
  } finally { for (const key of keys) { if (old[key] === undefined) delete process.env[key]; else process.env[key] = old[key]; } }
});
test('storefront is served with CSP and credentials files cannot be downloaded', async () => {
  const response = await fetch(base + '/');
  const html = await response.text();
  assert.equal(response.status, 200); assert.match(html, /YOME/);
  const bundle = html.match(/src="(\/assets\/[^\"]+\.js)"/);
  assert.ok(bundle, 'React production bundle is present');
  assert.equal((await fetch(base + bundle[1])).status, 200);
  const legacy = await fetch(base + '/shop.html', { redirect: 'manual' });
  assert.equal(legacy.status, 302); assert.equal(legacy.headers.get('location'), '/');
  assert.match(response.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(base + '/.env')).status, 404);
  assert.equal((await fetch(base + '/store.js')).status, 200);
});

async function guestBrowser() {
  const response = await request('/api/cart');
  assert.equal(response.status, 200);
  assert.match(response.cookie, /HttpOnly/);
  assert.match(response.cookie, /SameSite=Strict/);
  return response.cookie.split(';')[0];
}

test('guest can add, quote and order without creating an account; admin and notifications receive it', async () => {
  const cookie = await guestBrowser();
  await add(cookie);
  assert.equal((await request('/api/orders/quote', { cookie })).body.canCheckout, true);
  const key = randomUUID();
  const created = await checkout(cookie, key);
  assert.equal(created.status, 201);
  assert.equal(created.body.order.user, undefined);
  assert.equal(created.body.order.guest, undefined);
  assert.equal(created.body.order.totalPiastres, 70000);
  assert.equal(await User.countDocuments(), 3);
  assert.equal((await request('/api/cart', { cookie })).body.items.length, 0);
  assert.equal((await checkout(cookie, key)).body.order._id, created.body.order._id);
  assert.equal(await Order.countDocuments(), 1);
  assert.equal(await OrderNotificationJob.countDocuments(), 1);
  const adminView = await request('/api/admin/orders/' + created.body.order._id, { cookie: adminCookie });
  assert.equal(adminView.status, 200);
  assert.equal(adminView.body.order.address.phone, address.phone);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 1);
});

test('guest orders and bags are private to the browser; guest cookies grant no account or admin access', async () => {
  const cookie = await guestBrowser(), stranger = await guestBrowser();
  await add(cookie);
  assert.equal((await request('/api/cart', { cookie: stranger })).body.items.length, 0);
  const id = (await checkout(cookie)).body.order._id;
  assert.equal((await request('/api/orders/' + id, { cookie })).status, 200);
  for (const otherCookie of [stranger, customerCookie, 'yome_guest=forged']) {
    assert.equal((await request('/api/orders/' + id, { cookie: otherCookie })).status, 404);
    assert.equal((await request('/api/orders/' + id + '/cancel', { method: 'POST', cookie: otherCookie, body: {} })).status, 404);
  }
  assert.equal((await request('/api/orders', { cookie: stranger })).body.orders.length, 0);
  assert.equal((await request('/api/users/me', { cookie })).status, 401);
  assert.equal((await request('/api/admin/orders', { cookie })).status, 401);
  assert.equal((await request('/api/admin/products', { cookie })).status, 401);
  const own = await request('/api/orders/' + id + '/cancel', { method: 'POST', cookie, body: {} });
  assert.equal(own.status, 200);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 2);
});

test('different guests can reuse an idempotency key without seeing each other’s orders', async () => {
  const first = await guestBrowser(), second = await guestBrowser(), key = randomUUID();
  await add(first); await add(second);
  const a = await checkout(first, key), b = await checkout(second, key);
  assert.equal(a.status, 201); assert.equal(b.status, 201);
  assert.notEqual(a.body.order._id, b.body.order._id);
  assert.equal(await Order.countDocuments(), 2);
});

test('guest price/total tampering rolls back stock and keeps the bag; changed retry bodies are rejected', async () => {
  const cookie = await guestBrowser();
  await add(cookie);
  assert.equal((await checkout(cookie, randomUUID(), 1)).status, 409);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 2);
  assert.equal((await request('/api/cart', { cookie })).body.items.length, 1);
  const key = randomUUID();
  assert.equal((await checkout(cookie, key)).status, 201);
  assert.equal((await checkout(cookie, key, 1)).status, 409);
  assert.equal(await Order.countDocuments(), 1);
});

test('two guest buyers cannot purchase the same last unit', async () => {
  await Product.updateOne({ _id: product._id }, { $set: { 'variants.0.stock': 1 } });
  const first = await guestBrowser(), second = await guestBrowser();
  await add(first); await add(second);
  const results = await Promise.all([checkout(first), checkout(second)]);
  assert.deepEqual(results.map(result => result.status).sort(), [201, 409]);
  assert.equal(await Order.countDocuments(), 1);
  assert.equal((await Product.findById(product._id)).variants[0].stock, 0);
});

test('guest cookies expire explicitly and cross-origin guest writes remain blocked', async () => {
  const cookie = await guestBrowser();
  await add(cookie);
  assert.equal((await request('/api/cart/items', { method: 'PUT', cookie, body: cartItem(1), headers: { Origin: 'https://evil.test' } })).status, 403);
  await GuestSession.updateMany({}, { expiresAt: new Date(0) });
  const response = await request('/api/cart', { cookie });
  assert.equal(response.body.items.length, 0);
  assert.notEqual(response.cookie.split(';')[0], cookie);
});

test('optional sign-in combines guest and account bags once and retains guest order access', async () => {
  const guest = await guestBrowser();
  await add(guest);
  const id = (await checkout(guest)).body.order._id;
  await add(guest);
  const combinedCookie = customerCookie + '; ' + guest;
  const combined = await request('/api/cart', { cookie: combinedCookie });
  assert.equal(combined.body.items.length, 1);
  assert.match(combined.body.notice, /combined/);
  assert.equal((await request('/api/cart', { cookie: combinedCookie })).body.items[0].quantity, 1);
  assert.equal((await request('/api/cart', { cookie: guest })).body.items.length, 0);
  assert.equal((await request('/api/orders/' + id, { cookie: combinedCookie })).status, 200);
});

test('checkout accepts a spaced Arabic-digit Egyptian mobile number', async () => {
  const cookie = await guestBrowser();
  await add(cookie);
  const body = checkoutBody(); body.address = { ...address, phone: '٠١٠ ١٢٣٤ ٥٦٧٨' };
  const response = await request('/api/orders', { method: 'POST', cookie, body, headers: { 'Idempotency-Key': randomUUID() } });
  assert.equal(response.status, 201);
  assert.equal(response.body.order.address.phone, '01012345678');
});

const visitorEvent = (overrides = {}) => ({ kind: 'pageview', visitorId: randomBytes(16).toString('hex'), sessionId: randomBytes(16).toString('hex'), eventId: randomBytes(16).toString('hex'), page: '/products/test-tee', source: 'google.com', device: 'mobile', ...overrides });

test('visitor recording is anonymous and reports are admin-only, with no raw identity or contact fields stored', async () => {
  const event = visitorEvent();
  assert.equal((await request('/api/visits', { method: 'POST', body: event })).status, 204);
  assert.equal((await request('/api/admin/dashboard/visitors')).status, 401);
  assert.equal((await request('/api/admin/dashboard/visitors', { cookie: customerCookie })).status, 403);
  const stats = await request('/api/admin/dashboard/visitors?days=7', { cookie: adminCookie });
  assert.equal(stats.status, 200);
  assert.deepEqual(stats.body.current, { visitors: 1, visits: 1, pageViews: 1 });
  assert.equal(stats.body.activeNow, 1);
  assert.deepEqual(stats.body.sources, [{ source: 'google.com', visits: 1 }]);
  const stored = JSON.stringify([await VisitorSession.findOne().lean(), await PageView.findOne().lean()]);
  for (const privateValue of [event.visitorId, event.sessionId, event.eventId, user.email, address.phone]) assert.equal(stored.includes(privateValue), false);
  const keys = Object.keys(await VisitorSession.findOne().lean());
  for (const forbidden of ['ip', 'user', 'userAgent', 'email', 'phone']) assert.equal(keys.includes(forbidden), false);
});

test('visitor event retries and concurrent first page views do not duplicate visits', async () => {
  const event = visitorEvent();
  const results = await Promise.all(Array.from({ length: 4 }, () => request('/api/visits', { method: 'POST', body: event })));
  assert.ok(results.every(result => result.status === 204));
  assert.equal(await PageView.countDocuments(), 1);
  assert.equal(await VisitorSession.countDocuments(), 1);
  const context = visitorEvent();
  const distinct = await Promise.all(['/collection', '/checkout'].map(page => request('/api/visits', { method: 'POST', body: { ...context, page, eventId: randomBytes(16).toString('hex') } })));
  assert.ok(distinct.every(result => result.status === 204));
  assert.equal(await VisitorSession.countDocuments(), 2);
  assert.equal(await PageView.countDocuments(), 3);
});

test('visitor heartbeats change active counts without adding page views or creating visits', async () => {
  const now = new Date(), stale = new Date(now.getTime() - 10 * 60000), event = visitorEvent();
  await recordVisit(event, stale);
  assert.equal((await visitorStats(7, now)).activeNow, 0);
  await recordVisit({ kind: 'heartbeat', visitorId: event.visitorId, sessionId: event.sessionId }, now);
  assert.equal((await visitorStats(7, now)).activeNow, 1);
  await recordVisit({ kind: 'heartbeat', visitorId: randomBytes(16).toString('hex'), sessionId: randomBytes(16).toString('hex') }, now);
  assert.equal(await PageView.countDocuments(), 1);
  assert.equal(await VisitorSession.countDocuments(), 1);
});

test('visitor stats distinguish daily browsers, visits, pages and previous periods, and fill empty days', async () => {
  const now = new Date(), browser = randomBytes(16).toString('hex');
  const first = visitorEvent({ visitorId: browser, page: '/collection', source: 'direct', device: 'desktop' });
  await recordVisit(first, now);
  await recordVisit({ ...first, page: '/checkout', eventId: randomBytes(16).toString('hex') }, now);
  await recordVisit(visitorEvent({ visitorId: browser }), now);
  await recordVisit(visitorEvent({ visitorId: browser }), new Date(now.getTime() - 86400000));
  await recordVisit(visitorEvent(), new Date(now.getTime() - 9 * 86400000));
  const report = await visitorStats(7, now);
  assert.deepEqual(report.current, { visitors: 2, visits: 3, pageViews: 4 });
  assert.deepEqual(report.previous, { visitors: 1, visits: 1, pageViews: 1 });
  assert.deepEqual(report.today, { visitors: 1, visits: 2, pageViews: 3 });
  assert.equal(report.daily.length, 7);
  assert.equal(report.daily.filter(day => day.pageViews === 0).length, 5);
  assert.equal(report.pages.reduce((sum, page) => sum + page.views, 0), 4);
  assert.equal(report.devices.reduce((sum, device) => sum + device.visits, 0), 3);
});

test('visitor collection respects browser privacy headers and excludes staff and known bots', async () => {
  for (const options of [{ headers: { DNT: '1' } }, { headers: { 'Sec-GPC': '1' } }, { headers: { 'User-Agent': 'Googlebot/2.1' } }, { cookie: adminCookie }]) {
    assert.equal((await request('/api/visits', { method: 'POST', body: visitorEvent(), ...options })).status, 204);
  }
  assert.equal(await PageView.countDocuments(), 0);
  assert.equal(await VisitorSession.countDocuments(), 0);
});

test('visitor collection rejects private URLs, raw referrers, personal fields and cross-origin writes', async () => {
  const event = visitorEvent();
  for (const page of ['/admin', '/orders/123', '/?email=customer@example.test', '/products/test-tee?token=secret', '/reset-password=secret', 'https://yome-eg.com/']) {
    assert.equal((await request('/api/visits', { method: 'POST', body: { ...event, page } })).status, 400);
  }
  for (const change of [{ source: 'https://google.com/?q=private' }, { source: '127.0.0.1' }, { email: user.email }, { user: admin._id }, { visitorId: { $ne: null } }]) {
    assert.equal((await request('/api/visits', { method: 'POST', body: { ...event, ...change } })).status, 400);
  }
  assert.equal((await request('/api/visits', { method: 'POST', body: event, headers: { Origin: 'https://evil.test' } })).status, 403);
  assert.equal(await PageView.countDocuments(), 0);
});

test('visitor report validates ranges and anonymous data has TTL indexes', async () => {
  for (const query of ['days=365', 'days=7&days=30', 'days[$gt]=1', 'email=customer@example.test']) {
    assert.equal((await request('/api/admin/dashboard/visitors?' + query, { cookie: adminCookie })).status, 400);
  }
  const empty = await request('/api/admin/dashboard/visitors?days=90', { cookie: adminCookie });
  assert.equal(empty.body.daily.length, 90);
  assert.deepEqual(empty.body.current, { visitors: 0, visits: 0, pageViews: 0 });
  for (const model of [VisitorSession, PageView]) {
    const indexes = await model.collection.indexes();
    assert.equal(indexes.find(index => index.key.expiresAt === 1).expireAfterSeconds, 0);
  }
});