import { after, before } from 'node:test';
import pg from 'pg';
import { type Postgres, startPostgres } from '../src/postgres.ts';

/** One embedded Postgres per test file, and a pool with a connection per concurrent buyer. */
export function shop(name: string, max = 50) {
  const ctx = {} as { postgres: Postgres; pool: pg.Pool; url: string };
  before(async () => {
    ctx.postgres = await startPostgres();
    ctx.url = await ctx.postgres.createDatabase(name);
    ctx.pool = new pg.Pool({ connectionString: ctx.url, max });
    ctx.pool.on('error', () => {});
  });
  after(async () => {
    await ctx.pool.end();
    await ctx.postgres.stop();
  });
  return ctx;
}
