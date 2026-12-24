import test from 'node:test';
import assert from 'node:assert';
import { orderIds } from '../src/controllers/sectionOrder.js';

test('sections keep their own order until the admin sets one', () => {
  assert.deepStrictEqual(orderIds(['a', 'b', 'c'], []), ['a', 'b', 'c']);
});

test('the admin order wins', () => {
  assert.deepStrictEqual(orderIds(['a', 'b', 'c'], ['c', 'a', 'b']), ['c', 'a', 'b']);
});

test('a section the admin has not placed follows the placed ones, in its own order', () => {
  assert.deepStrictEqual(orderIds(['a', 'b', 'c', 'd'], ['c', 'a']), ['c', 'a', 'b', 'd']);
});

test('an id in the saved order that is no longer on the page is ignored', () => {
  assert.deepStrictEqual(orderIds(['a', 'b'], ['gone', 'b', 'a']), ['b', 'a']);
});
