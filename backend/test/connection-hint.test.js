import { test } from 'node:test';
import assert from 'node:assert/strict';
import { databaseErrorHint } from '../src/database/connection-hint.js';
import { databaseUri } from '../src/database/connection.js';

const host = 'db.example.test/yome';
const parse = { name: 'MongoParseError' };

test('database errors name the problem and never reveal the password', () => {
  for (const [uri, expected] of [
    [`mongodb+srv://app:s3cret-x@y@${host}`, /exactly one @/],
    [` mongodb+srv://app:s3cret-x@${host}`, /space/],
    [`"mongodb+srv://app:s3cret-x@${host}"`, /quote marks/],
    [`mongodb+srv://app:s3cret-x/y@${host}`, /special character/],
    ['s3cret-x', /does not start with/],
    [`mongodb+srv://app:PASSWORD@${host}`, /placeholder/],
  ]) {
    const hint = databaseErrorHint(parse, uri);
    assert.match(hint, expected);
    assert.doesNotMatch(hint, /s3cret|example/);
  }
  assert.match(databaseErrorHint({ name: 'MongoServerError', code: 8000 }, `mongodb+srv://app:s3cret-x@${host}`), /password in MONGODB_URI is wrong/);
});

test('a separate password fills the placeholder and is escaped', () => {
  assert.equal(databaseUri(`mongodb+srv://app:PASSWORD@${host}`, ' a@b/$& '), `mongodb+srv://app:a%40b%2F%24%26@${host}`);
  assert.equal(databaseUri(`mongodb+srv://app:own@${host}`, 'other'), `mongodb+srv://app:own@${host}`);
  assert.equal(databaseUri('mongodb://127.0.0.1/x', ''), 'mongodb://127.0.0.1/x');
});
