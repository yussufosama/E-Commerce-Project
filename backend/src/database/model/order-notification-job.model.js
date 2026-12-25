import mongoose from 'mongoose';

const schema = new mongoose.Schema({
  order: { type: mongoose.Schema.Types.ObjectId, ref: 'Order', required: true, unique: true },
  attempts: { type: Number, default: 0 },
  availableAt: { type: Date, default: Date.now },
  expiresAt: { type: Date, default: () => new Date(Date.now() + 14 * 86400000), expires: 0 },
  status: { type: String, enum: ['pending', 'failed'], default: 'pending' },
}, { timestamps: true });
schema.index({ status: 1, availableAt: 1, attempts: 1 });

export const OrderNotificationJob = mongoose.model('OrderNotificationJob', schema);
