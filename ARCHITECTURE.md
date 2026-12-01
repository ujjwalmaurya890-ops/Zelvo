# ZELVO Architecture

## System Layers

1. **Client Layer (`src/components/`, `src/app/`)**: Mobile-first Next.js App Router UI using the Midnight Aurora design system (`#10131C`, `#171D29`, `#202938`, `#5795FF`, `#64DDB2`, `#A99BFF`, `#F5F7FA`).
2. **API & Security Layer (`src/app/api/`, `src/middleware.ts`)**: Zod-validated Route Handlers with Supabase SSR session checks, RBAC (`has_app_role`), and Redis/in-memory rate limiting.
3. **Transactional Data Layer (`supabase/migrations/`)**:
   - `0001_initial_schema.sql`: 33 normalized tables + PostGIS `service_zones` & `business_locations`.
   - `0002_rls_policies.sql`: Row-Level Security across Customer, Merchant, Delivery, and Super Admin roles.
   - `0003_atomic_checkout_and_auth_triggers.sql`: `handle_new_auth_user` trigger, `create_atomic_checkout` RPC (`FOR UPDATE OF inv`), `restore_inventory_for_merchant_order` RPC.
   - `0004_coupon_checkout_and_fixes.sql`: Server-side coupon validation inside atomic checkout.
   - `0005_zelvo_rewards_and_community.sql`: Immutable `reward_ledger`, `referrals`, `product_qna`, `review_replies`, and `review_reports`.
   - `0006_sensitive_table_rls.sql`: RLS and explicit least-privilege grants for the 13 previously uncovered tables. See [access contract and tests](tests/database/README.md).
   - `0007_restrict_privileged_rpc_execution.sql`: Restricts checkout, inventory-restoration, and reward RPCs to the service role, removes direct trigger-function access, and pins privileged function search paths.
   - `0008_restrict_sensitive_row_updates.sql`: Replaces broad browser writes with owner-scoped column allowlists for profiles, merchants and delivery partners; order and delivery mutations require trusted backend access.
   - `0009_atomic_payment_events.sql`: Private processed-event ledger and service-only transactions for callback/webhook effects and gateway-initialization compensation. See [payment transaction semantics and limits](tests/payments/README.md).
   - `0010_validate_payment_capture.sql`: Guarded capture entrypoint validates gateway capture evidence against locked payment/order amounts and bindings, persists audit evidence, and removes API access to unguarded effects.
