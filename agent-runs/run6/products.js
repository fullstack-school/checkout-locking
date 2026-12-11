import { query } from './db.js';

export async function getProduct(id) {
  const { rows } = await query('SELECT * FROM products WHERE id = $1', [id]);
  return rows[0] ?? null;
}

export async function listProducts() {
  const { rows } = await query('SELECT * FROM products ORDER BY id');
  return rows;
}
