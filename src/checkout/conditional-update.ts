import type { Checkout } from './types.ts';

// #region conditionalUpdate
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
// #endregion conditionalUpdate
