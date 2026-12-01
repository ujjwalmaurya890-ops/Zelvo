-- RLS selects rows, not writable columns. Replace row-wide browser writes with
-- explicit owner-editable columns. Order/fulfillment writes stay behind backend
-- authorization and the service-role client. Apply as migration owner after 0007.
BEGIN;

REVOKE ALL PRIVILEGES ON TABLE
  public.profiles, public.merchants, public.delivery_partners,
  public.orders, public.merchant_orders, public.deliveries
FROM PUBLIC, anon, authenticated;

-- Table-level REVOKE does not remove previously granted column privileges.
-- Clear those too, including PUBLIC inheritance, before applying the allowlist.
DO $$
DECLARE
  v_table text;
  v_columns text;
BEGIN
  FOREACH v_table IN ARRAY ARRAY[
    'profiles', 'merchants', 'delivery_partners',
    'orders', 'merchant_orders', 'deliveries'
  ] LOOP
    SELECT string_agg(quote_ident(attname), ', ' ORDER BY attnum)
      INTO v_columns
    FROM pg_catalog.pg_attribute
    WHERE attrelid = format('public.%I', v_table)::regclass
      AND attnum > 0 AND NOT attisdropped;
    EXECUTE format(
      'REVOKE ALL PRIVILEGES (%s) ON TABLE public.%I FROM PUBLIC, anon, authenticated',
      v_columns, v_table
    );
  END LOOP;
END;
$$;

GRANT ALL PRIVILEGES ON TABLE
  public.profiles, public.merchants, public.delivery_partners,
  public.orders, public.merchant_orders, public.deliveries
TO service_role;

GRANT SELECT ON TABLE public.profiles, public.delivery_partners,
  public.orders, public.merchant_orders, public.deliveries TO authenticated;
GRANT SELECT ON TABLE public.merchants TO anon, authenticated;

-- Identity, rewards, consent evidence, timestamps and provisioning are trusted
-- backend concerns. No browser INSERT/DELETE/UPSERT provisioning path is granted.
GRANT UPDATE (full_name, avatar_url, preferred_locale)
  ON TABLE public.profiles TO authenticated;
GRANT UPDATE (
  business_name, description, logo_url, cover_url, contact_phone, contact_email,
  min_order_inr, avg_prep_minutes, is_delivery_enabled, is_pickup_enabled
) ON TABLE public.merchants TO authenticated;
GRANT UPDATE (full_name, phone, vehicle_type, vehicle_number)
  ON TABLE public.delivery_partners TO authenticated;

DROP POLICY "Users manage own profile" ON public.profiles;
CREATE POLICY "Users read own profile and admins read all" ON public.profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_app_role('super_admin'));
CREATE POLICY "Users edit own profile details" ON public.profiles
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Preserve the existing public/owner/admin merchant SELECT policy.
DROP POLICY "Merchant owners update own store" ON public.merchants;
CREATE POLICY "Owners edit own store details" ON public.merchants
  FOR UPDATE TO authenticated
  USING (owner_user_id = auth.uid()) WITH CHECK (owner_user_id = auth.uid());

DROP POLICY "Delivery partners manage own profile" ON public.delivery_partners;
CREATE POLICY "Partners read own profile and admins read all" ON public.delivery_partners
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_app_role('super_admin'));
CREATE POLICY "Partners edit own profile details" ON public.delivery_partners
  FOR UPDATE TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Direct writes would skip role-specific transitions, optimistic concurrency,
-- inventory effects and payment checks in backend handlers. Even browser app
-- admins must use those handlers, not direct Data API table updates.
DROP POLICY "Authorized roles update merchant_orders" ON public.merchant_orders;
DROP POLICY "Assigned partners update deliveries" ON public.deliveries;

COMMIT;
