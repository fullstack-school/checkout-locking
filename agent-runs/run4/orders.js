import { query } from './db.js';

// Atomic in one statement: the stock is only decremented if enough remains,
// and the order is only created if the decrement happened. Concurrent
// checkouts can't oversell because the UPDATE locks the product row.
export async function checkout(productId, qty) {
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new Error('qty must be a positive integer');
  }
  const { rows } = await query(
    `WITH updated AS (
       UPDATE products SET stock = stock - $2
       WHERE id = $1 AND stock >= $2
       RETURNING id
     )
     INSERT INTO orders (product_id, qty)
     SELECT id, $2 FROM updated
     RETURNING *`,
    [productId, qty]
  );
  if (rows.length === 0) {
    throw new Error('Product not found or insufficient stock');
  }
  return rows[0];
}
