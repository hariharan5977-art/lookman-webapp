const test = require('node:test');
const assert = require('node:assert');

test('the product list leaves the PDFs in the database before it sorts', async () => {
  const stub = (file, exports) => { require.cache[require.resolve(file)] = { exports }; };
  let pipeline;
  stub('../config/db', { isMongoConnected: () => true, writeLocalDb: () => {} });
  stub('../models/Product', { aggregate: async stages => { pipeline = stages; return [{ id: 'A' }, { id: 'B' }]; } });
  stub('../models/DeletedItem', { find: () => ({ lean: async () => [{ identifier: 'b' }] }) });

  const { getProducts } = require('../controllers/productController');
  let body;
  await getProducts({ query: {} }, { json: data => { body = data; } });

  assert.deepStrictEqual(pipeline.map(s => Object.keys(s)[0]), ['$match', '$set', '$sort']);
  assert.strictEqual(body.source, 'mongodb');
  assert.deepStrictEqual(body.products, [{ id: 'A' }]);
});
