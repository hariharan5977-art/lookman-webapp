const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { pathToFileURL } = require('url');

test("another brand's product code is shown as written", async () => {
  // loaded by the frontend's build tool, which understands the app's import style
  const frontend = path.join(__dirname, '../../frontend');
  const { runnerImport } = await import(pathToFileURL(path.join(frontend, 'node_modules/vite/dist/node/index.js')));
  const { resolveProductCode } = (await runnerImport(path.join(frontend, 'src/controllers/productUtils.js'), { root: frontend, configFile: false })).module;
  const name = 'MAS-TEL 4 Channel DVR';
  assert.strictEqual(resolveProductCode({ brand: 'MAS-TEL', productCode: 'RMT D104 PL', name }), 'RMT D104 PL');
  assert.strictEqual(resolveProductCode({ brand: 'Color On', productCode: 'CO-H-2DFDML(V)' }), 'CO-H-2DFDML(V)');
});
