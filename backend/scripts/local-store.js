import { spawn } from 'node:child_process';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { parseEnv } from 'node:util';
import { fileURLToPath } from 'node:url';
import mongoose from 'mongoose';

const backend = fileURLToPath(new URL('../', import.meta.url));
const directory = path.join(backend, '.local-mongo');
const statePath = path.join(directory, 'state.json');
const port = 27018;
const replicaSet = 'yomeLocal';
const delay = ms => new Promise(resolve => setTimeout(resolve, ms));

function mongoExecutable() {
  if (process.env.MONGOD_BINARY) return process.env.MONGOD_BINARY;
  const installed = path.join(process.env.ProgramFiles || 'C:\\Program Files', 'MongoDB', 'Server');
  if (process.platform === 'win32' && existsSync(installed)) {
    for (const version of readdirSync(installed).sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))) {
      const binary = path.join(installed, version, 'bin', 'mongod.exe');
      if (existsSync(binary)) return binary;
    }
  }
  return 'mongod';
}

function sourceProfile() {
  const filename = path.join(backend, '.env.local');
  const uri = existsSync(filename) ? parseEnv(readFileSync(filename, 'utf8')).MONGODB_URI : process.env.MONGODB_URI;
  if (!uri) return null;
  try {
    const parsed = new URL(uri);
    if (parsed.protocol !== 'mongodb:' || !['127.0.0.1', 'localhost', '[::1]'].includes(parsed.hostname) || Number(parsed.port || 27017) === port) return null;
    const name = decodeURIComponent(parsed.pathname.slice(1));
    if (!/^[a-zA-Z0-9_-]+$/.test(name)) return null;
    return { uri, name };
  } catch { return null; }
}

// The source database is read-only. A single target transaction prevents a
// partially imported account database from being used after interruption.
export async function importLocalDatabase(source, targetClient, databaseName) {
  const target = targetClient.db(databaseName);
  const marker = target.collection('_yome_local_setup');
  if (await marker.findOne({ _id: 'initial-import-v1' })) return { reused: true };
  const existing = await target.listCollections({}, { nameOnly: true }).toArray();
  for (const collection of existing) {
    if (await target.collection(collection.name).countDocuments({}, { limit: 1 })) {
      throw new Error('The new local database contains data without an import marker. No existing data was overwritten.');
    }
  }
  if (!source) {
    await marker.insertOne({ _id: 'initial-import-v1', createdAt: new Date(), imported: false });
    return { imported: false, documents: 0 };
  }
  const original = new mongoose.mongo.MongoClient(source.uri, { serverSelectionTimeoutMS: 5000 });
  try {
    await original.connect();
    const originalDb = original.db(source.name);
    const collections = await originalDb.listCollections({ type: 'collection' }, { nameOnly: true }).toArray();
    const names = collections.map(c => c.name).filter(name => !name.startsWith('system.') && name !== '_yome_local_setup');
    for (const name of [...names, '_yome_local_setup']) {
      if (!existing.some(c => c.name === name)) await target.createCollection(name);
    }
    let documents = 0;
    const session = targetClient.startSession();
    try {
      await session.withTransaction(async () => {
        documents = 0;
        for (const name of names) {
          let batch = [];
          for await (const record of originalDb.collection(name).find({})) {
            batch.push(record);
            if (batch.length === 200) {
              await target.collection(name).insertMany(batch, { session });
              documents += batch.length;
              batch = [];
            }
          }
          if (batch.length) {
            await target.collection(name).insertMany(batch, { session });
            documents += batch.length;
          }
        }
        await marker.insertOne({ _id: 'initial-import-v1', createdAt: new Date(), imported: true, documents }, { session });
      });
    } finally { await session.endSession(); }
    return { imported: true, documents };
  } finally { await original.close(); }
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length && !(args.length === 2 && args[0] === '--make-admin')) {
    throw new Error('Use npm run local or npm run make-admin:local -- your-email@example.com.');
  }
  await mkdir(directory, { recursive: true });
  const source = sourceProfile();
  const saved = existsSync(statePath) ? JSON.parse(readFileSync(statePath, 'utf8')) : null;
  const databaseName = saved?.databaseName || source?.name || 'yome';
  if (!/^[a-zA-Z0-9_-]+$/.test(databaseName)) throw new Error('Invalid local database name.');
  const directUri = `mongodb://127.0.0.1:${port}/?directConnection=true`;
  let daemon;
  let direct;
  let client;
  let application;
  let stopping = false;
  const stopApplication = () => {
    stopping = true;
    if (application && application.exitCode === null) application.kill('SIGTERM');
  };
  process.once('SIGINT', stopApplication);
  process.once('SIGTERM', stopApplication);
  try {
    direct = new mongoose.mongo.MongoClient(directUri, { serverSelectionTimeoutMS: 500 });
    try { await direct.connect(); }
    catch {
      await direct.close();
      direct = null;
      daemon = spawn(mongoExecutable(), ['--dbpath', directory, '--bind_ip', '127.0.0.1', '--port', String(port), '--replSet', replicaSet, '--logpath', path.join(directory, 'mongo.log'), '--logappend', '--oplogSize', '128'], { windowsHide: true, stdio: 'ignore' });
      let launchError;
      daemon.on('error', () => { launchError = true; });
      for (let attempt = 0; attempt < 40; attempt++) {
        if (launchError || daemon.exitCode !== null) throw new Error('Local MongoDB could not start. Install mongod or set MONGOD_BINARY; check backend/.local-mongo/mongo.log.');
        direct = new mongoose.mongo.MongoClient(directUri, { serverSelectionTimeoutMS: 500 });
        try { await direct.connect(); break; }
        catch { await direct.close(); direct = null; await delay(200); }
      }
      if (!direct) throw new Error('Local MongoDB did not become available.');
    }
    let hello = await direct.db('admin').command({ hello: 1 });
    if (!hello.setName) {
      if (!daemon || !hello.isreplicaset) throw new Error('Port 27018 is occupied by another MongoDB setup. It was left unchanged.');
      await direct.db('admin').command({ replSetInitiate: { _id: replicaSet, members: [{ _id: 0, host: `127.0.0.1:${port}` }] } });
    } else if (hello.setName !== replicaSet) throw new Error('Port 27018 belongs to a different replica set. It was left unchanged.');
    for (let attempt = 0; attempt < 80; attempt++) {
      if (stopping) throw new Error('Local startup stopped.');
      hello = await direct.db('admin').command({ hello: 1 });
      if (hello.isWritablePrimary && hello.setName === replicaSet) break;
      if (attempt === 79) throw new Error('Local database transactions are not ready.');
      await delay(200);
    }
    const uri = `mongodb://127.0.0.1:${port}/${databaseName}?replicaSet=${replicaSet}`;
    client = new mongoose.mongo.MongoClient(uri, { serverSelectionTimeoutMS: 5000 });
    await client.connect();
    const imported = await importLocalDatabase(source, client, databaseName);
    await writeFile(statePath, JSON.stringify({ databaseName, port, replicaSet }, null, 2) + '\n');
    console.log(imported.reused ? 'Local database ready; existing YOME data retained.' : `Local database ready; ${imported.documents} existing records preserved. Original database left unchanged.`);
    const env = { ...process.env, MONGODB_URI: uri, NODE_ENV: 'development', HOST: '127.0.0.1', PORT: '5000', APP_ORIGIN: 'http://127.0.0.1:5000', TRUSTED_PROXY_IPS: '' };
    const command = args.length ? ['scripts/make-admin.js', args[1]] : ['src/main.js'];
    application = spawn(process.execPath, command, { cwd: backend, env, stdio: 'inherit', windowsHide: true });
    process.exitCode = await new Promise((resolve, reject) => {
      application.once('error', reject);
      application.once('exit', code => resolve(code ?? 1));
    });
  } finally {
    process.removeListener('SIGINT', stopApplication);
    process.removeListener('SIGTERM', stopApplication);
    if (daemon && daemon.exitCode === null && direct) {
      try { await direct.db('admin').command({ shutdown: 1 }); } catch { /* Successful shutdown closes the connection. */ }
    }
    await client?.close();
    await direct?.close();
    if (daemon && daemon.exitCode === null) await Promise.race([new Promise(resolve => daemon.once('exit', resolve)), delay(5000)]);
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message.startsWith('Local ') || error.message.startsWith('Port ') || error.message.startsWith('Use ') || error.message.startsWith('The new ') ? error.message : 'Local store setup failed. Existing data was retained; check MongoDB availability and local configuration.');
    process.exitCode = 1;
  });
}
