const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');
const { toApiPath } = require('../netlify/functions/api');
const { writeLocalDb } = require('../config/db');

test('both address forms reach the same API route', () => {
  for (const asked of ['/api/banners/x', '/.netlify/functions/api/banners/x']) {
    assert.strictEqual(toApiPath(asked), '/api/banners/x');
  }
  assert.strictEqual(toApiPath('/.netlify/functions/api/'), '/api');
});

test('without a database a failed local save is reported', () => {
  assert.throws(() => writeLocalDb(path.join(__dirname, 'no-such-folder', 'db.json'), {}), /ENOENT/);
});

test('imports are split to fit the host request limit', async () => {
  const { importBatches } = await import(pathToFileURL(path.join(__dirname, '../../frontend/src/controllers/importBatches.js')));
  const sizes = (rows) => importBatches(rows, 40).map(b => b.length);
  assert.deepStrictEqual(sizes(['a', 'b'].map(x => x.repeat(10))), [2]);
  assert.deepStrictEqual(sizes([30, 30, 100, 5].map(n => 'x'.repeat(n))), [1, 1, 1, 1]);
  assert.deepStrictEqual(importBatches([]), []);
});
