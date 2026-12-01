# ZELVO Production Launch Checklist

- [ ] Deploy the maintained repository-root source, not the historical ZIP; use Node.js 22 and `npm ci` with the root lockfile.
- [ ] `npm run test:repository` passes on a fresh checkout; deployment Root Directory is the repository root.
- [ ] All 10 Supabase SQL migrations (`0001`–`0010`) and `seed.sql` applied to production PostGIS database.
- [ ] [Database access regression tests and staging checks](tests/database/README.md) pass after applying migrations `0006`–`0010`.
- [ ] [Payment transaction/capture rollout and reconciliation checks](tests/payments/README.md) completed: apply 0010 after 0009 before deploying capture-aware routes, retire old route instances, and monitor persistent webhook failures.
- [ ] `npm run test:payments` passes; live staging proves authorized-only payments remain unconfirmed and captured payments require matching IDs, amount and INR currency.
- [ ] Configure and verify Razorpay automatic capture or an authorized operational capture procedure; waiting for capture must not initiate duplicate charges. Refund business rules (issue 7) are separately resolved before launch.
- [ ] Safe owner edits work, but no browser session (including app admins) can change rewards, verification, commission, ownership, payment state or fulfillment state directly; backend writes still work.
- [ ] Anonymous and authenticated browser sessions (including app admins) cannot call checkout, inventory-restoration, or reward mutation RPCs; backend service-role calls and signup provisioning still work.
- [ ] Production `super_admin` role assigned in `public.user_roles`.
- [ ] `NEXT_PUBLIC_GOOGLE_MAPS_API_KEY` & `NEXT_PUBLIC_GOOGLE_MAPS_MAP_ID` configured with referrer restrictions.
- [ ] `GOOGLE_MAPS_SERVER_API_KEY` configured with Places (New), Routes, and Geocoding enabled.
- [ ] Razorpay Live keys + `RAZORPAY_WEBHOOK_SECRET` configured and webhook tested.
- [ ] `GEMINI_API_KEY` and `REDIS_URL` configured on server.
- [ ] `npm run lint`, `npm run typecheck`, `npm test`, `npm run test:e2e`, and `npm run build` passing in CI.
- [ ] Legal & compliance sign-off for DPDP Act, Consumer Protection (E-Commerce) Rules, GST invoicing, and FSSAI merchant verification.
