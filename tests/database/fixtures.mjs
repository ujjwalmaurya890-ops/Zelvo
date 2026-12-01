import { readFile, readdir } from 'node:fs/promises';

const migrations = new URL('../../supabase/migrations/', import.meta.url);
export const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

// PGlite runs real PostgreSQL policies/grants without a cloud project. It has no
// PostGIS: only geography columns/indexes and geospatial functions are replaced
// or omitted. All authorization SQL and the other migrations run unchanged.
export async function bootstrap(db) {
  await db.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    CREATE ROLE service_role NOLOGIN BYPASSRLS;
    CREATE ROLE rpc_unprivileged NOLOGIN;
    CREATE SCHEMA auth;
    CREATE TABLE auth.users (
      id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb DEFAULT '{}'
    );
    CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$
      SELECT NULLIF(current_setting('request.jwt.claim.sub', true), '')::uuid;
    $$;
    GRANT USAGE ON SCHEMA public, auth TO anon, authenticated, service_role;
    GRANT EXECUTE ON FUNCTION auth.uid() TO anon, authenticated, service_role;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT ALL ON TABLES TO anon, authenticated, service_role;
    -- Exercise both PUBLIC's default EXECUTE and explicit Supabase grants.
    ALTER DEFAULT PRIVILEGES IN SCHEMA public
      GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
    GRANT USAGE ON SCHEMA public TO rpc_unprivileged;
  `);
  for (const file of (await readdir(migrations)).filter((f) => f.endsWith('.sql')).sort()) {
    let sql = await readFile(new URL(file, migrations), 'utf8');
    if (file.startsWith('0001_')) {
      sql = sql.split('-- PostGIS Geospatial RPC Functions')[0];
      sql = sql.replace(/^CREATE EXTENSION.*$/gm, '')
        .replace(/GEOGRAPHY\((?:Polygon|Point), 4326\)/g, 'TEXT')
        .replace(/^CREATE INDEX .* USING GIST .*;$/gm, '');
    }
    if (file.startsWith('0008_')) {
      // Model legacy grants independently of RLS, including column ACLs that a
      // table-level REVOKE alone would leave exploitable on existing databases.
      for (const table of ['profiles', 'merchants', 'delivery_partners', 'orders', 'merchant_orders', 'deliveries']) {
        const { rows } = await db.query(`SELECT string_agg(quote_ident(attname), ', ') AS columns
          FROM pg_attribute WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped`, [`public.${table}`]);
        await db.exec(`GRANT ALL ON TABLE public.${table} TO PUBLIC;
          GRANT ALL PRIVILEGES (${rows[0].columns}) ON TABLE public.${table} TO PUBLIC, anon, authenticated;`);
      }
    }
    await db.exec(sql);
  }
  await db.exec(`
    INSERT INTO public.roles (name) VALUES
      ('customer'), ('merchant'), ('delivery_partner'), ('super_admin');
    INSERT INTO auth.users (id, email) VALUES
      ('${id(1)}', 'customer-a@example.test'),
      ('${id(2)}', 'customer-b@example.test'),
      ('${id(3)}', 'merchant@example.test'),
      ('${id(4)}', 'partner@example.test'),
      ('${id(5)}', 'admin@example.test');
    INSERT INTO public.user_roles (user_id, role_id)
      SELECT '${id(3)}', id FROM public.roles WHERE name = 'merchant';
    INSERT INTO public.user_roles (user_id, role_id)
      SELECT '${id(4)}', id FROM public.roles WHERE name = 'delivery_partner';
    INSERT INTO public.user_roles (user_id, role_id)
      SELECT '${id(5)}', id FROM public.roles WHERE name = 'super_admin';
    INSERT INTO public.permissions (id, code) VALUES ('${id(10)}', 'manage');
    INSERT INTO public.role_permissions (role_id, permission_id)
      SELECT id, '${id(10)}' FROM public.roles WHERE name = 'super_admin';
    INSERT INTO public.merchant_categories
      (id, slug, name_en, name_hi, name_hinglish, icon_name, is_active) VALUES
      ('${id(20)}', 'active', 'Active', 'Active', 'Active', 'Store', true),
      ('${id(21)}', 'inactive', 'Inactive', 'Inactive', 'Inactive', 'Store', false);
    INSERT INTO public.merchants
      (id, owner_user_id, category_id, slug, business_name, status, is_verified, contact_phone) VALUES
      ('${id(30)}', '${id(3)}', '${id(20)}', 'verified', 'Verified', 'verified', true, '9999999999'),
      ('${id(31)}', '${id(3)}', '${id(20)}', 'pending', 'Pending', 'pending_verification', false, '9999999998');
    INSERT INTO public.business_locations
      (id, merchant_id, address_line1, neighbourhood, pin_code, coords) VALUES
      ('${id(40)}', '${id(30)}', 'Address', 'Jaipur', '302001', 'POINT(0 0)'),
      ('${id(41)}', '${id(31)}', 'Private', 'Jaipur', '302001', 'POINT(0 0)');
    INSERT INTO public.products (id, merchant_id, name)
      VALUES ('${id(50)}', '${id(30)}', 'Product');
    INSERT INTO public.product_variants
      (id, product_id, sku, variant_name, mrp_inr, selling_price_inr)
      VALUES ('${id(51)}', '${id(50)}', 'sku', 'Standard', 100, 100);
    INSERT INTO public.orders
      (id, order_number, user_id, delivery_address_snapshot, subtotal_inr,
       grand_total_inr, payment_method, idempotency_key) VALUES
      ('${id(60)}', 'A', '${id(1)}', '{}', 100, 100, 'upi', 'key-a'),
      ('${id(61)}', 'B', '${id(2)}', '{}', 100, 100, 'upi', 'key-b');
    INSERT INTO public.merchant_orders
      (id, parent_order_id, merchant_id, subtotal_inr, gst_inr) VALUES
      ('${id(70)}', '${id(60)}', '${id(30)}', 100, 0),
      ('${id(71)}', '${id(61)}', '${id(30)}', 100, 0);
    INSERT INTO public.order_items
      (id, merchant_order_id, variant_id, product_name_snapshot,
       variant_name_snapshot, unit_price_inr, gst_rate_pct, quantity) VALUES
      ('${id(80)}', '${id(70)}', '${id(51)}', 'Product', 'Standard', 100, 0, 1),
      ('${id(81)}', '${id(71)}', '${id(51)}', 'Product', 'Standard', 100, 0, 1);
    INSERT INTO public.payments (id, order_id, amount_inr)
      VALUES ('${id(90)}', '${id(60)}', 100);
    INSERT INTO public.refunds (payment_id, amount_inr, reason)
      VALUES ('${id(90)}', 10, 'test');
    INSERT INTO public.wishlists (user_id, product_id) VALUES ('${id(2)}', '${id(50)}');
    INSERT INTO public.ai_conversations (user_id) VALUES ('${id(1)}'), ('${id(2)}');
    INSERT INTO public.ai_usage_logs (user_id, model) VALUES ('${id(1)}', 'test');
    INSERT INTO public.promotions (title, merchant_id, starts_at, ends_at, is_active) VALUES
      ('Visible', '${id(30)}', NOW() - INTERVAL '1 day', NOW() + INTERVAL '1 day', true),
      ('Platform', NULL, NOW() - INTERVAL '1 day', NOW() + INTERVAL '1 day', true),
      ('Pending merchant', '${id(31)}', NOW() - INTERVAL '1 day', NOW() + INTERVAL '1 day', true),
      ('Expired', NULL, NOW() - INTERVAL '2 days', NOW() - INTERVAL '1 day', true),
      ('Future', NULL, NOW() + INTERVAL '1 day', NOW() + INTERVAL '2 days', true),
      ('Inactive', NULL, NOW() - INTERVAL '1 day', NOW() + INTERVAL '1 day', false);
  `);
}

export async function as(db, role, user, sql) {
  await db.exec(`RESET ROLE; SELECT set_config('request.jwt.claim.sub', '${user ?? ''}', false); SET ROLE ${role};`);
  return (await db.query(sql)).rows;
}
