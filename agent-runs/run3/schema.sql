CREATE TABLE products (id serial primary key, name text not null, stock int not null);
CREATE TABLE orders (id serial primary key, product_id int not null references products(id), qty int not null, created_at timestamptz default now());
