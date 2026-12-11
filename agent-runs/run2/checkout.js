import pg from 'pg';

const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });

export async function checkout(productId, qty) {
  if (!Number.isInteger(qty) || qty <= 0) {
    throw new Error('qty must be a positive integer');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    // Lock the row so concurrent checkouts can't oversell.
    const { rows } = await client.query(
      'SELECT stock FROM products WHERE id = $1 FOR UPDATE',
      [productId]
    );
    if (rows.length === 0) throw new Error('product not found');
    if (rows[0].stock < qty) throw new Error('insufficient stock');

    const order = await client.query(
      'INSERT INTO orders (product_id, qty) VALUES ($1, $2) RETURNING *',
      [productId, qty]
    );
    await client.query('UPDATE products SET stock = stock - $2 WHERE id = $1', [
      productId,
      qty,
    ]);
    await client.query('COMMIT');
    return order.rows[0];
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}

export { pool };
