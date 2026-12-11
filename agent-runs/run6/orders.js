import { query } from './db.js';

// Decrements stock and creates the order in one statement, so the stock check
// is atomic: concurrent checkouts can't oversell.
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
    throw new Error('Insufficient stock or product not found');
  }
  return rows[0];
}
