const test = require('node:test');
const assert = require('node:assert');
process.env.JWT_SECRET = 'test-only-secret';
const app = require('../app');
const { validateText, validateImage, validateLayout } = require('../controllers/contentController');

test('validateText', () => {
  assert.strictEqual(validateText({ from: 'Our Impact', to: 'Our Results' }), '');
  assert.match(validateText({ from: '', to: 'x' }), /1 to 500/);
  assert.match(validateText({ from: 'x'.repeat(501), to: 'x' }), /1 to 500/);
  assert.match(validateText({ from: 'x', to: '  ' }), /cannot be empty/);
  assert.match(validateText({ from: 'x', to: 'y'.repeat(2001) }), /2000/);
  assert.match(validateText({ from: 'x' }), /both needed/);
});

test('validateImage', () => {
  const ok = { from: '/lookman_logo.png', image: 'data:image/png;base64,AAAA' };
  assert.strictEqual(validateImage(ok), '');
  for (const from of ['', 'data:image/png;base64,AAAA', 'blob:http://x/1', 'x'.repeat(501)]) {
    assert.match(validateImage({ ...ok, from }), /no fixed address/);
  }
  for (const image of ['', 'javascript:alert(1)', 'data:image/svg+xml;base64,AAAA', 'data:image/png;base64,<b>', `data:image/png;base64,${'A'.repeat(2800000)}`]) {
    assert.match(validateImage({ ...ok, image }), /JPG, PNG or WebP/);
  }
});

test('validateLayout', () => {
  assert.strictEqual(validateLayout({ hidden: [], orders: {} }), '');
  assert.strictEqual(validateLayout({ hidden: ['home:impact', 'slide:/a.png'], orders: { home: ['impact', 'stories'] } }), '');
  for (const bad of [
    undefined,
    { hidden: 'x', orders: {} },
    { hidden: [1], orders: {} },
    { hidden: [], orders: [] },
    { hidden: [], orders: { 'Bad Page': [] } },
    { hidden: [], orders: { home: [''] } },
    { hidden: Array(201).fill('a'), orders: {} }
  ]) {
    assert.match(validateLayout(bad), /not valid/);
  }
});

test('anyone can read the edited content, but only an admin can change it', async (t) => {
  const server = app.listen(0);
  t.after(() => server.close());
  const url = `http://127.0.0.1:${server.address().port}/api/content`;
  const read = await fetch(url);
  assert.strictEqual(read.status, 200);
  const content = await read.json();
  assert.ok(Array.isArray(content.texts) && Array.isArray(content.images) && Array.isArray(content.layout.hidden));
  assert.strictEqual((await fetch(`${url}/image/nothing`)).status, 404);
  assert.strictEqual((await fetch(`${url}/text`, { method: 'PUT' })).status, 401);
  assert.strictEqual((await fetch(`${url}/text?from=x`, { method: 'DELETE' })).status, 401);
  assert.strictEqual((await fetch(`${url}/image`, { method: 'PUT' })).status, 401);
  assert.strictEqual((await fetch(`${url}/image?from=x`, { method: 'DELETE' })).status, 401);
  assert.strictEqual((await fetch(`${url}/layout`, { method: 'PUT' })).status, 401);
});
