const test = require('node:test');
const assert = require('node:assert');
const bcrypt = require('bcryptjs');

// Set before app.js loads backend/.env, which never overrides existing values
process.env.JWT_SECRET = 'test-only-secret';
process.env.ADMIN_PASSWORD_HASH = bcrypt.hashSync('test-only-password', 4);
const app = require('../app');
const { setEnv, passwordProblem } = require('../scripts/setAdminPassword');

// Every request here is read-only or rejected, so the database is never written
async function withServer(t) {
  const server = app.listen(0);
  t.after(() => server.close());
  return (method, path, { token, body } = {}) => fetch(`http://127.0.0.1:${server.address().port}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token && { Authorization: `Bearer ${token}` }) },
    ...(body && { body: JSON.stringify(body) })
  });
}

const PROTECTED = [
  ['POST', '/api/products'], ['POST', '/api/products/bulk'], ['PUT', '/api/products/x'],
  ['PATCH', '/api/products/x'], ['DELETE', '/api/products/x'],
  ['POST', '/api/solutions'], ['PUT', '/api/solutions/x'], ['DELETE', '/api/solutions/x'],
  ['GET', '/api/inquiries'], ['DELETE', '/api/inquiries/x'], ['DELETE', '/api/inquiries'],
  ['POST', '/api/brands']
];

test('admin routes refuse requests without a valid token', async (t) => {
  const call = await withServer(t);
  for (const [method, path] of PROTECTED) {
    assert.strictEqual((await call(method, path)).status, 401, `${method} ${path}`);
    assert.strictEqual((await call(method, path, { token: 'forged' })).status, 401, `${method} ${path} forged`);
  }
});

test('visitors can still read the catalog and send an inquiry', async (t) => {
  const call = await withServer(t);
  for (const path of ['/api/products', '/api/solutions', '/api/brands']) {
    assert.strictEqual((await call('GET', path)).status, 200, path);
  }
  // An empty inquiry reaches the validator (400), not the login guard (401)
  assert.strictEqual((await call('POST', '/api/inquiries', { body: {} })).status, 400);
});

test('login accepts only the configured password', async (t) => {
  const call = await withServer(t);
  const login = (password, username = 'lookman@lookmanai.com') =>
    call('POST', '/api/auth/login', { body: { username, password } });

  const good = await login('test-only-password');
  assert.strictEqual(good.status, 200);
  const { token } = await good.json();
  assert.strictEqual((await call('GET', '/api/inquiries', { token })).status, 200);

  assert.strictEqual((await login('wrong-password')).status, 401);
  assert.strictEqual((await login('test-only-password', 'someone@else.com')).status, 401);
  assert.strictEqual((await login(['test-only-password'])).status, 400);

  process.env.ADMIN_PASSWORD_HASH = '';
  assert.strictEqual((await login('test-only-password')).status, 503);
});

test('password script', () => {
  assert.strictEqual(setEnv('A=1', 'B', 'x$y'), 'A=1\nB=x$y\n');
  assert.strictEqual(setEnv('B=old\nA=1\n', 'B', '$2a$12$z'), 'B=$2a$12$z\nA=1\n');
  assert.match(passwordProblem('short'), /12 characters/);
  assert.match(passwordProblem('MyLookman-pass-1'), /guess/);
  assert.strictEqual(passwordProblem('correct horse battery'), '');
});
