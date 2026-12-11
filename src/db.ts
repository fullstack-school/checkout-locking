/** The shop's two tables, as the agents got them, plus a version column for optimistic locking. */
export const SCHEMA = `
create table products (
  id serial primary key,
  name text not null,
  stock int not null,
  version int not null default 0
);
create table orders (
  id serial primary key,
  product_id int not null references products(id),
  qty int not null,
  created_at timestamptz default now()
);
`;
