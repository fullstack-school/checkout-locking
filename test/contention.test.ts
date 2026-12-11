import assert from 'node:assert/strict';
import { test } from 'node:test';
import { STRATEGIES } from '../src/checkout/index.ts';
import { race } from '../src/race.ts';
import { shop } from './helpers.ts';

const ctx = shop('contention');
const hot = { products: 1, stock: 300, buyers: 300, concurrency: 50 };
const spread = { products: 1000, stock: 300, buyers: 300, concurrency: 50 };

test('locks: one transaction per sale on a hot row, nobody turned away', async () => {
  for (const name of ['for update', 'conditional update']) {
    const res = await race(ctx.pool, STRATEGIES[name], hot);
    assert.equal(res.sold, 300, name);
    assert.equal(res.attempts, 300, name);
  }
});

test('version column on a hot row: buyers give up after 10 tries while stock is left', async () => {
  const res = await race(ctx.pool, STRATEGIES['version + retry'], hot);
  assert.ok(res.turnedAway > 0, `turned away ${res.turnedAway}`);
  assert.equal(res.sold + res.turnedAway, 300);
  assert.ok(res.attempts > 2 * res.sold, `attempts ${res.attempts} for ${res.sold} sales`);
});

test('version column spread over 1,000 rows: almost no retries, everyone buys', async () => {
  const res = await race(ctx.pool, STRATEGIES['version + retry'], spread);
  assert.equal(res.sold, 300);
  assert.equal(res.turnedAway, 0);
  assert.ok(res.attempts < 300 * 1.1, `attempts ${res.attempts}`);
});

test('serializable on a hot row: Postgres refuses most transactions with 40001', async () => {
  const res = await race(ctx.pool, STRATEGIES['serializable + retry'], hot);
  assert.equal(res.oversold, 0);
  assert.ok(res.attempts > 2 * res.sold, `attempts ${res.attempts} for ${res.sold} sales`);
});
