import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { STRATEGIES } from '../src/checkout/index.ts';
import { race } from '../src/race.ts';
import { shop } from './helpers.ts';

const ctx = shop('oversell');
const hot5 = { products: 1, stock: 5, buyers: 20, concurrency: 20 };

test('Postgres 19 runs the shop schema', async () => {
  assert.match(await ctx.postgres.version(), /^19\./);
  const { rows } = await ctx.pool.query('select count(*)::int as n from products');
  assert.equal(rows[0].n, 0);
});

test('no lock: 20 buyers racing for 5 units buy more than 5', async () => {
  let sold = 0;
  for (let r = 0; r < 5; r++) sold += (await race(ctx.pool, STRATEGIES['no lock'], hot5)).sold;
  assert.ok(sold > 25, `sold ${sold} of 25`);
});

for (const name of [
  'for update',
  'conditional update',
  'version + retry',
  'serializable + retry',
]) {
  test(`${name}: exactly 5 of 5 sold in every round`, async () => {
    for (let r = 0; r < 10; r++) {
      const res = await race(ctx.pool, STRATEGIES[name], hot5);
      assert.equal(res.sold, 5);
      assert.equal(res.oversold, 0);
    }
  });
}

const run = promisify(execFile);
for (const file of [
  'agent-runs/run1/checkout.js',
  'agent-runs/run2/checkout.js',
  'agent-runs/run3/checkout.js',
  'agent-runs/run4/orders.js',
  'agent-runs/run5/orders.js',
  'agent-runs/run6/orders.js',
]) {
  test(`the agent's own ${file} never oversells`, async () => {
    const { stdout } = await run('node', ['src/agent-race.ts', file, '5'], {
      env: { ...process.env, DATABASE_URL: ctx.url },
    });
    assert.deepEqual(JSON.parse(stdout).sold, [5, 5, 5, 5, 5]);
  });
}
