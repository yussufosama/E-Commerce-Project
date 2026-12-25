import { Order } from '../../database/model/order.model.js';
import { OrderNotificationJob } from '../../database/model/order-notification-job.model.js';
import { mailConfigured, sendAccountEmail } from '../../config/mail.js';

const money = piastres => `EGP ${(piastres / 100).toFixed(2)}`;

function orderMessage(order) {
  const shortId = order._id.toString().slice(-8).toUpperCase();
  const lines = [
    `A new YOME order (#${shortId}) was placed.`,
    '',
    `Customer: ${order.address.name}`,
    `Phone: ${order.address.phone}`,
    `Email: ${order.user?.email || 'Not provided'}`,
    `Address: ${[order.address.street, order.address.city, order.address.governorate, order.address.postalCode].filter(Boolean).join(', ')}`,
    '',
    'Items:',
    ...order.items.map(item => `- ${item.name} / ${item.color} / ${item.size} × ${item.quantity} — ${money(item.pricePiastres * item.quantity)}`),
    '',
    `Items total: ${money(order.subtotalPiastres)}`,
    `Shipping: ${money(order.shippingPiastres)}`,
    `Cash to collect: ${money(order.totalPiastres)}`,
    `Payment: Cash on delivery`,
    `Placed: ${new Date(order.createdAt).toISOString()}`,
  ];
  return { subject: `New YOME order #${shortId}`, text: lines.join('\n') };
}

export function startOrderNotificationWorker({ recipient = process.env.ORDER_NOTIFICATION_EMAIL,
  configured = mailConfigured, sendMail = sendAccountEmail } = {}) {
  let running = null;
  async function deliver() {
    if (!configured() || !recipient) return;
    const job = await OrderNotificationJob.findOneAndUpdate(
      { status: 'pending', availableAt: { $lte: new Date() }, expiresAt: { $gt: new Date() }, attempts: { $lt: 8 } },
      { $inc: { attempts: 1 }, $set: { availableAt: new Date(Date.now() + 120000) } },
      { sort: { createdAt: 1 }, returnDocument: 'after' },
    );
    if (!job) return;
    try {
      const order = await Order.findById(job.order).populate('user', 'email').lean();
      if (order) await sendMail({ to: recipient, ...orderMessage(order) });
      await OrderNotificationJob.deleteOne({ _id: job._id });
    } catch {
      const delayMs = Math.min(30 * 60000, 60000 * (2 ** Math.max(0, job.attempts - 1)));
      await OrderNotificationJob.updateOne({ _id: job._id }, {
        $set: { availableAt: new Date(Date.now() + delayMs), ...(job.attempts >= 8 ? { status: 'failed' } : {}) },
      });
      console.error('New-order email could not be delivered; retry state retained.');
    }
  }
  const timer = setInterval(() => {
    if (!running) running = deliver().catch(() => console.error('Order notification worker unavailable.')).finally(() => { running = null; });
  }, 2000);
  timer.unref();
  return async () => { clearInterval(timer); if (running) await running; };
}
