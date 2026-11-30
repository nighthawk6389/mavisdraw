CREATE TABLE orders (id serial PRIMARY KEY, total_cents integer NOT NULL);
CREATE TABLE payments (id serial PRIMARY KEY, order_id integer REFERENCES orders (id));
