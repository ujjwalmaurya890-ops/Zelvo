# ZELVO Security Architecture

## Database hardening status

Migration `0006_sensitive_table_rls.sql` adds RLS and explicit grants for the 13
previously uncovered tables. Migration `0007_restrict_privileged_rpc_execution.sql`
restricts checkout, inventory-restoration, and reward mutation RPCs to the service
role (and trusted database owner), removes direct trigger-function access, and
pins privileged search paths. Browser super-admins cannot execute those mutation
RPCs; backend handlers already use the service-role client. `has_app_role` remains
browser-callable for self-scoped role checks and RLS.

Migration `0008_restrict_sensitive_row_updates.sql` removes row-wide browser
writes on profiles, merchants, delivery partners, orders, merchant orders and
deliveries. Owners can edit only allowlisted profile/store/contact fields;
rewards, verification, commissions, ownership, payment and fulfillment state stay
server-controlled. Browser app admins must also use authorized backend routes
for privileged changes. Both table and legacy column grants are reset.

Migration `0009_atomic_payment_events.sql` adds a private processed-event ledger
and service-only transactions for callback/webhook state changes, rewards and
failure inventory release. Database errors return retryable failures, not false
successful replays. Gateway-initialization compensation is transactional too.
See [payment event semantics, staging and reconciliation](tests/payments/README.md).
Migration `0010_validate_payment_capture.sql` requires capture evidence: verify
callbacks fetch payment state with server credentials; capture webhooks use their
HMAC-authenticated entity. Both require explicit captured status/flag and exact
payment/order IDs, INR currency and integer-paise amount comparisons against
locked local records. The unguarded effects RPC is no longer API-executable;
private event records retain capture evidence. Authorized-only callbacks do not
confirm orders or award points. Refund allocation/initiation (issue 7) remains
open; capture does not guarantee settlement or protection against later refunds.

See the [rollout, access matrix, test limitations, and remaining security
findings](tests/database/README.md). The other review findings remain open;
these controls are not a production security certification.

## Controls Implemented

- **Payment Integrity**: `POST /api/payments/verify` authenticates the customer, verifies `orders.user_id === user.id`, checks idempotency, verifies `payments` row ownership, and validates Razorpay HMAC-SHA256 signatures using `crypto.timingSafeEqual`. `POST /api/payments/webhook` enforces webhook signature verification, replay protection, and automatic inventory release on `payment.failed`.
- **RBAC & Isolation**: `PATCH /api/orders/[id]/status` enforces role-specific transitions (Merchant, assigned Delivery Partner, Customer cancellation only on `pending`/`confirmed`, or Super Admin). All admin routes check `has_app_role('super_admin')` server-side.
- **Database Safety**: Row-Level Security is enabled on sensitive tables; `SUPABASE_SERVICE_ROLE_KEY` is isolated to `src/lib/supabase/admin.ts` (server-only).
- **AI Security**: `POST /api/ai/chat` enforces 8 KB payload limits, per-user/IP rate limiting (`15 req / 60s`), server-only `GEMINI_API_KEY`, and `ai_usage_logs`.
- **Indian Privacy (DPDP Act)**: Pre-permission geolocation rationale modal, consent-gated delivery location sharing with 7-day expiry, and `POST /api/account/delete` anonymization workflow.
