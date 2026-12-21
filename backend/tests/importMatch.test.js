const test = require('node:test');
const assert = require('node:assert');
const { matchUpdates } = require('../controllers/importMatch');

const existing = [{ id: 'old', brand: 'Color On', model: 'CO-1', specs: { sensor: 'stored', audio: 'stored' } }];
const row = (id, extra) => ({ id, brand: 'Color On', model: 'CO-1', productCode: 'CO-1', description: 'new', ...extra });
const run = (rows, incoming = rows.map(() => ({ filledIn: [] }))) => matchUpdates(rows, incoming, existing);

test('update import matches by brand and product code', () => {
  const { rows, matches } = run([row('a', {
    productCode: 'co-1', price: 0, driveLink: '', datasheetPdf: '', datasheetPdfName: 'x.pdf',
    image: '/color_on_bullet_hd.png', keyFeatures: []
  })]);
  assert.deepStrictEqual(matches, { a: 'old' });
  // blank and filler fields are left out, so the stored ones survive
  assert.deepStrictEqual(rows[0], { id: 'old', brand: 'Color On', model: 'CO-1', productCode: 'co-1', description: 'new' });
});

test('update import changes only what the datasheet gave', () => {
  const { rows } = run(
    [row('a', { description: 'filler', category: 'HD IP Camera', categories: ['HD IP Camera'], specs: { sensor: 'filler', audio: 'from sheet' } })],
    [{ filledIn: ['description', 'category', 'sensor'] }]
  );
  assert.deepStrictEqual(rows[0], { id: 'old', brand: 'Color On', model: 'CO-1', productCode: 'CO-1', specs: { sensor: 'stored', audio: 'from sheet' } });
});

test('update import never overwrites on a different brand or a guessed code', () => {
  assert.deepStrictEqual(run([row('a', { brand: 'Other' })]).matches, {});
  assert.deepStrictEqual(run([row('a')], [{ filledIn: ['productCode'] }]).matches, {});
  assert.deepStrictEqual(run([row('a')], [{}]).matches, {}); // older page: nothing says what is filler
  // a second row with the same code is added instead of replacing the first
  assert.deepStrictEqual(run([row('a'), row('b')]).matches, { a: 'old' });
});
