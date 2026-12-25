import { randomUUID } from 'node:crypto';
import { Order } from '../../database/model/order.model.js';
import { fail, objectBody, pagination, validId } from '../../utils/http-error.js';
import { BostaError } from './bosta.client.js';

const providerId = value => typeof value === 'string' && /^[a-zA-Z0-9_-]{1,100}$/.test(value);
const trackingId = value => (typeof value !== 'number' || Number.isSafeInteger(value)) && /^\d{1,30}$/.test(String(value ?? ''));
const reference = id => `YOME-${id}`;
const sizes = ['SMALL', 'MEDIUM', 'LARGE'];

function providerList(data) {
  const list = Array.isArray(data) ? data : data?.list;
  if (!Array.isArray(list)) throw new BostaError('Bosta returned an unsupported list format. No shipment was created.');
  return list;
}

export async function connection(client) {
  const [pickupData, cityData] = await Promise.all([client.pickups(), client.cities()]);
  return {
    pickups: providerList(pickupData).filter(p => providerId(p._id)).map(p => ({
      id: p._id, name: String(p.locationName || 'Pickup location').slice(0, 150),
      address: String(p.address?.firstLine || '').slice(0, 300),
      city: String(p.address?.city?.name || '').slice(0, 100), isDefault: p.isDefault === true,
    })),
    cities: providerList(cityData).filter(c => providerId(c._id) && c.dropOffAvailability === true).map(c => ({
      id: c._id, name: String(c.name || '').slice(0, 100), nameAr: String(c.nameAr || '').slice(0, 100),
    })),
    // More locations can be managed in Bosta; never silently claim a partial list is complete.
    morePickupLocations: Number(pickupData?.pages || 1) > 1,
  };
}

export async function districts(client, cityId) {
  if (!providerId(cityId)) fail(400, 'Choose a valid Bosta city.');
  return providerList(await client.districts(cityId)).filter(d => providerId(d.districtId) && d.dropOffAvailability === true)
    .map(d => ({ id: d.districtId, name: String(d.districtName || '').slice(0, 150),
      nameAr: String(d.districtOtherName || '').slice(0, 150), zoneId: providerId(d.zoneId) ? d.zoneId : undefined }));
}

export async function shippingOrders(query) {
  const { page, limit } = pagination(query);
  const filter = { $or: [{ status: 'confirmed' }, { 'shipment.bookingState': { $exists: true } }] };
  const [orders, total] = await Promise.all([
    Order.find(filter).sort({ createdAt: -1, _id: -1 }).skip((page - 1) * limit).limit(limit)
      .select('-requestHash -idempotencyKey -__v -shipment.attemptToken').lean(),
    Order.countDocuments(filter),
  ]);
  return { orders, pagination: { page, limit, total, pages: Math.ceil(total / limit) } };
}

async function orderById(id) {
  if (!validId(id)) fail(400, 'Invalid order ID.');
  const order = await Order.findById(id);
  if (!order) fail(404, 'Order not found.');
  return order;
}

function input(body) {
  if (!objectBody(body, ['cityId', 'districtId', 'pickupLocationId', 'size', 'notes', 'expectedTotalPiastres', 'confirm'])
    || !providerId(body.cityId) || !providerId(body.districtId) || !providerId(body.pickupLocationId)
    || !sizes.includes(body.size) || typeof body.notes !== 'string' || body.notes.length > 500
    || !Number.isSafeInteger(body.expectedTotalPiastres) || body.confirm !== true) fail(400, 'Review the order, pickup location, delivery area, parcel size and total before booking.');
  return body;
}

function deliverySummary(data) {
  if (!providerId(data?._id) || !trackingId(data?.trackingNumber)) throw new BostaError('The shipment result is incomplete. Check Bosta before retrying.');
  return { deliveryId: data._id, trackingNumber: String(data.trackingNumber),
    stateCode: Number.isInteger(data.state?.code) ? data.state.code : undefined,
    stateName: String(data.state?.value || data.maskedState || '').slice(0, 150), syncedAt: new Date() };
}

export async function book(client, id, body) {
  const values = input(body);
  const order = await orderById(id);
  if (order.status !== 'confirmed') fail(409, 'Only a confirmed store order can be sent to Bosta.');
  if (order.shipment?.bookingState && order.shipment.bookingState !== 'rejected') fail(409, 'This order already has a booking or an unconfirmed attempt. Sync it or reconcile it with Bosta first.');
  if (order.totalPiastres !== values.expectedTotalPiastres) fail(409, 'The order total changed. Review the order again.');
  if (!Number.isSafeInteger(order.totalPiastres) || order.totalPiastres <= 0 || order.totalPiastres > 3000000
    || order.paymentStatus !== 'unpaid') fail(409, 'Bosta COD requires an unpaid amount above zero and no more than EGP 30,000.');
  if (typeof order.address?.street !== 'string' || order.address.street.trim().length < 6
    || !/^(?:\+20|0)1[0125]\d{8}$/.test(order.address.phone || '')
    || typeof order.address.name !== 'string' || !order.address.name.trim()) fail(400, 'Check the customer name, phone and full street address before booking.');
  const [setup, areas] = await Promise.all([connection(client), districts(client, values.cityId)]);
  const pickup = setup.pickups.find(p => p.id === values.pickupLocationId);
  const city = setup.cities.find(c => c.id === values.cityId);
  const district = areas.find(d => d.id === values.districtId);
  if (!pickup || !city || !district) fail(400, 'Select a pickup location from your account and a supported Bosta delivery district.');
  const businessReference = reference(id);
  const token = randomUUID();
  // Reserve once before calling an external system. There is no automatic POST retry.
  const claimed = await Order.findOneAndUpdate({ _id: id, status: 'confirmed', paymentStatus: 'unpaid', totalPiastres: values.expectedTotalPiastres,
    $or: [{ 'shipment.bookingState': { $exists: false } }, { 'shipment.bookingState': 'rejected' }] },
  { $set: { shipment: { provider: 'bosta', bookingState: 'creating', businessReference,
    attemptToken: token, attemptedAt: new Date(), pickupLocationId: pickup.id, city: city.name, district: district.name, size: values.size } } }, { returnDocument: 'after' });
  if (!claimed) fail(409, 'The order changed or another booking is already in progress. Refresh before continuing.');
  let remote;
  try {
    const [firstName, ...rest] = order.address.name.trim().split(/\s+/);
    remote = await client.createDelivery({ type: 10, businessReference, uniqueBusinessReference: businessReference,
      businessLocationId: pickup.id, allowToOpenPackage: false, cod: order.totalPiastres / 100,
      goodsInfo: { amount: order.subtotalPiastres / 100 }, notes: values.notes.trim(),
      specs: { size: values.size, packageType: 'Parcel', packageDetails: {
        itemsCount: order.items.reduce((sum, item) => sum + item.quantity, 0), description: 'YOME clothing order',
      } }, receiver: { firstName, lastName: rest.join(' '), fullName: order.address.name,
        phone: order.address.phone.replace(/^\+20/, '0') },
      dropOffAddress: { city: city.name, cityId: city.id, districtId: district.id, ...(district.zoneId ? { zoneId: district.zoneId } : {}),
        firstLine: order.address.street, isWorkAddress: false },
    });
    const summary = deliverySummary(remote);
    if (remote.businessReference && remote.businessReference !== businessReference) throw new BostaError('Bosta returned a different reference. Reconcile the shipment in Bosta.');
    return await Order.findOneAndUpdate({ _id: id, 'shipment.attemptToken': token }, { $set: {
      ...Object.fromEntries(Object.entries(summary).map(([key, value]) => [`shipment.${key}`, value])),
      'shipment.bookingState': 'created', 'shipment.lastError': '',
    } }, { returnDocument: 'after' });
  } catch (error) {
    // An interrupted/timeout result is NOT proof that Bosta failed to create it.
    const rejected = error instanceof BostaError && error.rejected;
    await Order.updateOne({ _id: id, 'shipment.attemptToken': token }, { $set: {
      'shipment.bookingState': rejected ? 'rejected' : 'uncertain',
      'shipment.lastError': rejected ? 'Bosta rejected the request. Review the details before trying again.'
        : 'Result unconfirmed. Check Bosta, then link the existing tracking number. Do not create another shipment.',
    } });
    throw error;
  }
}

export async function sync(client, id, body) {
  const order = await orderById(id);
  if (!objectBody(body, ['trackingNumber'])) fail(400, 'Provide only a Bosta tracking number.');
  const tracking = body.trackingNumber || order.shipment?.trackingNumber;
  if (!trackingId(tracking) || !order.shipment?.bookingState) fail(400, 'Choose a tracking number for an existing Bosta booking attempt.');
  const remote = await client.delivery(String(tracking));
  const summary = deliverySummary(remote);
  if (String(remote.businessReference) !== reference(id) || summary.trackingNumber !== String(tracking)
    || typeof remote.cod !== 'number' || Math.round(remote.cod * 100) !== order.totalPiastres
    || (order.shipment.deliveryId && order.shipment.deliveryId !== summary.deliveryId)) fail(409, 'That Bosta shipment does not match this YOME order and COD total.');
  // Tracking does not mark COD paid: delivery and payment settlement are separate.
  const fields = { ...summary, bookingState: 'created', lastError: '' };
  if (typeof remote.shipmentFees === 'number' && Number.isFinite(remote.shipmentFees) && remote.shipmentFees >= 0)
    fields.carrierFeePiastres = Math.round(remote.shipmentFees * 100);
  return Order.findOneAndUpdate({ _id: id, 'shipment.businessReference': reference(id) }, { $set:
    Object.fromEntries(Object.entries(fields).map(([key, value]) => [`shipment.${key}`, value])) }, { returnDocument: 'after' });
}

export async function estimate(client, id, body) {
  if (!objectBody(body, ['cityId', 'pickupLocationId']) || !providerId(body.cityId) || !providerId(body.pickupLocationId)) fail(400, 'Choose the Bosta pickup and destination city.');
  const order = await orderById(id);
  const setup = await connection(client);
  const pickup = setup.pickups.find(p => p.id === body.pickupLocationId);
  const city = setup.cities.find(c => c.id === body.cityId);
  if (!pickup?.city || !city) fail(400, 'The selected pickup needs a Bosta city before estimating rates.');
  const result = await client.estimate({ cod: String(order.totalPiastres / 100), pickupCity: pickup.city,
    dropOffCity: city.name, size: 'Normal', type: 'SEND' });
  // The pricing response has no published schema. Display only numeric provider
  // fee fields; do not guess a total or silently charge this as customer shipping.
  const fees = [];
  function collect(value, prefix = '', depth = 0) {
    if (depth > 4 || !value || typeof value !== 'object') return;
    for (const [key, entry] of Object.entries(value).slice(0, 40)) {
      if (!/^[a-zA-Z][a-zA-Z0-9_ ]{0,60}$/.test(key)) continue;
      const label = prefix ? `${prefix} / ${key}` : key;
      if (typeof entry === 'number' && Number.isFinite(entry) && entry >= 0) fees.push({ label, value: entry });
      else if (typeof entry === 'object') collect(entry, label, depth + 1);
    }
  }
  collect(result);
  if (!fees.length) throw new BostaError('Bosta returned no recognized numeric estimate. Check the rate in your Bosta dashboard.');
  return { fees: fees.slice(0, 30), customerShippingPiastres: order.shippingPiastres, currency: 'EGP' };
}
