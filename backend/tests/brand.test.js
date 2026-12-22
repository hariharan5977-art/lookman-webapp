const test = require('node:test');
const assert = require('node:assert');
process.env.JWT_SECRET = 'test-only-secret';
const jwt = require('jsonwebtoken');
const app = require('../app');
const { validateBrand, cleanCategories } = require('../controllers/brandController');

test('validateBrand', () => {
  const ok = { name: 'Test Vision', description: 'Cameras', logo: '' };
  assert.strictEqual(validateBrand(ok, []), '');
  assert.match(validateBrand(ok, [{ name: 'test-vision' }]), /already exists/);
  assert.match(validateBrand({ ...ok, name: 'color on' }, []), /already exists/);
  assert.match(validateBrand({ ...ok, name: 'Automation' }, []), /already exists/);
  assert.match(validateBrand({ ...ok, name: 'Secura' }, []), /hidden/);
  assert.match(validateBrand({ ...ok, name: '!!!' }, []), /name is required/);
  assert.match(validateBrand({ ...ok, description: '' }, []), /Description/);
  assert.match(validateBrand({ ...ok, logo: 'javascript:alert(1)' }, []), /Logo/);
});

test('cleanCategories', () => {
  assert.deepStrictEqual(cleanCategories(undefined), { categories: [] });
  assert.deepStrictEqual(cleanCategories([{ name: ' Dome ', subcategories: ['2MP', ' ', '4MP '] }]).categories, [{ name: 'Dome', subcategories: ['2MP', '4MP'] }]);
  for (const bad of [
    'Dome', [{ name: '' }], [{ name: 'Contact' }], [{ name: 'A>B' }],
    [{ name: 'Dome' }, { name: 'dome' }], [{ name: 'Dome', subcategories: ['2MP', '2mp'] }]
  ]) assert.ok(cleanCategories(bad).error, JSON.stringify(bad));
});

test('changing a brand needs an admin token', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const res = await fetch(`http://127.0.0.1:${server.address().port}/api/brands/x`, { method: 'PUT' });
  assert.strictEqual(res.status, 401);
});

test('creating a brand needs an admin token', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const post = async (token) => (await fetch(`http://127.0.0.1:${server.address().port}/api/brands`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    body: '{}'
  })).status;
  assert.strictEqual(await post(), 401);
  assert.strictEqual(await post(jwt.sign({}, 'wrong-secret')), 401);
  assert.strictEqual(await post(jwt.sign({}, 'test-only-secret')), 400);
});
