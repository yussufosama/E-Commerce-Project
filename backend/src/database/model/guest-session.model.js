import mongoose from 'mongoose';
import { cartItemSchema } from './cart.model.js';

// An anonymous browser capability, never a user account or an email identity.
const schema = new mongoose.Schema({
  tokenHash: { type: String, required: true, unique: true },
  items: { type: [cartItemSchema], default: [] },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { timestamps: true, optimisticConcurrency: true });
export const GuestSession = mongoose.model('GuestSession', schema);
