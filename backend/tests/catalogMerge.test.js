const test = require('node:test');
const assert = require('node:assert');

const builtIns = [{ id: 'CO-1', model: 'CO-1' }, { id: 'CO-2', model: 'CO-2' }];

test('catalog merge shows each camera once without dropping real products', async () => {
  const { mergeCatalog } = await import('../../frontend/src/controllers/catalogMerge.js');
  const ids = (...args) => mergeCatalog(...args).map(p => p.id);
  const db = [{ id: 'prod_1', model: 'CO-1', brand: 'Color On' }];

  assert.deepStrictEqual(ids([], db, builtIns), ['prod_1', 'CO-2']);
  // what the database record has none of still comes from the built-in; what it has wins
  const rich = [{ id: 'CO-1', model: 'CO-1', keyFeatures: ['built-in'] }];
  assert.deepStrictEqual(mergeCatalog([], [{ ...db[0], keyFeatures: [] }], rich)[0].keyFeatures, ['built-in']);
  assert.deepStrictEqual(mergeCatalog([], [{ ...db[0], keyFeatures: ['own'] }], rich)[0].keyFeatures, ['own']);
  // a cached copy of a built-in gives way to the database record
  assert.deepStrictEqual(ids([builtIns[0]], db, builtIns), ['prod_1', 'CO-2']);
  // a cached copy never hides what the database holds
  assert.strictEqual(mergeCatalog([{ id: 'prod_1', model: 'CO-1', datasheetPdf: 'old' }], [{ ...db[0], datasheetPdf: 'new' }], builtIns)[0].datasheetPdf, 'new');
  // database offline: built-ins and cached edits still show
  assert.deepStrictEqual(ids([builtIns[0]], [], builtIns), ['CO-1', 'CO-2']);
  // same code under another brand, or twice in the database, stays
  assert.deepStrictEqual(ids([], [{ id: 'x', model: 'CO-1', brand: 'Other' }], builtIns), ['x', 'CO-1', 'CO-2']);
  assert.deepStrictEqual(ids([], [...db, { id: 'prod_2', model: 'CO-1' }], builtIns), ['prod_1', 'prod_2', 'CO-2']);
});
