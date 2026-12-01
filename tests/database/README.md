# Database access and payment regression checks — issues 1–3 and 5–6

## Rollout

The maintained application is at the repository root. The outdated ZIP was
removed from the working tree; its copy in Git history is not a deployment artifact.

As `postgres`/the migration and function owner, apply the following first in a
staging Supabase project:

1. `supabase/migrations/0006_sensitive_table_rls.sql` after 0001–0005.
2. `supabase/migrations/0007_restrict_privileged_rpc_execution.sql` after 0006.
3. `supabase/migrations/0008_restrict_sensitive_row_updates.sql` after 0007.
4. `supabase/migrations/0009_atomic_payment_events.sql` after 0008.
5. `supabase/migrations/0010_validate_payment_capture.sql` after 0009; follow the
   [payment transaction/capture cutover and reconciliation guide](../payments/README.md).

Apply only pending migrations on an existing installation: if 0009 is already
deployed, apply only 0010 before deploying capture-aware payment routes. Do not
rerun historical migrations. For a fresh database, apply all ten in filename
order, then `supabase/seed.sql`. The one-line qualified column fix in 0002 makes
fresh installation possible.

0006–0010 are individually transactional: if a statement fails, that
migration's changes roll back. They assume the standard Supabase `anon`,
`authenticated`, and `service_role` database roles. Do not run them through a
browser client. No live database is changed by the tests. After staging
verification, apply the pending migration(s) to production using the same
privileged migration mechanism. Do not restore broad grants to troubleshoot.

### Access contract for the 13 newly protected tables

| Tables | Browser access | Writes |
| --- | --- | --- |
| `roles`, `permissions`, `role_permissions` | Authenticated super-admin reads | Service role only |
| `user_roles` | Own assignments; super-admin reads all | Service role only |
| `payments`, `refunds` | None, even for browser super-admins | Service role only |
| `order_items` | Owning customer, owning merchant, or super-admin reads | Service role only |
| `wishlists` | Owner CRUD, including ownership checks on writes | Owner or service role |
| `ai_conversations` | Owner or super-admin reads | Service role only |
| `ai_usage_logs` | Super-admin reads | Service role only |
| `business_locations` | Verified merchant locations; owner/admin can read unpublished locations | Service role only |
| `merchant_categories` | Active categories; admin can read inactive | Service role only |
| `promotions` | Active, current promotions for verified merchants or platform-wide; admin reads all | Service role only |

Financial rows intentionally have no browser SELECT grant because they contain
signatures and raw gateway payloads. Customers continue to read payment status
from their own `orders` rows. RBAC assignment and catalog administration require
trusted service-side code or migration-owner SQL, not a browser admin client.
`has_app_role` and the auth signup trigger continue to work as SECURITY DEFINER
functions owned by the migration owner.

### Privileged RPC access contract (0007)

| Function | Browser execution | Backend execution |
| --- | --- | --- |
| `create_atomic_checkout(uuid, uuid, payment_method, text, text)` | Denied | Service role / function owner |
| `restore_inventory_for_merchant_order(uuid)` | Denied | Service role / function owner |
| `award_zelvo_order_points(uuid, uuid, integer)` | Denied | Service role / function owner |
| `handle_new_auth_user()` | No direct execution | Existing auth trigger binding only (owner retains privileges) |
| `has_app_role(app_role)` | Allowed; checks only the current user's roles | Allowed |

Revocation covers both inherited `PUBLIC` execution and explicit `anon` and
`authenticated` grants. Application roles such as `super_admin` do not grant
SQL service-role privileges. Existing Next.js handlers already invoke mutation
RPCs through `createSupabaseAdminClient`; no browser credentials are changed or
service-role secrets exposed. Authentication, ownership, payment signatures, and
transition checks in these handlers remain necessary: the service-role functions
still trust their backend callers' arguments.

Privileged search paths are pinned to `pg_catalog, public, pg_temp`. Signup
provisioning continues via the existing trigger even without direct RPC execute
privileges. Future migrations adding/replacing privileged functions or overloads
must preserve explicit grants; PostgreSQL defaults allow PUBLIC execution on new
functions. Audit any nonstandard database roles/grants separately.

### Owner-editable columns and backend-only state (0008)

0008 clears browser grants at both table and column level for `profiles`,
`merchants`, `delivery_partners`, `orders`, `merchant_orders`, and `deliveries`,
including grants inherited through PUBLIC. It replaces broad update policies
with owner-only policies and explicit column UPDATE grants:

| Table | Owner-editable columns |
| --- | --- |
| `profiles` | `full_name`, `avatar_url`, `preferred_locale` |
| `merchants` | `business_name`, `description`, `logo_url`, `cover_url`, `contact_phone`, `contact_email`, `min_order_inr`, `avg_prep_minutes`, `is_delivery_enabled`, `is_pickup_enabled` |
| `delivery_partners` | `full_name`, `phone`, `vehicle_type`, `vehicle_number` |
| `orders`, `merchant_orders`, `deliveries` | None; use authorized backend handlers |

No browser INSERT, DELETE, replacement UPSERT or TRUNCATE is allowed on these
six tables. A mixed update containing even one protected column fails atomically.
IDs, ownership, reward balances, verification, commissions, ratings, KYC fields,
consent evidence, duty state, and timestamps are not browser-writable. Even app
admins must use trusted backend code for those changes. Safe field edits are
owner-only; admins retain their existing read access, not arbitrary profile
edit access. Existing public merchant discovery is preserved.

The signup trigger, reward RPC, checkout RPC, payment handlers, account deletion
handler and order-status handler keep their trusted database write privileges.
The latter already uses the service-role client after authorization checks, so
no new generic update endpoint is needed. These tests verify database privileges,
not route-level authorization or end-to-end workflows.

0008 does not add missing merchant-verification or delivery-consent/duty endpoints
or wire up delivery controls (the latter remains issue 13). Do not work around
missing endpoints by restoring broad browser grants. Backend validation and
server-maintained timestamps remain the backend's responsibility.

### Payment event transactions (0009)

`payment_events` has RLS and no browser access. Both
`apply_razorpay_payment_event` and `fail_checkout_payment_initialization` are
service-only, with pinned search paths. Events and their database effects commit
atomically; failure stock release is guarded by newly transitioned child rows.
The [payment guide](../payments/README.md) describes retry identities, late-event
handling, capture validation, reconciliation limits and the still-open refund
findings. 0010 wraps the effects with locked capture/amount/currency validation,
removes all API-role access to the unguarded implementation, and persists private
capture evidence atomically. Old capture calls lacking evidence fail closed.

`payment-events.test.mjs` injects failures into PostgreSQL triggers to prove that
payment/order status, rewards, inventory and event markers roll back together.
The original access tests and the new payment tests share `fixtures.mjs`; the
isolated test command runs both suites. Payment HTTP route tests use a separate
root command (`npm run test:payments`) and mocked auth/gateway/database boundaries.

## Run locally

Use Node.js 22 as declared in the root `.nvmrc`; no application dependencies,
Docker, credentials, or live database are required:

```sh
npm ci --prefix tests/database
npm test --prefix tests/database
```

The isolated lockfile avoids coupling database checks to the application's
currently incomplete lint/build/test tooling. The separate database-security
GitHub Actions workflow runs the same commands.

Tests load the migrations into embedded PostgreSQL (PGlite), create Supabase-like
roles and auth identities, then exercise actual grants and row policies. They
check RLS coverage, blocked privileged writes/TRUNCATE, role checks, order and AI
isolation, forged wishlist ownership, public catalog filtering, and service-role
financial access. RPC checks simulate both default PUBLIC privileges and explicit
browser-role grants, verify permission-denied errors for all browser identities,
and exercise service-role checkout, checkout replay, inventory restoration,
reward issuance/deduplication, pinned search paths, and signup-trigger behavior.
Update tests also simulate pre-existing table and column grants to PUBLIC and
browser roles, inspect every protected table's column privileges, verify safe
owner edits and cross-owner isolation, reject mixed updates and replacement
upserts, and exercise trusted backend writes.

### Limits and staging checks

PGlite has no PostGIS. The harness substitutes geography column types with text
and omits GIS indexes/functions from 0001; the authorization migrations are not
rewritten. `auth.uid()` and the minimal `auth.users` table are local test stubs.
These tests do not validate PostGIS, Supabase HTTP/JWT handling, nonstandard
inherited database roles/grants, or the whole application.

On staging with real Supabase identities, verify:

1. Anonymous discovery still shows active categories and verified locations.
2. Customer A cannot read customer B's items, wishlist, or AI conversations.
3. A customer cannot insert a super-admin assignment or alter a payment.
4. Merchant owners can read their own order items, not unrelated orders.
5. Admin role checks and server-side payment writes still succeed.
6. No browser role can read payments/refunds or truncate any protected table.
7. Direct calls to each mutation RPC fail for anonymous users and authenticated
   customers, merchants, delivery partners, and app admins, including calls with
   another user's identifiers. Use staging fixtures, not production orders.
8. Authenticated checkout and authorized cancellation still work through backend
   routes; signature-verified payment handling can award points via the service
   role, and new signups still receive profiles and customer roles.

9. Safe profile, merchant and partner detail edits succeed only on the owner's
   rows; app admins cannot directly edit another user's profile details.
10. Attempts to self-award points, verify a merchant/partner, change commission
    or ownership, or directly change payment/order/delivery state fail for every
    browser role. Test replacement upserts and mixed safe/protected updates too.
11. Authorized server-side status updates and account anonymization still have
    database permission to run; test HTTP routes separately with staging fixtures.

**Remaining security work:** the other review findings remain open. These
migrations close direct table exposure, browser access to privileged mutation
RPCs, and broad writes on the six sensitive state tables, not all attack paths.
Payment-failure inventory release is now transactionally guarded, but the generic
cancellation restoration RPC, stock lifecycle, refund business rules and other
review findings still need work. Capture checks require live gateway verification
in staging; database tests cannot authenticate an external payment provider. Backend callers remain trusted.
This is not a declaration of production readiness.
