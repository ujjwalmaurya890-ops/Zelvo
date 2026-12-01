import assert from 'node:assert/strict';
import { test } from 'node:test';
import { PGlite } from '@electric-sql/pglite';
import { bootstrap, as, id } from './fixtures.mjs';

async function withDb(run) {
  const db = new PGlite();
  try {
    await bootstrap(db);
    await db.exec(`
      UPDATE public.payments SET gateway_order_id = 'rzp_order_a' WHERE id = '${id(90)}';
      INSERT INTO public.payments (id, order_id, gateway_order_id, amount_inr)
        VALUES ('${id(91)}', '${id(61)}', 'rzp_order_b', 100);
      INSERT INTO public.inventory (variant_id, merchant_id, stock_qty, reserved_qty)
        VALUES ('${id(51)}', '${id(30)}', 10, 2);
    `);
    await run(db);
  } finally {
    await db.close();
  }
}

async function event(db, key, type = 'payment.captured', options = {}) {
  await db.exec('RESET ROLE; SET ROLE service_role');
  const capture = Object.hasOwn(options, 'capture') ? options.capture : {
    entity: 'payment', id: options.gatewayPayment ?? 'pay_a',
    order_id: options.gatewayOrder ?? 'rzp_order_a', amount: 10000,
    currency: 'INR', status: 'captured', captured: true,
  };
  const { rows } = await db.query(`SELECT public.apply_razorpay_payment_event($1, $2, $3, $4, $5, $6, $7, $8) AS result`, [
    key, type, options.gatewayOrder ?? 'rzp_order_a', options.gatewayPayment ?? 'pay_a',
    options.payload ?? { event: type, test: true }, options.signature ?? null, options.order ?? id(60),
    type === 'payment.captured' ? capture : null,
  ]);
  return rows[0].result;
}

async function snapshot(db) {
  await db.exec('RESET ROLE');
  const value = async (sql) => (await db.query(sql)).rows;
  return {
    payment: await value(`SELECT status, gateway_payment_id FROM public.payments WHERE id = '${id(90)}'`),
    order: await value(`SELECT payment_status FROM public.orders WHERE id = '${id(60)}'`),
    child: await value(`SELECT status FROM public.merchant_orders WHERE id = '${id(70)}'`),
    stock: await value('SELECT reserved_qty FROM public.inventory'),
    points: await value(`SELECT loyalty_points FROM public.profiles WHERE user_id = '${id(1)}'`),
    rewards: await value('SELECT points_delta FROM public.reward_ledger'),
    events: await value('SELECT event_key, outcome, capture_evidence FROM public.payment_events ORDER BY event_key'),
  };
}

// Failure injection happens inside PostgreSQL, after earlier statements in the
// RPC have executed. A mocked RPC response cannot prove rollback semantics.
async function inject(db, table, condition = 'true') {
  await db.exec(`RESET ROLE;
    CREATE FUNCTION public.test_payment_failure() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN
      IF ${condition} THEN RAISE EXCEPTION 'injected transaction failure'; END IF;
      RETURN NEW;
    END; $$;
    CREATE TRIGGER injected_failure BEFORE UPDATE ON public.${table}
      FOR EACH ROW EXECUTE FUNCTION public.test_payment_failure();
  `);
}
async function removeInjection(db, table) {
  await db.exec(`RESET ROLE; DROP TRIGGER injected_failure ON public.${table}; DROP FUNCTION public.test_payment_failure();`);
}

test('capture rolls back payment, order, rewards and event marker on downstream failure; retry succeeds', async () => withDb(async (db) => {
  const before = await snapshot(db);
  await inject(db, 'profiles');
  await assert.rejects(event(db, 'webhook:cap-a'), /injected transaction failure/);
  assert.deepEqual(await snapshot(db), before);
  await removeInjection(db, 'profiles');
  const result = await event(db, 'webhook:cap-a');
  assert.equal(result.idempotent_replay, false);
  assert.equal(result.payment_status, 'captured');
  const after = await snapshot(db);
  assert.deepEqual(after.child, [{ status: 'confirmed' }]);
  assert.deepEqual(after.points, [{ loyalty_points: 1 }]);
  assert.equal(after.events.length, 1);
  assert.equal((await event(db, 'webhook:cap-a')).idempotent_replay, true);
  // Callback and webhook have distinct IDs but their business effects dedupe.
  await event(db, 'verify:pay_a', 'payment.captured', { signature: 'signed' });
  const both = await snapshot(db);
  assert.equal(both.events.length, 2);
  assert.deepEqual(both.rewards, [{ points_delta: 1 }]);
  assert.deepEqual(both.points, [{ loyalty_points: 1 }]);
  assert.deepEqual(both.stock, [{ reserved_qty: 2 }]);
}));

test('a legacy captured payment snapshot does not skip incomplete downstream effects', async () => withDb(async (db) => {
  await db.exec(`UPDATE public.payments SET status = 'captured', gateway_payment_id = 'pay_a' WHERE id = '${id(90)}'`);
  await event(db, 'webhook:legacy');
  const result = await snapshot(db);
  assert.deepEqual(result.order, [{ payment_status: 'captured' }]);
  assert.deepEqual(result.child, [{ status: 'confirmed' }]);
  assert.deepEqual(result.points, [{ loyalty_points: 1 }]);
}));

test('failure event rolls back status and stock changes; retries release stock only once', async () => withDb(async (db) => {
  const before = await snapshot(db);
  await inject(db, 'inventory');
  await assert.rejects(event(db, 'webhook:fail-a', 'payment.failed'), /injected transaction failure/);
  assert.deepEqual(await snapshot(db), before);
  await removeInjection(db, 'inventory');
  await event(db, 'webhook:fail-a', 'payment.failed');
  assert.equal((await event(db, 'webhook:fail-a', 'payment.failed')).idempotent_replay, true);
  await event(db, 'webhook:another-failure-delivery', 'payment.failed');
  const after = await snapshot(db);
  assert.deepEqual(after.payment, [{ status: 'failed', gateway_payment_id: null }]);
  assert.deepEqual(after.order, [{ payment_status: 'failed' }]);
  assert.deepEqual(after.child, [{ status: 'failed_payment' }]);
  assert.deepEqual(after.stock, [{ reserved_qty: 1 }]);
  // A late capture must not fulfill an order whose reservation was released.
  await assert.rejects(event(db, 'webhook:late-capture'), /requires reconciliation/);
  assert.deepEqual(await snapshot(db), after);
}));

test('late failure cannot downgrade captured payment or release its inventory', async () => withDb(async (db) => {
  await event(db, 'webhook:captured-first');
  const before = await snapshot(db);
  const result = await event(db, 'webhook:late-failure', 'payment.failed');
  assert.equal(result.outcome, 'ignored');
  const after = await snapshot(db);
  for (const key of ['payment', 'order', 'child', 'stock', 'points', 'rewards']) {
    assert.deepEqual(after[key], before[key], key);
  }
}));

test('refund effects are atomic and delayed capture/failure cannot undo refunded state', async () => withDb(async (db) => {
  await event(db, 'webhook:cap-before-refund');
  const before = await snapshot(db);
  await inject(db, 'merchant_orders', "NEW.status = 'refunded'");
  await assert.rejects(event(db, 'webhook:refund-a', 'refund.processed'), /injected transaction failure/);
  assert.deepEqual(await snapshot(db), before);
  await removeInjection(db, 'merchant_orders');
  await event(db, 'webhook:refund-a', 'refund.processed');
  assert.equal((await event(db, 'webhook:refund-a', 'refund.processed')).idempotent_replay, true);
  assert.equal((await event(db, 'webhook:late-cap')).outcome, 'ignored');
  assert.equal((await event(db, 'webhook:late-fail', 'payment.failed')).outcome, 'ignored');
  const after = await snapshot(db);
  assert.deepEqual(after.payment, [{ status: 'refunded', gateway_payment_id: 'pay_a' }]);
  assert.deepEqual(after.order, [{ payment_status: 'refunded' }]);
  assert.deepEqual(after.child, [{ status: 'refunded' }]);
  assert.equal(after.rewards.length, 1);
}));

test('missing payment records are retryable and event IDs cannot be reused for different data', async () => withDb(async (db) => {
  const before = await snapshot(db);
  await assert.rejects(event(db, 'webhook:early', 'payment.captured', { gatewayOrder: 'not-yet-created' }), { code: 'P0002' });
  assert.deepEqual(await snapshot(db), before);
  await db.exec(`RESET ROLE; UPDATE public.payments SET gateway_order_id = 'not-yet-created' WHERE id = '${id(90)}'`);
  await event(db, 'webhook:early', 'payment.captured', { gatewayOrder: 'not-yet-created' });
  const applied = await snapshot(db);
  await assert.rejects(event(db, 'webhook:early', 'payment.captured', {
    gatewayOrder: 'not-yet-created', payload: { changed: true },
  }), { code: '22023' });
  await assert.rejects(event(db, 'webhook:early', 'payment.captured', {
    gatewayOrder: 'rzp_order_b', gatewayPayment: 'pay_b', order: id(61),
  }), { code: '22023' });
  assert.deepEqual(await snapshot(db), applied);
}));

test('order/payment bindings are enforced within the transaction', async () => withDb(async (db) => {
  const before = await snapshot(db);
  await assert.rejects(event(db, 'verify:mismatch', 'payment.captured', { order: id(61) }), { code: '22023' });
  assert.deepEqual(await snapshot(db), before);
  await event(db, 'verify:pay_a');
  const captured = await snapshot(db);
  await assert.rejects(event(db, 'verify:other', 'payment.captured', { gatewayPayment: 'pay_other' }), { code: '22023' });
  assert.deepEqual(await snapshot(db), captured);
}));

test('gateway-initialization compensation is atomic, repeatable, and cannot downgrade captured orders', async () => withDb(async (db) => {
  const compensate = () => as(db, 'service_role', null, `SELECT public.fail_checkout_payment_initialization('${id(60)}')`);
  const before = await snapshot(db);
  await inject(db, 'inventory');
  await assert.rejects(compensate(), /injected transaction failure/);
  assert.deepEqual(await snapshot(db), before);
  await removeInjection(db, 'inventory');
  await compensate();
  const failed = await snapshot(db);
  await compensate();
  assert.deepEqual(await snapshot(db), failed);
  assert.deepEqual(failed.stock, [{ reserved_qty: 1 }]);
  // A second, independently captured parent is not touched by compensation.
  await event(db, 'webhook:cap-b', 'payment.captured', { gatewayOrder: 'rzp_order_b', gatewayPayment: 'pay_b', order: id(61) });
  await as(db, 'service_role', null, `SELECT public.fail_checkout_payment_initialization('${id(61)}')`);
  assert.deepEqual(await as(db, 'service_role', null, `SELECT payment_status FROM public.orders WHERE id = '${id(61)}'`), [{ payment_status: 'captured' }]);
}));

test('payment event ledger and both mutation RPCs are service-only', async () => withDb(async (db) => {
  await event(db, 'webhook:private');
  for (const [role, user] of [['anon', null], ['authenticated', id(1)], ['authenticated', id(5)], ['rpc_unprivileged', null]]) {
    await assert.rejects(as(db, role, user, 'SELECT * FROM public.payment_events'), { code: '42501' });
    await assert.rejects(as(db, role, user, `SELECT public.fail_checkout_payment_initialization('${id(60)}')`), { code: '42501' });
    await assert.rejects(as(db, role, user, `SELECT public.apply_razorpay_payment_event(
      'forged', 'payment.captured', 'rzp_order_a', 'pay_a', '{}', NULL, NULL)`), { code: '42501' });
    await assert.rejects(as(db, role, user, 'TRUNCATE public.payment_events'), { code: '42501' });
  }
}));

test('capture requires strict gateway evidence and leaves no effects for rejected evidence', async () => withDb(async (db) => {
  const valid = {
    entity: 'payment', id: 'pay_a', order_id: 'rzp_order_a', amount: 10000,
    currency: 'INR', status: 'captured', captured: true,
  };
  const before = await snapshot(db);
  for (const capture of [null, {}, [], { ...valid, status: 'authorized' }, { ...valid, captured: false },
    { ...valid, captured: 'true' }, { ...valid, id: 'pay_other' }, { ...valid, order_id: 'wrong_order' },
    { ...valid, amount: 9999 }, { ...valid, amount: 10001 }, { ...valid, amount: 10000.5 },
    { ...valid, amount: '10000' }, { ...valid, amount: 0 }, { ...valid, amount: -1 },
    { ...valid, currency: 'USD' }, { ...valid, amount: 1e20 },
  ]) {
    await assert.rejects(event(db, 'webhook:invalid-evidence', 'payment.captured', { capture }), { code: '22023' });
    assert.deepEqual(await snapshot(db), before);
  }
  // Legacy callers supplying only the old seven args must fail closed too.
  await assert.rejects(as(db, 'service_role', null, `SELECT public.apply_razorpay_payment_event(
    'verify:old-client', 'payment.captured', 'rzp_order_a', 'pay_a', '{}', 'signature', '${id(60)}')`), { code: '22023' });
  assert.deepEqual(await snapshot(db), before);
}));

test('capture compares both locked local amounts, currency and payment method', async () => withDb(async (db) => {
  for (const sql of [
    `UPDATE public.payments SET amount_inr = 99.99 WHERE id = '${id(90)}'`,
    `UPDATE public.orders SET grand_total_inr = 100.01 WHERE id = '${id(60)}'`,
    `UPDATE public.payments SET currency = 'USD' WHERE id = '${id(90)}'`,
    `UPDATE public.orders SET payment_method = 'cod' WHERE id = '${id(60)}'`,
  ]) {
    await db.exec(`RESET ROLE; ${sql}`);
    const before = await snapshot(db);
    await assert.rejects(event(db, 'verify:stale-route-read'), { code: '22023' });
    assert.deepEqual(await snapshot(db), before);
    await db.exec(`RESET ROLE;
      UPDATE public.payments SET amount_inr = 100, currency = 'INR' WHERE id = '${id(90)}';
      UPDATE public.orders SET grand_total_inr = 100, payment_method = 'upi' WHERE id = '${id(60)}';
    `);
  }
  await db.exec(`RESET ROLE;
    UPDATE public.payments SET amount_inr = 100.01 WHERE id = '${id(90)}';
    UPDATE public.orders SET grand_total_inr = 100.01 WHERE id = '${id(60)}';
  `);
  assert.equal((await event(db, 'verify:matching', 'payment.captured', { capture: {
    entity: 'payment', id: 'pay_a', order_id: 'rzp_order_a', amount: 10001,
    currency: 'INR', status: 'captured', captured: true,
  } })).payment_status, 'captured');
}));

test('capture audit evidence is atomic with fulfillment and validated even on replay', async () => withDb(async (db) => {
  const before = await snapshot(db);
  await inject(db, 'payment_events');
  await assert.rejects(event(db, 'verify:audit-failure'), /injected transaction failure/);
  assert.deepEqual(await snapshot(db), before);
  await removeInjection(db, 'payment_events');
  await event(db, 'verify:audit-failure');
  const after = await snapshot(db);
  assert.equal(after.events[0].capture_evidence.status, 'captured');
  assert.equal(after.events[0].capture_evidence.amount, 10000);
  await assert.rejects(event(db, 'verify:audit-failure', 'payment.captured', { capture: null }), { code: '22023' });
  assert.deepEqual(await snapshot(db), after);
  assert.equal((await event(db, 'verify:audit-failure')).idempotent_replay, true);
}));

test('unguarded effects cannot be called even with the service role', async () => withDb(async (db) => {
  await assert.rejects(as(db, 'service_role', null, `SELECT public.apply_razorpay_payment_event_effects(
    'forged:unguarded', 'payment.captured', 'rzp_order_a', 'pay_a', '{}', NULL, NULL)`), { code: '42501' });
  await db.exec('RESET ROLE');
  const { rows } = await db.query(`SELECT to_regprocedure(
    'public.apply_razorpay_payment_event(text,text,text,text,jsonb,text,uuid)') AS obsolete`);
  assert.equal(rows[0].obsolete, null);
  const before = await snapshot(db);
  for (const role of ['anon', 'authenticated', 'rpc_unprivileged']) {
    await assert.rejects(as(db, role, null, `SELECT public.apply_razorpay_payment_event(
      'forged', 'payment.captured', 'rzp_order_a', 'pay_a', '{}', NULL, NULL, '{}')`), { code: '42501' });
  }
  assert.deepEqual(await snapshot(db), before);
}));
