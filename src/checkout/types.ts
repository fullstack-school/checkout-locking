import type pg from 'pg';

/** What one buyer's checkout ended as, and how many times it ran its transaction. */
export type Outcome = { status: 'sold' | 'sold-out' | 'gave-up'; attempts: number };

export type Checkout = (pool: pg.Pool, productId: number, qty: number) => Promise<Outcome>;

/** How many times the retrying strategies run their transaction before giving up. */
export const MAX_ATTEMPTS = 10;
