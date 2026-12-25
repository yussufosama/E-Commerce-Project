import { after, before, beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import mongoose from 'mongoose';
import { importLocalDatabase } from '../scripts/local-store.js';

const prefix = `yome_local_test_${randomUUID().replaceAll('-', '')}`;
const sourceName = `${prefix}_source`;
const targetName = `${prefix}_target`;
let client, source, target;
before(async () => {
  assert.ok(process.env.TEST_MONGODB_URI, 'Use the isolated test replica set.');
  client = new mongoose.mongo.MongoClient(process.env.TEST_MONGODB_URI);
  await client.connect();
  source = client.db(sourceName);
  target = client.db(targetName);
});
beforeEach(async () => {
  await Promise.all([source.dropDatabase(), target.dropDatabase()]);
});
after(async () => {
  if (client) {
    await Promise.all([source.dropDatabase(), target.dropDatabase()]);
    await client.close();
  }
});

test('local import preserves account credentials, verification dates and IDs; restart retains newer local changes', async () => {
  const account = { _id: new mongoose.Types.ObjectId(), email: 'owner@example.test', emailVerified: false, passwordHash: 'existing-hash', verificationHash: 'a'.repeat(64), verificationExpiresAt: new Date(Date.now() + 600000) };
  const order = { _id: new mongoose.Types.ObjectId(), user: account._id, items: [{ size: 'M', quantity: 1 }], createdAt: new Date() };
  await source.collection('users').insertOne(account);
  await source.collection('orders').insertOne(order);
  const profile = { uri: process.env.TEST_MONGODB_URI, name: sourceName };
  assert.deepEqual(await importLocalDatabase(profile, client, targetName), { imported: true, documents: 2 });
  assert.deepEqual(await target.collection('users').findOne({ _id: account._id }), account);
  assert.deepEqual(await target.collection('orders').findOne({ _id: order._id }), order);
  await target.collection('users').updateOne({ _id: account._id }, { $set: { emailVerified: true } });
  assert.deepEqual(await importLocalDatabase(profile, client, targetName), { reused: true });
  assert.equal((await target.collection('users').findOne({ _id: account._id })).emailVerified, true);
  assert.deepEqual(await source.collection('users').findOne({ _id: account._id }), account);
  assert.equal(await target.collection('users').countDocuments(), 1);
});

test('failed local import rolls back earlier batches and refuses to overwrite an unmarked database', async () => {
  const accounts = Array.from({ length: 202 }, (_, i) => ({ email: `user-${i === 201 ? 199 : i}@example.test` }));
  await source.collection('users').insertMany(accounts);
  await target.collection('users').createIndex({ email: 1 }, { unique: true });
  const profile = { uri: process.env.TEST_MONGODB_URI, name: sourceName };
  await assert.rejects(importLocalDatabase(profile, client, targetName), error => error.code === 11000);
  assert.equal(await target.collection('users').countDocuments(), 0);
  assert.equal(await target.collection('_yome_local_setup').countDocuments(), 0);
  assert.equal(await source.collection('users').countDocuments(), 202);
  await target.collection('users').insertOne({ email: 'already-local@example.test' });
  await assert.rejects(importLocalDatabase(profile, client, targetName), /No existing data was overwritten/);
  assert.equal(await target.collection('users').countDocuments(), 1);
});
