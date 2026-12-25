import mongoose from 'mongoose';
const schema = new mongoose.Schema({
  _id: { type: String, default: 'storefront' },
  draft: { type: mongoose.Schema.Types.Mixed, required: true },
  published: { type: mongoose.Schema.Types.Mixed, required: true },
  revision: { type: Number, default: 0 },
  publishedAt: { type: Date, default: null },
}, { timestamps: true });
export const Site = mongoose.model('Site', schema);
export const Media = mongoose.model('Media', new mongoose.Schema({
  _id: { type: String }, contentType: { type: String, required: true },
  data: { type: Buffer, required: true, select: false }, name: { type: String, maxlength: 120 },
  uploadedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
}, { timestamps: true }));
