import mongoose from 'mongoose';

// Fail promptly instead of leaving requests waiting when MongoDB is unavailable.
mongoose.set('bufferTimeoutMS', 5000);

// MONGODB_PASSWORD may be stored separately; it fills the PASSWORD placeholder in MONGODB_URI.
export function databaseUri(uri = process.env.MONGODB_URI, password = process.env.MONGODB_PASSWORD) {
  if (!uri || !password?.trim()) return uri;
  return uri.replace(':PASSWORD@', () => `:${encodeURIComponent(password.trim())}@`);
}

export async function connectDatabase() {
  const uri = databaseUri();
  if (!uri) throw new Error('Set MONGODB_URI in backend/.env before starting.');
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 5000 });
}
