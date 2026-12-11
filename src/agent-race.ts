import { pathToFileURL } from 'node:url';
import pg from 'pg';
import { restock } from './race.ts';

/**
 * Races an agent's checkout file exactly as it wrote it: imports the file (its own Pool reads DATABASE_URL),
 * stocks one product with 5 units, sends 20 buyers at once, and prints the units sold as JSON.
 * Usage: DATABASE_URL=… node src/agent-race.ts agent-runs/run1/checkout.js [rounds]
 */
const [file, rounds = '20'] = process.argv.slice(2);
const { checkout } = await import(pathToFileURL(file).href);
const admin = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 1 });
const sold: number[] = [];
for (let round = 0; round < Number(rounds); round++) {
  await restock(admin, 1, 5);
  await Promise.allSettled(Array.from({ length: 20 }, () => checkout(1, 1)));
  const { rows } = await admin.query('select coalesce(sum(qty), 0)::int as sold from orders');
  sold.push(rows[0].sold);
}
console.log(JSON.stringify({ file, sold }));
process.exit(0);
