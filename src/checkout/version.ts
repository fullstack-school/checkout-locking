import { type Checkout, MAX_ATTEMPTS } from './types.ts';

// #region version
/** Optimistic: no lock. Write only if the version is still the one we read; otherwise read again. */
export const version: Checkout = async (pool, productId, qty) => {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const { rows } = await pool.query('select stock, version from products where id = $1', [
      productId,
    ]);
    if (rows[0].stock < qty) return { status: 'sold-out', attempts: attempt };
    const client = await pool.connect();
    try {
      await client.query('begin');
      const { rowCount } = await client.query(
        `update products set stock = stock - $1, version = version + 1
         where id = $2 and version = $3`,
        [qty, productId, rows[0].version],
      );
      if (rowCount === 0) {
        await client.query('rollback'); // someone else wrote first: retry
        continue;
      }
      await client.query('insert into orders (product_id, qty) values ($1, $2)', [productId, qty]);
      await client.query('commit');
      return { status: 'sold', attempts: attempt };
    } catch (err) {
      await client.query('rollback');
      throw err;
    } finally {
      client.release();
    }
  }
  return { status: 'gave-up', attempts: MAX_ATTEMPTS };
};
// #endregion version
