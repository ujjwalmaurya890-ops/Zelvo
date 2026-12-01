# Transactional payment processing and capture validation — review issues 5–6

## Rollout (staging first)

Apply `supabase/migrations/0009_atomic_payment_events.sql` after 0008, then
`supabase/migrations/0010_validate_payment_capture.sql`, as the migration/function
owner. If 0009 is already deployed, apply only 0010. Deploy capture-aware
payment/checkout routes **after** 0010. Retire old route instances during the
controlled cutover: pre-0009 routes bypass atomicity, while 0009 capture callers
without evidence now fail closed rather than confirming payments.
Use staging first, then the same release procedure in production. No live
migration, gateway call or deployment is performed by running the tests.

0009 adds:

- `payment_events`: a private, RLS-enabled processed-event ledger, keyed by event
  identity, with full signed payloads accessible only to trusted backend roles.
- `apply_razorpay_payment_event`: a service-only SECURITY DEFINER transaction
  covering payment state, parent/merchant order state, rewards or failure stock
  release, and the processed-event marker.
- `fail_checkout_payment_initialization`: atomic, repeatable local compensation
  for failed gateway initialization; it cannot undo a remote gateway operation.

The functions pin their search path and revoke PUBLIC/browser execution. Browser
app admins cannot call them directly. Existing authentication, ownership and
signature checks remain outside the RPC and are still mandatory.

## Capture-validation contract (0010)

A checkout signature authenticates IDs, not funds. On **every** verify callback,
including duplicates, the backend authenticates the customer, reads the matching
local online payment, checks the HMAC against its stored gateway order ID, and
fetches the payment through Razorpay's authenticated server SDK. It requires:

- `entity = payment`, the requested payment ID, and the stored gateway order ID.
- Both `status = captured` and boolean `captured = true`.
- Integer, positive, safe paise `amount` equal to both local `payments.amount_inr`
  and `orders.grand_total_inr`, with all currency values exactly `INR`.
- A non-COD parent order. Browser-provided capture flags, prices and currency are
  ignored. Decimal rupees are parsed exactly, not rounded using float products.

The route returns **409** with `verified:false` for an authorized/uncaptured
payment and does not invoke fulfillment or issue rewards. The checkout UI shows
that message rather than incorrectly blaming the signature. It does not attempt
manual capture: configure automatic capture or use a separately authorized
capture procedure, then wait for confirmation. Gateway failures or malformed
responses return **503** without state changes. No payment should be retried as a
new charge just because capture is pending.

For a `payment.captured` webhook, the capture entity is authenticated by the
existing raw-body HMAC instead of an additional gateway fetch. Both routes pass
normalized capture evidence separately from the stable event payload. SQL locks
the current payment/parent rows, rechecks status flags, IDs, local amounts,
currency and payment method, then applies the 0009 effects in the same
transaction. This closes the stale-route-read gap. A malformed or mismatched
signed capture event receives non-2xx, with no confirmation, rewards or marker.

0010 renames the old effects function and revokes its execution from **all API
roles, including service_role**. Only the guarded SECURITY DEFINER entrypoint
can invoke it. Calls using the old seven arguments still resolve through the
new defaulted argument, but captures without evidence fail closed. Browser roles
cannot invoke either entrypoint. Minimal `capture_evidence` is persisted on the
private event ledger atomically and is checked even on duplicate calls.

SQL cannot authenticate a remote gateway: service-role code remains trusted to
supply evidence only from a server fetch or verified webhook, never browser
claims. Do not expose this role or add an unguarded route. Evidence demonstrates
capture at the time of the fetch/event, not future settlement, refund absence or
chargeback protection. No historical capture records are retroactively certified;
audit questionable pre-0010 confirmations against Razorpay before fulfillment.

## Processing and retry contract

- Transactions lock the parent order first, then the payment row. This serializes
  competing payment events for the same order, including callback/webhook races.
- Callbacks use `verify:<payment-id>`. Webhooks use `x-razorpay-event-id` when
  present, otherwise a SHA-256 digest of the signed raw request body. The fallback
  dedupes identical bodies; semantically equivalent differently encoded events
  may have separate IDs, so business effects are independently idempotent too.
- A processed-event row commits in the **same** transaction as all its effects.
  Errors roll back everything. Reusing an event key with different data is an
  error, not a successful duplicate. Different event IDs for the same capture do
  not issue duplicate points; failure releases only newly failed child orders.
- A duplicate is acknowledged only when its event marker exists. An existing
  `payments.status = captured` row alone does not skip downstream effects. This
  also repairs pending order/reward effects on a legacy captured payment when a
  valid capture is redelivered, though it is not a universal historical repair.
- Database errors, null/invalid RPC results and missing payment rows produce HTTP
  **503** with `Retry-After: 5`, not `{received:true}`. This includes a webhook
  arriving before its payment row was inserted. Verify callbacks report binding
  conflicts as **409**; invalid signatures/ownership remain rejected.
- Delayed failure cannot downgrade captured/refunded state. Delayed capture cannot
  reverse refunded state. Such deliberately ignored events still get markers.
- Capture **after a failed order has released its reservation** is not confirmed
  automatically. It remains unprocessed and returns 503 for reconciliation; the
  code will not fulfill against already-released stock. Repeated redelivery alone
  cannot resolve this case.
- Gateway-initialization compensation commits local failed states and stock
  release together. A compensation error is surfaced as 503. The checkout UI's
  ability to resume/retry an existing order remains issue 8, not solved here.

## Run tests

Database tests need only the isolated install and exercise real PostgreSQL
functions with failures injected by triggers **inside** a transaction:

```sh
npm ci --prefix tests/database
npm test --prefix tests/database
```

They cover rollback after downstream reward/inventory/refund failures; retry;
duplicate callback/webhook delivery; event-key collisions; bindings; monotonic
state handling; compensation; browser access denial; invalid/missing capture
evidence; locked amount/currency comparisons; blocked unguarded calls; and atomic
capture-evidence persistence. Shared fixture code is
in `tests/database/fixtures.mjs`. The database-security workflow runs both suites.

Route tests use mocked gateway/auth/database boundaries and a scoped Vitest
configuration so they do not discover unrelated Playwright or Node tests:

```sh
npm ci
npm run test:payments
```

They verify authentication/ownership/signature gates, one-RPC mutations, durable
event keys, duplicate responses, malformed/unknown event handling, and retryable
error responses. Capture tests cover authorization-only and inconsistent flags,
wrong IDs, under/overpayment, currency mismatches, malformed responses, gateway
failure/retry, local record mismatches, and exact paise conversion. The SDK and
signatures are mocked at route boundaries: these tests do not prove live gateway
capture or real network behavior.

## Live staging checks and reconciliation

Embedded PostgreSQL has no PostGIS and does not model independent concurrent
Postgres sessions or Supabase HTTP/JWT processing. Before production:

1. Send a callback and webhook concurrently against one staging order, using
   separate connections. Confirm one reward issuance and consistent states.
2. Deliver each event repeatedly and in different orders. Confirm duplicates and
   deliberately ignored late events behave as documented.
3. Inject a database failure before final commit in staging. Confirm no partial
   states or marker remain, then retry after removing the failure.
4. Deliver a webhook before inserting its payment record. Confirm non-2xx, then
   retry after the record exists. Check the gateway's actual retry configuration.
5. Inspect pre-migration partial failures: a child already marked failed may have
   stock release missing, with no durable history to infer it safely. Reconcile
   such records against gateway status, stock reservations and the reward ledger
   rather than blindly replaying stock-restoration functions.
6. Alert on persistent webhook 503s. Investigate event-key conflicts, captures
   after failure, unknown payment rows, and remote gateway orders created without
   a matching local payment record. Reconcile captured funds, stock and required
   refunds using trusted operational procedures; do not force a capture by merely
   editing a status or deleting event markers. Automated reconciliation is not
   supplied by this change.

7. With Razorpay test-mode manual capture, submit an authorized-only callback:
   expect 409, pending order state and no points. Capture that payment through
   the authorized gateway test procedure, then retry the callback or deliver its
   signed capture webhook; expect one confirmation and one reward issuance.
8. Simulate wrong amounts, currency, IDs, or a changed local amount before the
   RPC. Expect no mutations. Verify missing gateway credentials and network
   failures return 503, not a successful verification.
9. Verify the new SDK fetch uses server credentials, and capture evidence on
   processed events matches Razorpay test-mode records. Ensure old routes are
   drained; do not restore execution on the unguarded effects function.

## Explicitly not fixed here
- **Issue 7:** whole-order refund behavior is preserved, but made atomic. Partial
  refund allocation, cancellation-triggered refund initiation and reward reversals
  remain incorrect/incomplete and must be fixed before production.
- **Issues 8–10:** resume-payment UX, stock reservation expiry/consumption and all
  checkout invariants are not implemented here. The generic cancellation restore
  RPC is not made globally idempotent by the event-specific failure guard.
- Remote Razorpay requests and PostgreSQL cannot share a database transaction.
  Gateway timeouts, compensation failures and ambiguous remote/local outcomes
  still require reconciliation. Existing authorized order-status routes also
  remain outside this payment-event transaction.
- The full application typecheck currently reports unrelated undefined handlers
  `onOpenAi` and `onJumpToZones` in `floating-navbar.tsx`; application lint/E2E
  tooling remains review issue 14. Scoped tests passing are not launch approval.
