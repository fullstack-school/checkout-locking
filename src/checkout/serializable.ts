import { type Checkout, MAX_ATTEMPTS } from './types.ts';

// #region serializable
/** The no-lock code inside a SERIALIZABLE transaction, retried when Postgres refuses it (40001). */
export const serializable: Checkout = async (pool, productId, qty) => {
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const client = await pool.connect();
    try {
      await client.query('begin isolation level serializable');
      const { rows } = await client.query('select stock from products where id = $1', [productId]);
      if (rows[0].stock < qty) {
        await client.query('commit');
        return { status: 'sold-out', attempts: attempt };
      }
      await client.query('update products set stock = stock - $1 where id = $2', [qty, productId]);
      await client.query('insert into orders (product_id, qty) values ($1, $2)', [productId, qty]);
      await client.query('commit');
      return { status: 'sold', attempts: attempt };
    } catch (err) {
      await client.query('rollback');
      if ((err as { code?: string }).code !== '40001') throw err;
    } finally {
      client.release();
    }
  }
  return { status: 'gave-up', attempts: MAX_ATTEMPTS };
};
// #endregion serializable
