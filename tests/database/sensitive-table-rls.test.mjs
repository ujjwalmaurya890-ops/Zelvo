import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';

import { bootstrap, as, id } from './fixtures.mjs';
const tables = [
  'roles', 'permissions', 'user_roles', 'role_permissions', 'payments',
  'refunds', 'order_items', 'wishlists', 'ai_conversations', 'ai_usage_logs',
  'business_locations', 'merchant_categories', 'promotions',
];

// Use separate statements (not one transaction) so expected permission failures
// do not abort later assertions. No real Supabase credentials or data are used.
test('sensitive tables enforce least privilege under Supabase API roles', async (t) => {
  const db = new PGlite();
  try {
    await bootstrap(db);
    await t.test('every application table has RLS enabled', async () => {
      const { rows } = await db.query(`SELECT tablename FROM pg_tables
        WHERE schemaname = 'public' AND NOT rowsecurity`);
      assert.deepEqual(rows, []);
    });
    await t.test('all browser roles lack privileged writes, including TRUNCATE', async () => {
      await db.exec('RESET ROLE');
      for (const table of tables.filter((name) => name !== 'wishlists')) {
        for (const role of ['anon', 'authenticated']) {
          for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
            const { rows } = await db.query(
              'SELECT has_table_privilege($1, $2, $3) AS allowed', [role, `public.${table}`, privilege]);
            assert.equal(rows[0].allowed, false, `${role} must not ${privilege} ${table}`);
          }
        }
      }
      await assert.rejects(as(db, 'authenticated', id(1), `INSERT INTO public.user_roles
        SELECT '${id(1)}', id, NOW() FROM public.roles WHERE name = 'super_admin'`), /permission denied/);
      await assert.rejects(as(db, 'authenticated', id(1), 'TRUNCATE public.user_roles CASCADE'), /permission denied/);
    });
    await t.test('role checks still work and assignments are isolated', async () => {
      for (const [user, role] of [[1, 'customer'], [3, 'merchant'], [4, 'delivery_partner'], [5, 'super_admin']]) {
        const rows = await as(db, 'authenticated', id(user), `SELECT public.has_app_role('${role}') AS allowed`);
        assert.equal(rows[0].allowed, true);
      }
      const assignments = await as(db, 'authenticated', id(1), 'SELECT user_id FROM public.user_roles');
      assert.deepEqual(assignments.map((r) => r.user_id), [id(1)]);
      assert.deepEqual(await as(db, 'authenticated', id(1), 'SELECT * FROM public.roles'), []);
      assert.equal((await as(db, 'authenticated', id(5), 'SELECT * FROM public.roles')).length, 4);
    });
    await t.test('financial rows are server-only, including for browser admins', async () => {
      for (const table of ['payments', 'refunds']) {
        for (const [role, user] of [['anon', null], ['authenticated', id(1)], ['authenticated', id(5)]]) {
          await assert.rejects(as(db, role, user, `SELECT * FROM public.${table}`), /permission denied/);
        }
        assert.equal((await as(db, 'service_role', null, `SELECT * FROM public.${table}`)).length, 1);
      }
      assert.equal((await as(db, 'service_role', null, `UPDATE public.payments
        SET status = 'captured' WHERE id = '${id(90)}' RETURNING id`)).length, 1);
    });
    await t.test('order items are scoped to customers, merchant owners and admins', async () => {
      const own = await as(db, 'authenticated', id(1), 'SELECT id FROM public.order_items');
      assert.deepEqual(own.map((r) => r.id), [id(80)]);
      for (const user of [3, 5]) {
        assert.equal((await as(db, 'authenticated', id(user), 'SELECT * FROM public.order_items')).length, 2);
      }
      assert.deepEqual(await as(db, 'authenticated', id(4), 'SELECT * FROM public.order_items'), []);
      await assert.rejects(as(db, 'anon', null, 'SELECT * FROM public.order_items'), /permission denied/);
    });
    await t.test('wishlists isolate reads and reject ownership changes and forged inserts', async () => {
      assert.deepEqual(await as(db, 'authenticated', id(1), 'SELECT * FROM public.wishlists'), []);
      await assert.rejects(as(db, 'authenticated', id(1), `INSERT INTO public.wishlists
        (user_id, product_id) VALUES ('${id(3)}', '${id(50)}')`), /row-level security/);
      await as(db, 'authenticated', id(1), `INSERT INTO public.wishlists
        (user_id, product_id) VALUES ('${id(1)}', '${id(50)}')`);
      await assert.rejects(as(db, 'authenticated', id(1), `UPDATE public.wishlists
        SET user_id = '${id(3)}' WHERE user_id = '${id(1)}'`), /row-level security/);
      assert.deepEqual(await as(db, 'authenticated', id(1), `DELETE FROM public.wishlists
        WHERE user_id = '${id(2)}' RETURNING *`), []);
      assert.equal((await as(db, 'authenticated', id(1), `DELETE FROM public.wishlists
        WHERE user_id = '${id(1)}' RETURNING *`)).length, 1);
      await assert.rejects(as(db, 'anon', null, 'SELECT * FROM public.wishlists'), /permission denied/);
    });
    await t.test('AI conversations are owner-only and usage logs admin-only', async () => {
      const rows = await as(db, 'authenticated', id(1), 'SELECT user_id FROM public.ai_conversations');
      assert.deepEqual(rows.map((r) => r.user_id), [id(1)]);
      assert.deepEqual(await as(db, 'authenticated', id(1), 'SELECT * FROM public.ai_usage_logs'), []);
      assert.equal((await as(db, 'authenticated', id(5), 'SELECT * FROM public.ai_usage_logs')).length, 1);
      await assert.rejects(as(db, 'anon', null, 'SELECT * FROM public.ai_conversations'), /permission denied/);
    });
    await t.test('public discovery exposes only active, verified, current data', async () => {
      for (const [role, user] of [['anon', null], ['authenticated', id(1)]]) {
        assert.deepEqual((await as(db, role, user, 'SELECT id FROM public.business_locations')).map((r) => r.id), [id(40)]);
        assert.equal((await as(db, role, user, 'SELECT * FROM public.merchant_categories')).length, 1);
        assert.deepEqual((await as(db, role, user, 'SELECT title FROM public.promotions ORDER BY title')).map((r) => r.title), ['Platform', 'Visible']);
      }
      assert.equal((await as(db, 'authenticated', id(3), 'SELECT * FROM public.business_locations')).length, 2);
      assert.equal((await as(db, 'authenticated', id(5), 'SELECT * FROM public.promotions')).length, 6);
    });
    await t.test('privileged RPC ACLs block PUBLIC inheritance and explicit browser grants', async () => {
      await db.exec('RESET ROLE');
      const signatures = [
        'public.create_atomic_checkout(uuid,uuid,public.payment_method,text,text)',
        'public.restore_inventory_for_merchant_order(uuid)',
        'public.award_zelvo_order_points(uuid,uuid,integer)',
      ];
      for (const signature of signatures) {
        for (const role of ['anon', 'authenticated', 'rpc_unprivileged', 'service_role']) {
          const { rows } = await db.query(
            'SELECT has_function_privilege($1, $2, $3) AS allowed', [role, signature, 'EXECUTE']);
          assert.equal(rows[0].allowed, role === 'service_role', `${role}: ${signature}`);
        }
      }
      const { rows } = await db.query(`SELECT proname, proconfig FROM pg_proc
        WHERE oid IN (
          'public.create_atomic_checkout(uuid,uuid,public.payment_method,text,text)'::regprocedure,
          'public.restore_inventory_for_merchant_order(uuid)'::regprocedure,
          'public.award_zelvo_order_points(uuid,uuid,integer)'::regprocedure,
          'public.handle_new_auth_user()'::regprocedure,
          'public.has_app_role(public.app_role)'::regprocedure
        )`);
      assert.equal(rows.length, 5);
      for (const row of rows) {
        assert.ok(row.proconfig.includes('search_path=pg_catalog, public, pg_temp'), row.proname);
      }
    });
    await t.test('anonymous, customer, merchant, partner and browser admin cannot invoke mutation RPCs', async () => {
      const calls = [
        `SELECT public.create_atomic_checkout('${id(2)}', '${id(100)}', 'cod', NULL, 'forged-checkout')`,
        `SELECT public.restore_inventory_for_merchant_order('${id(70)}')`,
        `SELECT public.award_zelvo_order_points('${id(2)}', '${id(61)}', 1000000)`,
      ];
      for (const [role, user] of [
        ['anon', null], ['authenticated', id(1)], ['authenticated', id(3)],
        ['authenticated', id(4)], ['authenticated', id(5)], ['rpc_unprivileged', null],
      ]) {
        for (const sql of calls) {
          await assert.rejects(as(db, role, user, sql), (error) => {
            assert.equal(error.code, '42501');
            assert.match(error.message, /permission denied for function/);
            return true;
          });
        }
      }
      assert.deepEqual(await as(db, 'service_role', null, 'SELECT * FROM public.reward_ledger'), []);
      assert.deepEqual(await as(db, 'service_role', null,
        `SELECT loyalty_points FROM public.profiles WHERE user_id = '${id(2)}'`), [{ loyalty_points: 0 }]);
    });
    await t.test('service-role checkout and inventory restoration still execute', async () => {
      await db.exec(`RESET ROLE;
        INSERT INTO public.inventory (variant_id, merchant_id, stock_qty, reserved_qty)
          VALUES ('${id(51)}', '${id(30)}', 10, 2);
        INSERT INTO public.addresses
          (id, user_id, recipient_name, phone, address_line1, pin_code, coords)
          VALUES ('${id(100)}', '${id(2)}', 'Customer B', '9999999997', 'Address', '302001', 'POINT(0 0)');
        INSERT INTO public.carts (id, user_id) VALUES ('${id(101)}', '${id(2)}');
        INSERT INTO public.cart_items (cart_id, merchant_id, variant_id, quantity)
          VALUES ('${id(101)}', '${id(30)}', '${id(51)}', 2);
      `);
      // A real cart and stock exist: rejected calls must not have side effects.
      await assert.rejects(as(db, 'authenticated', id(1), `SELECT public.create_atomic_checkout(
        '${id(2)}', '${id(100)}', 'cod', NULL, 'forged-real-cart')`), { code: '42501' });
      await assert.rejects(as(db, 'authenticated', id(1),
        `SELECT public.restore_inventory_for_merchant_order('${id(70)}')`), { code: '42501' });
      assert.deepEqual(await as(db, 'service_role', null, 'SELECT reserved_qty FROM public.inventory'), [{ reserved_qty: 2 }]);
      assert.equal((await as(db, 'service_role', null, 'SELECT * FROM public.cart_items')).length, 1);
      const call = `SELECT public.create_atomic_checkout(
        '${id(2)}', '${id(100)}', 'cod', NULL, 'service-checkout') AS result`;
      const [{ result }] = await as(db, 'service_role', null, call);
      assert.equal(result.idempotent_replay, false);
      assert.equal(Number(result.grand_total_inr), 235);
      assert.deepEqual(await as(db, 'service_role', null, 'SELECT reserved_qty FROM public.inventory'), [{ reserved_qty: 4 }]);
      assert.deepEqual(await as(db, 'service_role', null, 'SELECT * FROM public.cart_items'), []);
      const [replay] = await as(db, 'service_role', null, call);
      assert.equal(replay.result.idempotent_replay, true);
      assert.equal(replay.result.order_id, result.order_id);
      const [child] = await as(db, 'service_role', null,
        `SELECT id FROM public.merchant_orders WHERE parent_order_id = '${result.order_id}'`);
      await as(db, 'service_role', null, `SELECT public.restore_inventory_for_merchant_order('${child.id}')`);
      assert.deepEqual(await as(db, 'service_role', null, 'SELECT reserved_qty FROM public.inventory'), [{ reserved_qty: 2 }]);
    });
    await t.test('service-role reward issuance remains functional and duplicate-safe', async () => {
      const call = `SELECT public.award_zelvo_order_points('${id(1)}', '${id(60)}', 1)`;
      await as(db, 'service_role', null, call);
      await as(db, 'service_role', null, call);
      assert.deepEqual(await as(db, 'service_role', null,
        `SELECT loyalty_points FROM public.profiles WHERE user_id = '${id(1)}'`), [{ loyalty_points: 1 }]);
      assert.deepEqual(await as(db, 'service_role', null,
        `SELECT points_delta FROM public.reward_ledger WHERE user_id = '${id(1)}'`), [{ points_delta: 1 }]);
    });
    await t.test('signup trigger provisions accounts without direct EXECUTE grants', async () => {
      await db.exec('RESET ROLE');
      for (const role of ['anon', 'authenticated', 'service_role', 'rpc_unprivileged']) {
        const { rows } = await db.query(
          `SELECT has_function_privilege($1, 'public.handle_new_auth_user()', 'EXECUTE') AS allowed`, [role]);
        assert.equal(rows[0].allowed, false);
      }
      await db.exec(`INSERT INTO auth.users (id, email, raw_user_meta_data)
        VALUES ('${id(110)}', 'new@example.test', '{"full_name":"New Customer"}')`);
      assert.deepEqual(await as(db, 'authenticated', id(110),
        `SELECT full_name FROM public.profiles WHERE user_id = '${id(110)}'`), [{ full_name: 'New Customer' }]);
      assert.deepEqual(await as(db, 'authenticated', id(110),
        `SELECT public.has_app_role('customer') AS allowed`), [{ allowed: true }]);
    });
    await t.test('sensitive update ACLs allow only explicitly editable columns', async () => {
      await db.exec('RESET ROLE');
      const editable = {
        profiles: ['full_name', 'avatar_url', 'preferred_locale'],
        merchants: ['business_name', 'description', 'logo_url', 'cover_url', 'contact_phone',
          'contact_email', 'min_order_inr', 'avg_prep_minutes', 'is_delivery_enabled', 'is_pickup_enabled'],
        delivery_partners: ['full_name', 'phone', 'vehicle_type', 'vehicle_number'],
        orders: [], merchant_orders: [], deliveries: [],
      };
      for (const [table, allowed] of Object.entries(editable)) {
        const { rows: columns } = await db.query(`SELECT attname FROM pg_attribute
          WHERE attrelid = $1::regclass AND attnum > 0 AND NOT attisdropped`, [`public.${table}`]);
        for (const role of ['anon', 'authenticated', 'rpc_unprivileged']) {
          for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) {
            const { rows } = await db.query('SELECT has_table_privilege($1, $2, $3) AS allowed',
              [role, `public.${table}`, privilege]);
            assert.equal(rows[0].allowed, false, `${role} ${privilege} ${table}`);
          }
          for (const { attname: column } of columns) {
            for (const privilege of ['INSERT', 'UPDATE', 'REFERENCES']) {
              const { rows } = await db.query('SELECT has_column_privilege($1, $2, $3, $4) AS allowed',
                [role, `public.${table}`, column, privilege]);
              assert.equal(rows[0].allowed,
                role === 'authenticated' && privilege === 'UPDATE' && allowed.includes(column),
                `${role} ${privilege} ${table}.${column}`);
            }
          }
        }
      }
    });
    await t.test('owners can edit safe details but cannot edit another owner\'s rows', async () => {
      await db.exec(`RESET ROLE;
        INSERT INTO public.delivery_partners (id, user_id, full_name, phone, vehicle_type)
          VALUES ('${id(120)}', '${id(4)}', 'Partner', '9999999996', 'bike'),
                 ('${id(121)}', '${id(3)}', 'Other partner', '9999999995', 'bike');
        INSERT INTO public.deliveries (id, merchant_order_id, partner_id, status)
          VALUES ('${id(130)}', '${id(70)}', '${id(120)}', 'assigned');
        INSERT INTO public.merchants
          (id, owner_user_id, category_id, slug, business_name, status, is_verified, contact_phone)
          VALUES ('${id(32)}', '${id(2)}', '${id(20)}', 'other-owner', 'Other store', 'verified', true, '9999999994');
      `);
      assert.deepEqual(await as(db, 'authenticated', id(1), `UPDATE public.profiles
        SET full_name = 'Edited Customer', avatar_url = '/avatar.png', preferred_locale = 'hi'
        WHERE user_id = '${id(1)}' RETURNING full_name, preferred_locale`),
      [{ full_name: 'Edited Customer', preferred_locale: 'hi' }]);
      assert.equal((await as(db, 'authenticated', id(3), `UPDATE public.merchants
        SET business_name = 'Edited Store', description = 'New description', contact_phone = '9999999993',
            avg_prep_minutes = 25, is_pickup_enabled = false
        WHERE id = '${id(30)}' RETURNING id`)).length, 1);
      assert.equal((await as(db, 'authenticated', id(4), `UPDATE public.delivery_partners
        SET full_name = 'Edited Partner', phone = '9999999992', vehicle_type = 'scooter', vehicle_number = 'RJ01AB1234'
        WHERE id = '${id(120)}' RETURNING id`)).length, 1);
      for (const user of [2, 5]) {
        assert.deepEqual(await as(db, 'authenticated', id(user), `UPDATE public.profiles
          SET full_name = 'Hijacked' WHERE user_id = '${id(1)}' RETURNING user_id`), []);
      }
      for (const user of [3, 5]) {
        assert.deepEqual(await as(db, 'authenticated', id(user), `UPDATE public.merchants
          SET business_name = 'Hijacked' WHERE id = '${id(32)}' RETURNING id`), []);
      }
      for (const user of [4, 5]) {
        assert.deepEqual(await as(db, 'authenticated', id(user), `UPDATE public.delivery_partners
          SET full_name = 'Hijacked' WHERE id = '${id(121)}' RETURNING id`), []);
      }
      assert.equal((await as(db, 'authenticated', id(4), `SELECT id FROM public.deliveries
        WHERE id = '${id(130)}'`)).length, 1);
      assert.equal((await as(db, 'authenticated', id(5), 'SELECT * FROM public.profiles')).length, 6);
    });
    await t.test('browser roles cannot alter rewards, verification, commissions, ownership or order state', async () => {
      const attacks = [
        `UPDATE public.profiles SET loyalty_points = 1000000 WHERE user_id = '${id(1)}'`,
        `UPDATE public.profiles SET user_id = '${id(3)}' WHERE user_id = '${id(1)}'`,
        `UPDATE public.profiles SET dpdp_consent_at = NOW() WHERE user_id = '${id(1)}'`,
        `UPDATE public.merchants SET status = 'verified', is_verified = true WHERE id = '${id(31)}'`,
        `UPDATE public.merchants SET commission_rate_pct = 0, rating_avg = 5 WHERE id = '${id(30)}'`,
        `UPDATE public.merchants SET owner_user_id = '${id(1)}' WHERE id = '${id(30)}'`,
        `UPDATE public.delivery_partners SET is_verified = true WHERE id = '${id(120)}'`,
        `UPDATE public.delivery_partners SET is_online = true, location_consent_at = NOW() WHERE id = '${id(120)}'`,
        `UPDATE public.delivery_partners SET user_id = '${id(1)}' WHERE id = '${id(120)}'`,
        `UPDATE public.orders SET payment_status = 'captured', grand_total_inr = 0 WHERE id = '${id(60)}'`,
        `UPDATE public.merchant_orders SET status = 'delivered' WHERE id = '${id(70)}'`,
        `UPDATE public.merchant_orders SET subtotal_inr = 0, commission_inr = 0, delivery_otp = '0000' WHERE id = '${id(70)}'`,
        `UPDATE public.deliveries SET status = 'delivered', earnings_inr = 10000 WHERE id = '${id(130)}'`,
        `UPDATE public.deliveries SET partner_id = '${id(121)}' WHERE id = '${id(130)}'`,
      ];
      for (const [role, user] of [
        ['anon', null], ['authenticated', id(1)], ['authenticated', id(3)],
        ['authenticated', id(4)], ['authenticated', id(5)],
      ]) {
        for (const sql of attacks) {
          await assert.rejects(as(db, role, user, sql), { code: '42501' });
        }
      }
      // A mixed safe/unsafe update must fail as one statement, without partial edits.
      await assert.rejects(as(db, 'authenticated', id(1), `UPDATE public.profiles
        SET full_name = 'Mixed attack', loyalty_points = 999 WHERE user_id = '${id(1)}'`), { code: '42501' });
      assert.deepEqual(await as(db, 'authenticated', id(1), `SELECT full_name, loyalty_points
        FROM public.profiles WHERE user_id = '${id(1)}'`), [{ full_name: 'Edited Customer', loyalty_points: 1 }]);
      assert.deepEqual(await as(db, 'service_role', null, `SELECT status, is_verified FROM public.merchants
        WHERE id = '${id(31)}'`), [{ status: 'pending_verification', is_verified: false }]);
      assert.deepEqual(await as(db, 'service_role', null, `SELECT status FROM public.merchant_orders
        WHERE id = '${id(70)}'`), [{ status: 'pending' }]);
    });
    await t.test('insert, replacement upsert and deletion cannot bypass column restrictions', async () => {
      const attacks = [
        `INSERT INTO public.profiles (user_id, full_name, loyalty_points)
          VALUES ('${id(1)}', 'Replaced', 1000000)
          ON CONFLICT (user_id) DO UPDATE SET loyalty_points = EXCLUDED.loyalty_points`,
        `INSERT INTO public.delivery_partners (id, user_id, full_name, phone, vehicle_type, is_verified)
          VALUES ('${id(120)}', '${id(4)}', 'Fake verified', '9999999990', 'bike', true)
          ON CONFLICT (id) DO UPDATE SET is_verified = true`,
        `INSERT INTO public.merchants
          (owner_user_id, category_id, slug, business_name, status, is_verified, contact_phone)
          VALUES ('${id(3)}', '${id(20)}', 'self-verified', 'Fake', 'verified', true, '9999999989')`,
        `DELETE FROM public.profiles WHERE user_id = '${id(1)}'`,
        `DELETE FROM public.delivery_partners WHERE id = '${id(120)}'`,
        `DELETE FROM public.merchant_orders WHERE id = '${id(70)}'`,
        `TRUNCATE public.deliveries CASCADE`,
      ];
      for (const user of [1, 3, 4, 5]) {
        for (const sql of attacks) {
          await assert.rejects(as(db, 'authenticated', id(user), sql), { code: '42501' });
        }
      }
    });
    await t.test('trusted backend updates still support verification, payments and fulfillment', async () => {
      assert.equal((await as(db, 'service_role', null, `UPDATE public.merchants
        SET status = 'verified', is_verified = true, commission_rate_pct = 8
        WHERE id = '${id(31)}' RETURNING id`)).length, 1);
      assert.equal((await as(db, 'service_role', null, `UPDATE public.delivery_partners
        SET is_verified = true, is_online = true, location_consent_at = NOW()
        WHERE id = '${id(120)}' RETURNING id`)).length, 1);
      assert.equal((await as(db, 'service_role', null, `UPDATE public.orders
        SET payment_status = 'captured', updated_at = NOW()
        WHERE id = '${id(60)}' RETURNING id`)).length, 1);
      // Same optimistic-concurrency shape as the authorized order-status route.
      assert.deepEqual(await as(db, 'service_role', null, `UPDATE public.merchant_orders
        SET status = 'confirmed', confirmed_at = NOW(), updated_at = NOW()
        WHERE id = '${id(70)}' AND status = 'pending' RETURNING status`), [{ status: 'confirmed' }]);
      assert.deepEqual(await as(db, 'service_role', null, `UPDATE public.deliveries
        SET status = 'picked_up', picked_up_at = NOW()
        WHERE id = '${id(130)}' RETURNING status`), [{ status: 'picked_up' }]);
      assert.equal((await as(db, 'service_role', null, `UPDATE public.profiles
        SET full_name = 'Deleted User', avatar_url = NULL, updated_at = NOW()
        WHERE user_id = '${id(2)}' RETURNING user_id`)).length, 1);
    });
  } finally {
    await db.close();
  }
});
