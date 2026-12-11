import type { Checkout } from './types.ts';

// #region noLock
/** The control: read the stock, check it, then write. Nothing stops two buyers reading the same stock. */
export const noLock: Checkout = async (pool, productId, qty) => {
  const { rows } = await pool.query('select stock from products where id = $1', [productId]);
  if (rows[0].stock < qty) return { status: 'sold-out', attempts: 1 };
  await pool.query('update products set stock = stock - $1 where id = $2', [qty, productId]);
  await pool.query('insert into orders (product_id, qty) values ($1, $2)', [productId, qty]);
  return { status: 'sold', attempts: 1 };
};
// #endregion noLock
