import mongoose from 'mongoose';

const visitSchema = new mongoose.Schema({
  _id: String,
  visitorHash: { type: String, required: true },
  day: { type: String, required: true },
  startedAt: { type: Date, required: true },
  lastSeenAt: { type: Date, required: true },
  landingPage: { type: String, required: true },
  source: { type: String, required: true },
  device: { type: String, enum: ['desktop', 'mobile', 'tablet'], required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });
visitSchema.index({ startedAt: 1 });
visitSchema.index({ lastSeenAt: -1 });
export const VisitorSession = mongoose.model('VisitorSession', visitSchema);

const viewSchema = new mongoose.Schema({
  _id: String,
  sessionHash: { type: String, required: true },
  visitorHash: { type: String, required: true },
  day: { type: String, required: true },
  page: { type: String, required: true },
  occurredAt: { type: Date, required: true },
  expiresAt: { type: Date, required: true, expires: 0 },
}, { versionKey: false });
viewSchema.index({ occurredAt: 1, page: 1 });
export const PageView = mongoose.model('PageView', viewSchema);
