import { before, after, beforeEach, afterEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import mongoose from 'mongoose';
import { createApp } from '../src/app.js';
import { User } from '../src/database/model/user.model.js';
import { Session } from '../src/database/model/session.model.js';
import { Product } from '../src/database/model/product.model.js';
import { Order } from '../src/database/model/order.model.js';
import { digest } from '../src/module/user/user.service.js';
import { hashPassword } from '../src/module/user/password.js';
import { createBostaClient, BostaError } from '../src/module/shipping/bosta.client.js';
import { createBostaSettingsStore } from '../src/config/bosta.js';
import { mkdir, mkdtemp, readFile, writeFile, unlink, rmdir } from 'node:fs/promises';
import path from 'node:path';

test('Bosta client uses the documented HTTPS API key header and never forwards credentials on redirects', async () => {
  let outgoing;
  const client = createBostaClient({ apiKey: 'private-test-key', fetchImpl: async (url, options) => {
    outgoing = { url, ...options }; return new Response(JSON.stringify({ success: true, data: { list: [] } }), { status: 200 });
  } });
  await client.pickups();
  assert.equal(outgoing.url, 'https://app.bosta.co/api/v2/pickup-locations');
  assert.equal(outgoing.headers.Authorization, 'private-test-key');
  assert.equal(outgoing.redirect, 'error');
});

test('Bosta client redacts reflected secrets and treats timeouts as unconfirmed results', async () => {
  const client = createBostaClient({ apiKey: 'secret', fetchImpl: async () => new Response(JSON.stringify({ success: false, message: 'secret customer phone' }), { status: 401 }) });
  await assert.rejects(client.pickups(), error => error instanceof BostaError && error.rejected && !error.message.includes('secret'));
  const timeout = createBostaClient({ apiKey: 'secret', fetchImpl: async () => { throw new Error('secret network error'); } });
  await assert.rejects(timeout.createDelivery({}), error => error instanceof BostaError && !error.rejected && !error.message.includes('secret'));
  await assert.rejects(createBostaClient({ apiKey: '' }).pickups(), error => error.status === 409);
});

test('local credential storage preserves other settings and rejects dotenv injection and production file writes', async () => {
  const root = path.resolve('.test-mongo'); await mkdir(root, { recursive: true });
  const directory = await mkdtemp(path.join(root, 'bosta-settings-'));
  const envPath = path.join(directory, '.env');
  const env = { NODE_ENV: 'test' };
  const store = createBostaSettingsStore({ envPath, env });
  try {
    await writeFile(envPath, 'SMTP_HOST=example.test\nSMTP_PASSWORD=preserve-this-value\nBOSTA_API_KEY=previous-key-123\n');
    await store.saveApiKey('replacement-key-123');
    assert.equal(await readFile(envPath, 'utf8'), 'SMTP_HOST=example.test\nSMTP_PASSWORD=preserve-this-value\nBOSTA_API_KEY=replacement-key-123\n');
    assert.equal(env.BOSTA_API_KEY, 'replacement-key-123');
    await assert.rejects(store.saveApiKey('bad-key-12345\nNODE_ENV=production'), error => error.status === 400);
    await assert.rejects(createBostaSettingsStore({ envPath, env: { NODE_ENV: 'production' } }).saveApiKey('a-valid-test-key-123'), error => error.status === 409);
    assert.equal((await readFile(envPath, 'utf8')).includes('replacement-key-123'), true);
  } finally { await unlink(envPath); await rmdir(directory); }
});

test('Bosta client rejects oversized and malformed successful responses without retrying', async () => {
  for (const body of ['{bad-json', 'x'.repeat(1024 * 1024 + 1)]) {
    let calls = 0;
    const client = createBostaClient({ apiKey: 'test-secret', fetchImpl: async () => { calls++; return new Response(body); } });
    await assert.rejects(client.createDelivery({}), error => error instanceof BostaError && !error.rejected);
    assert.equal(calls, 1);
  }
});

const dbName = `yome_bosta_test_${randomUUID().replaceAll('-', '')}`;
let server, base, adminCookie, customerCookie, admin, customer, product, client, created, remote, booking, order, savedKey, verifiedKey;
const models = [User, Session, Product, Order];
before(async () => {
  if (!process.env.TEST_MONGODB_URI) throw new Error('Use the isolated test runner.');
  await mongoose.connect(process.env.TEST_MONGODB_URI, { dbName, serverSelectionTimeoutMS: 5000 });
  await Promise.all(models.map(model => model.init()));
});
beforeEach(async () => {
  await Promise.all(models.map(model => model.deleteMany({})));
  process.env.APP_ORIGIN = 'http://127.0.0.1:5000';
  const passwordHash = await hashPassword('This is an isolated test password!');
  [admin, customer] = await User.create([
    { name: 'Admin', email: 'admin@example.test', role: 'admin', emailVerified: true, passwordHash },
    { name: 'Customer', email: 'customer@example.test', emailVerified: true, passwordHash },
  ]);
  async function cookie(user) { const token = randomBytes(32).toString('hex');
    await Session.create({ user: user._id, tokenHash: digest(token), version: 0, expiresAt: new Date(Date.now() + 60000) });
    return `triple_seven_session=${token}`; }
  adminCookie = await cookie(admin); customerCookie = await cookie(customer);
  product = await Product.create({ name: 'Tee', slug: 'tee', description: 'Test', category: 't-shirts', pricePiastres: 65000, variants: [{ size: 'M', color: 'Black', stock: 2 }] });
  order = await Order.create({ user: customer._id, idempotencyKey: randomUUID(), requestHash: 'test', status: 'confirmed',
    address: { name: 'Test Customer', phone: '01012345678', city: 'Cairo', governorate: 'Cairo', street: '12 Example street', country: 'EG' },
    items: [{ product: product._id, name: 'Tee', size: 'M', color: 'Black', quantity: 1, pricePiastres: 65000 }],
    subtotalPiastres: 65000, shippingPiastres: 5000, totalPiastres: 70000 });
  created = [];
  remote = { _id: 'delivery-1', trackingNumber: '12345678', businessReference: `YOME-${order.id}`, cod: 700, state: { code: 10, value: 'Pickup requested' } };
  client = {
    pickups: async () => ({ list: [{ _id: 'pickup-1', locationName: 'Studio', isDefault: true, address: { firstLine: 'Studio street', city: { name: 'Cairo' } }, contactPerson: { phone: 'private-contact' } }] }),
    cities: async () => ({ list: [{ _id: 'city-1', name: 'Cairo', nameAr: 'القاهرة', dropOffAvailability: true }, { _id: 'closed-city', name: 'Closed', dropOffAvailability: false }] }),
    districts: async () => [{ districtId: 'district-1', districtName: 'Maadi', zoneId: 'zone-1', dropOffAvailability: true }, { districtId: 'closed', districtName: 'Closed', dropOffAvailability: false }],
    createDelivery: async body => { created.push(body); return remote; }, delivery: async () => remote,
    estimate: async () => ({ shipmentFees: 55.5, vat: 7.77 }),
  };
  booking = { cityId: 'city-1', districtId: 'district-1', pickupLocationId: 'pickup-1', size: 'SMALL', notes: '', expectedTotalPiastres: 70000, confirm: true };
  savedKey = ''; verifiedKey = '';
  server = createApp({ bostaClientFactory: options => { if (options?.apiKey) verifiedKey = options.apiKey; return client; },
    bostaSettingsStore: { saveApiKey: async key => { savedKey = key; } } }).listen(0, '127.0.0.1');
  await new Promise(resolve => server.once('listening', resolve)); base = `http://127.0.0.1:${server.address().port}`;
});
afterEach(async () => { if (server) await new Promise(resolve => server.close(resolve)); });
after(async () => { if (mongoose.connection.name === dbName && dbName.startsWith('yome_bosta_test_')) await mongoose.connection.dropDatabase(); await mongoose.disconnect(); });
async function request(route, { body, method = body === undefined ? 'GET' : 'POST', cookie = adminCookie, headers = {} } = {}) {
  const response = await fetch(base + route, { method, headers: { 'Content-Type': 'application/json', 'X-Requested-With': 'TripleSeven', ...(cookie ? { Cookie: cookie } : {}), ...headers }, ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
  return { status: response.status, body: await response.json() };
}
const route = () => `/api/admin/shipping/orders/${order.id}`;

test('Bosta routes require an admin and reject cross-origin booking before external calls', async () => {
  assert.equal((await request('/api/admin/shipping/setup', { cookie: '' })).status, 401);
  assert.equal((await request('/api/admin/shipping/setup', { cookie: customerCookie })).status, 403);
  assert.equal((await request(`${route()}/book`, { body: booking, headers: { Origin: 'https://other.example' } })).status, 403);
  assert.equal(created.length, 0);
  const result = await request('/api/admin/shipping/connection', { body: {} });
  assert.equal(result.status, 200); assert.equal(result.body.cities.length, 1);
  assert.equal(JSON.stringify(result.body).includes('private-contact'), false);
});

test('connecting a key is admin-only, verifies read access before saving and never returns the credential', async () => {
  const url = '/api/admin/shipping/configuration', body = { apiKey: 'private-fake-key-123456' }, method = 'PUT';
  assert.equal((await request(url, { method, body, cookie: '' })).status, 401);
  assert.equal((await request(url, { method, body, cookie: customerCookie })).status, 403);
  assert.equal((await request(url, { method, body, headers: { Origin: 'https://other.example' } })).status, 403);
  assert.equal((await request(url, { method, body: { apiKey: 'bad\nkey' } })).status, 400);
  client.pickups = async () => { throw new BostaError('Key rejected', 502, true); };
  assert.equal((await request(url, { method, body })).status, 502); assert.equal(savedKey, '');
  client.pickups = async () => ({ list: [] });
  const result = await request(url, { method, body });
  assert.equal(result.status, 200); assert.equal(savedKey, body.apiKey); assert.equal(verifiedKey, body.apiKey);
  assert.equal(JSON.stringify(result.body).includes(body.apiKey), false); assert.equal(created.length, 0);
});

test('booking sends one parcel with server-owned customer details, exact COD in EGP and a unique business reference', async () => {
  const [a, b] = await Promise.all([request(`${route()}/book`, { body: booking }), request(`${route()}/book`, { body: booking })]);
  assert.deepEqual([a.status, b.status].sort(), [201, 409]); assert.equal(created.length, 1);
  assert.equal(created[0].cod, 700); assert.equal(created[0].goodsInfo.amount, 650);
  assert.equal(created[0].type, 10); assert.equal(created[0].uniqueBusinessReference, `YOME-${order.id}`);
  assert.equal(created[0].dropOffAddress.districtId, 'district-1'); assert.equal(created[0].receiver.phone, '01012345678');
  assert.equal(created[0].allowToOpenPackage, false);
  const result = a.status === 201 ? a : b;
  assert.equal(result.body.order.shipment.attemptToken, undefined);
  const queue = await request('/api/admin/shipping/orders');
  assert.equal(queue.status, 200); assert.equal(queue.body.orders[0].shipment.attemptToken, undefined);
});

test('wrong totals, unsupported districts, missing confirmation and unconfirmed orders never reach shipment creation', async () => {
  for (const changes of [{ expectedTotalPiastres: 1 }, { districtId: 'closed' }, { confirm: false }, { cod: 1 }, { cityId: '../escape' }])
    assert.ok((await request(`${route()}/book`, { body: { ...booking, ...changes } })).status >= 400);
  order.status = 'pending'; await order.save();
  assert.equal((await request(`${route()}/book`, { body: booking })).status, 409); assert.equal(created.length, 0);
});

test('an unconfirmed booking blocks duplicates and stock restoration, then reconciles only the matching shipment', async () => {
  client.createDelivery = async body => { created.push(body); throw new BostaError('Result unconfirmed.'); };
  assert.equal((await request(`${route()}/book`, { body: booking })).status, 502);
  assert.equal((await Order.findById(order.id)).shipment.bookingState, 'uncertain');
  assert.equal((await request(`${route()}/book`, { body: booking })).status, 409); assert.equal(created.length, 1);
  const cancel = await request(`/api/admin/orders/${order.id}/status`, { method: 'PATCH', body: { status: 'cancelled' } });
  assert.equal(cancel.status, 409); assert.equal((await Product.findById(product.id)).variants[0].stock, 2);
  remote.businessReference = 'OTHER-ORDER';
  assert.equal((await request(`${route()}/sync`, { body: { trackingNumber: '12345678' } })).status, 409);
  remote.businessReference = `YOME-${order.id}`; remote.state = { code: 45, value: 'Delivered' }; remote.shipmentFees = 63.95;
  const synced = await request(`${route()}/sync`, { body: { trackingNumber: '12345678' } });
  assert.equal(synced.status, 200); assert.equal(synced.body.order.shipment.carrierFeePiastres, 6395);
  assert.equal(synced.body.order.shipment.bookingState, 'created');
  assert.equal(synced.body.order.status, 'confirmed'); assert.equal(synced.body.order.paymentStatus, 'unpaid');
});

test('a definitive provider rejection allows a corrected booking and no customer rate is invented by the estimate', async () => {
  client.createDelivery = async () => { throw new BostaError('Rejected', 502, true); };
  assert.equal((await request(`${route()}/book`, { body: booking })).status, 502);
  assert.equal((await Order.findById(order.id)).shipment.bookingState, 'rejected');
  const quote = await request(`${route()}/estimate`, { body: { cityId: 'city-1', pickupLocationId: 'pickup-1' } });
  assert.equal(quote.status, 200); assert.equal(quote.body.customerShippingPiastres, 5000);
  assert.deepEqual(quote.body.fees, [{ label: 'shipmentFees', value: 55.5 }, { label: 'vat', value: 7.77 }]);
  assert.equal((await Order.findById(order.id)).shippingPiastres, 5000);
  client.createDelivery = async body => { created.push(body); return remote; };
  assert.equal((await request(`${route()}/book`, { body: booking })).status, 201);
});
