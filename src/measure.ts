import { execFile } from 'node:child_process';
import { cpus, platform, release } from 'node:os';
import { promisify } from 'node:util';
import pg from 'pg';
import { STRATEGIES } from './checkout/index.ts';
import { startPostgres } from './postgres.ts';
import { percentile, race } from './race.ts';

const ROUNDS = Number(process.env.ROUNDS ?? 100);
const BUYERS = Number(process.env.BUYERS ?? 2000);
const CONCURRENCY = 50;
const pad = (s: string | number, n: number) => String(s).padEnd(n);

const postgres = await startPostgres();
const url = await postgres.createDatabase('measure');
const pool = new pg.Pool({ connectionString: url, max: CONCURRENCY });
pool.on('error', () => {}); // idle connections closing when Postgres stops

// #region hot5
console.log(`20 buyers race for 5 units, ${ROUNDS} rounds`);
console.log(`${pad('strategy', 22)}${pad('units sold', 12)}${pad('oversold', 10)}worst round`);
for (const [name, checkout] of Object.entries(STRATEGIES)) {
  let sold = 0;
  let worst = 0;
  for (let r = 0; r < ROUNDS; r++) {
    const res = await race(pool, checkout, { products: 1, stock: 5, buyers: 20, concurrency: 20 });
    sold += res.sold;
    worst = Math.max(worst, res.sold);
  }
  console.log(`${pad(name, 22)}${pad(sold, 12)}${pad(sold - 5 * ROUNDS, 10)}${worst} sold of 5`);
}
// #endregion hot5

const run = promisify(execFile);
console.log(`\nthe agents' own files, same race, ${ROUNDS} rounds`);
for (const file of [
  'agent-runs/run1/checkout.js',
  'agent-runs/run2/checkout.js',
  'agent-runs/run3/checkout.js',
  'agent-runs/run4/orders.js',
  'agent-runs/run5/orders.js',
  'agent-runs/run6/orders.js',
]) {
  const { stdout } = await run('node', ['src/agent-race.ts', file, String(ROUNDS)], {
    env: { ...process.env, DATABASE_URL: url },
  });
  const { sold } = JSON.parse(stdout) as { sold: number[] };
  const total = sold.reduce((a, b) => a + b, 0);
  console.log(`${pad(file, 30)}${pad(`${total} sold`, 12)}oversold ${total - 5 * ROUNDS}`);
}

for (const [label, products] of [
  ['one hot row', 1],
  ['spread over 1,000 rows', 1000],
] as const) {
  console.log(
    `\n${BUYERS} checkouts from ${CONCURRENCY} connections, ${label}, stock never runs out`,
  );
  console.log(
    `${pad('strategy', 22)}${pad('attempts/sale', 15)}${pad('turned away', 13)}${pad('sale p50 ms', 13)}sale p95 ms`,
  );
  for (const [name, checkout] of Object.entries(STRATEGIES)) {
    if (name === 'no lock') continue;
    const res = await race(pool, checkout, {
      products,
      stock: BUYERS,
      buyers: BUYERS,
      concurrency: CONCURRENCY,
    });
    console.log(
      `${pad(name, 22)}${pad((res.attempts / Math.max(1, res.sold)).toFixed(2), 15)}${pad(res.turnedAway, 13)}${pad(percentile(res.latencies, 50).toFixed(1), 13)}${percentile(res.latencies, 95).toFixed(1)}`,
    );
  }
}

console.log(
  `\n${platform()} ${release()} ${process.arch}, ${cpus().length} cores, Node ${process.version}, Postgres ${await postgres.version()}`,
);
await pool.end();
await postgres.stop();
