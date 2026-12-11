import type pg from 'pg';
import type { Checkout, Outcome } from './checkout/types.ts';

export type RaceOptions = {
  /** How many products, each starting with `stock` units. */
  products: number;
  stock: number;
  /** How many buyers check out (1 unit each), and how many at once (one connection each). */
  buyers: number;
  concurrency: number;
};

export type RaceResult = {
  sold: number;
  oversold: number;
  soldOut: number;
  gaveUp: number;
  /** Buyers who gave up while their product still had stock: sales lost to retries. */
  turnedAway: number;
  attempts: number;
  /** How long each completed sale took, retries included. */
  latencies: number[];
};

/** Empties the shop and stocks `products` rows with `stock` units each. */
export async function restock(pool: pg.Pool, products: number, stock: number) {
  await pool.query('truncate orders, products restart identity');
  await pool.query(
    `insert into products (name, stock) select 'product ' || i, $2 from generate_series(1, $1) i`,
    [products, stock],
  );
}

/** Opens every connection in the pool first, so the race starts on warm connections. */
export async function warm(pool: pg.Pool, n: number) {
  const clients = await Promise.all(Array.from({ length: n }, () => pool.connect()));
  for (const c of clients) c.release();
}

// #region race
/** Restocks, then runs `buyers` checkouts with `concurrency` in flight, and counts what was sold. */
export async function race(pool: pg.Pool, checkout: Checkout, o: RaceOptions): Promise<RaceResult> {
  await restock(pool, o.products, o.stock);
  await warm(pool, o.concurrency);
  const outcomes: { productId: number; outcome: Outcome; ms: number }[] = [];
  let next = 0;
  const worker = async () => {
    while (next < o.buyers) {
      const buyer = next++;
      const productId = (buyer % o.products) + 1;
      const start = performance.now();
      const outcome = await checkout(pool, productId, 1);
      outcomes.push({ productId, outcome, ms: performance.now() - start });
    }
  };
  await Promise.all(Array.from({ length: o.concurrency }, worker));

  const { rows } = await pool.query(
    `select p.id, p.stock, coalesce(sum(o.qty), 0)::int as sold
     from products p left join orders o on o.product_id = p.id group by p.id`,
  );
  const left = new Map(rows.map((r) => [r.id as number, Math.max(0, o.stock - r.sold)]));
  const count = (s: Outcome['status']) => outcomes.filter((x) => x.outcome.status === s).length;
  return {
    sold: rows.reduce((n, r) => n + r.sold, 0),
    oversold: rows.reduce((n, r) => n + Math.max(0, r.sold - o.stock), 0),
    soldOut: count('sold-out'),
    gaveUp: count('gave-up'),
    turnedAway: outcomes.filter(
      (x) => x.outcome.status === 'gave-up' && (left.get(x.productId) ?? 0) > 0,
    ).length,
    attempts: outcomes.reduce((n, x) => n + x.outcome.attempts, 0),
    latencies: outcomes.filter((x) => x.outcome.status === 'sold').map((x) => x.ms),
  };
}
// #endregion race

export function percentile(values: number[], p: number) {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.min(sorted.length - 1, Math.ceil((p / 100) * sorted.length) - 1)];
}
