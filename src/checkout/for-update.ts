import type { Checkout } from './types.ts';

// #region forUpdate
/** Pessimistic: lock the row first. The next buyer waits at the SELECT until this one commits. */
export const forUpdate: Checkout = async (pool, productId, qty) => {
  const client = await pool.connect();
  try {
    await client.query('begin');
    const { rows } = await client.query('select stock from products where id = $1 for update', [
      productId,
    ]);
    if (rows[0].stock < qty) {
      await client.query('rollback');
      return { status: 'sold-out', attempts: 1 };
    }
    await client.query('update products set stock = stock - $1 where id = $2', [qty, productId]);
    await client.query('insert into orders (product_id, qty) values ($1, $2)', [productId, qty]);
    await client.query('commit');
    return { status: 'sold', attempts: 1 };
  } catch (err) {
    await client.query('rollback');
    throw err;
  } finally {
    client.release();
  }
};
// #endregion forUpdate
