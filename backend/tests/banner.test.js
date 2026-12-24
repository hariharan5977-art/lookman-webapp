const test = require('node:test');
const assert = require('node:assert');
process.env.JWT_SECRET = 'test-only-secret';
const app = require('../app');
const { validateBanner, PAGES } = require('../controllers/bannerController');

test('validateBanner', () => {
  const ok = { title: '', image: 'data:image/jpeg;base64,AAAA' };
  assert.strictEqual(validateBanner(ok, 0), '');
  assert.match(validateBanner(ok, 10), /Delete one first/);
  assert.match(validateBanner({ ...ok, title: 'x'.repeat(121) }, 0), /120/);
  for (const image of ['', 'javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,<b>', `data:image/png;base64,${'A'.repeat(2800000)}`]) {
    assert.match(validateBanner({ ...ok, image }, 0), /JPG, PNG or WebP/);
  }
});

test('adding or deleting a banner needs an admin token', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/banners`;
  assert.strictEqual((await fetch(url, { method: 'POST' })).status, 401);
  assert.strictEqual((await fetch(`${url}/x`, { method: 'DELETE' })).status, 401);
});

test('banners are listed per page, and only for known pages', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/banners`;
  assert.deepStrictEqual(PAGES, ['home', 'catalog', 'solutions', 'brands', 'contact', 'about']);
  assert.strictEqual((await fetch(`${url}?page=nope`)).status, 400);
  for (const page of PAGES) assert.strictEqual((await fetch(`${url}?page=${page}`)).status, 200);
});
