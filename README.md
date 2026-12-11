# checkout-locking

[![ci](https://github.com/fullstack-school/checkout-locking/actions/workflows/ci.yml/badge.svg)](https://github.com/fullstack-school/checkout-locking/actions/workflows/ci.yml) [![Node 24.7+](https://img.shields.io/badge/node-24.7%2B-2f6f4f)](https://nodejs.org) [![Article](https://img.shields.io/badge/article-fullstack.school-2f6f4f)](https://fullstack.school/optimistic-vs-pessimistic-locking-postgres/) [![Open in Codespaces](https://img.shields.io/badge/open_in-Codespaces-24292f?logo=github&logoColor=white)](https://codespaces.new/fullstack-school/checkout-locking)

Five Postgres checkouts raced by concurrent buyers, counting the units each one oversells, how many tries each sale takes, and how many buyers it turns away, next to the six checkouts Claude Code wrote from a plain prompt.

```console
$ npm run measure
20 buyers race for 5 units, 100 rounds
strategy              units sold  oversold  worst round
no lock               1986        1486      20 sold of 5
for update            500         0         5 sold of 5
conditional update    500         0         5 sold of 5
version + retry       500         0         5 sold of 5
serializable + retry  500         0         5 sold of 5
…
2000 checkouts from 50 connections, one hot row, stock never runs out
strategy              attempts/sale  turned away  sale p50 ms  sale p95 ms
for update            1.00           0            71.2         338.0
conditional update    1.00           0            38.7         177.5
version + retry       8.05           559          97.5         404.4
serializable + retry  28.31          1399         60.9         144.4
…
linux 6.12.68+ x64, 8 cores, Node v24.23.0, Postgres 19.0
```

## What it shows

Measured on 11 December 2026 on an AMD EPYC 7B13 (8 cores), Linux 6.12, Node 24.23.0, Postgres 19.0, four runs (all in [`results/2026-12-11/`](results/2026-12-11)). The article is [Optimistic vs pessimistic locking in Postgres, tested on a checkout](https://fullstack.school/optimistic-vs-pessimistic-locking-postgres/).

- With no lock, 20 buyers racing for 5 units bought all 20 in almost every round: 1,486 to 1,500 units oversold in 100 rounds. The four fixes sold exactly 5 every round, and so did all six checkouts the agent wrote, run as written from [`agent-runs/`](agent-runs).
- On one hot row, a version column with up to 10 tries needed 8.05 to 10.58 transactions per sale and turned away 559 to 785 of 2,000 buyers while stock was left. `SELECT … FOR UPDATE` and the conditional `UPDATE` needed one each and turned nobody away.
- Spread over 1,000 rows the version column retried almost never (1.00 per sale), but `SERIALIZABLE` still retried 2.89 to 3.27 times per sale. The conditional `UPDATE` was the fastest everywhere: sale p50 of 3.7 to 5.8 ms spread, 32.0 to 38.7 ms on the hot row.

## Run it

Needs Node 24.7 or later. Postgres 19 comes from the `embedded-postgres` package: no Docker.

<!-- run -->
```console
$ npm test
…
ℹ pass 16
ℹ fail 0
…
```

`npm run measure` runs both races, about 40 seconds here. `ROUNDS=20 BUYERS=500 npm run measure` is a quicker pass.

## Use it in your project

For a stock counter, one statement that decrements only when enough is left, and inserts the order only when it did. No transaction to manage, nothing to retry:

<!-- include: src/checkout/conditional-update.ts#conditionalUpdate -->
```ts
/** One statement: decrement only if enough stock is left, and insert the order only if it did. */
export const conditionalUpdate: Checkout = async (pool, productId, qty) => {
  const { rowCount } = await pool.query(
    `with updated as (
       update products set stock = stock - $2
       where id = $1 and stock >= $2
       returning id
     )
     insert into orders (product_id, qty)
     select id, $2 from updated`,
    [productId, qty],
  );
  return { status: rowCount === 1 ? 'sold' : 'sold-out', attempts: 1 };
};
```

## How it works

| File | What it does |
|---|---|
| [`src/checkout/`](src/checkout) | The five checkouts: `no-lock` (read, check, write), `for-update`, `conditional-update`, `version` (a version column, up to 10 tries) and `serializable` (retried on SQLSTATE 40001, up to 10 tries) |
| [`src/race.ts`](src/race.ts) | Stocks the shop, runs N buyers with M in flight on their own connections, and counts sales, oversells, tries and buyers turned away |
| [`src/agent-race.ts`](src/agent-race.ts) | Imports an agent's file as it wrote it and runs the 20-for-5 race against it |
| [`src/measure.ts`](src/measure.ts) | Both races for every strategy and the six agent files |
| [`agent-runs/`](agent-runs) | Six Claude Code runs (claude-sonnet-5-5, 11 Dec 2026): each folder is the app as the agent got it, the file it wrote, and `transcript.md` with the prompt, every tool call and the reply |

Runs 1 to 3 got a bare app (`schema.sql`, `package.json`) and a prompt naming `pg` and a Pool; all three wrote `SELECT … FOR UPDATE` in a transaction. Runs 4 to 6 got an app with a `query()` helper and a shorter prompt; all three wrote the conditional `UPDATE` in a CTE. Runs 1 to 3 also had an `out.txt` from an earlier attempt that failed to log in; it held only that error and is left out.

## What the tests prove

- `test/oversell.test.ts`: with no lock, 20 buyers racing for 5 units buy more than 5; `FOR UPDATE`, the conditional `UPDATE`, the version column and `SERIALIZABLE` sell exactly 5 in each of 10 rounds; each of the six agent files sells exactly 5 in each of 5 rounds.
- `test/contention.test.ts` (300 buyers, 50 connections): on a hot row the two locks take one transaction per sale and sell all 300; the version column turns buyers away with stock left and takes more than two tries per sale; spread over 1,000 rows it sells all 300 with under 1.1 tries each; `SERIALIZABLE` on a hot row takes more than two tries per sale.

## Limits

- Node, the pool and Postgres share one 8-core machine, so the latencies move between runs (the four runs are all kept). Which strategies retry, and which turn buyers away, did not change.
- Each buyer takes one unit of one product. A cart with several products changes the picture: lock the rows in a fixed order or the locks can deadlock.
- "Turned away" depends on the 10-try limit. More tries sell more units, slower; no limit at all can keep a buyer retrying for as long as the row stays hot.
- The agent runs are six samples from one model on one day, not a survey of what agents write.

MIT licence. Questions and corrections: [open an issue](https://github.com/fullstack-school/checkout-locking/issues).
