-- Close direct Data API access to tables omitted by earlier RLS migrations.
-- Apply as the database owner, after 0005. Server writes continue through the
-- service role; browser roles never write RBAC, financial, or AI audit records.
BEGIN;

ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.wishlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_usage_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.business_locations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;

-- Reset inherited Supabase defaults, including TRUNCATE/REFERENCES/TRIGGER.
-- RLS alone does not restrict TRUNCATE. Also remove privileges inherited via
-- PUBLIC so that anon/authenticated cannot recover access through that role.
REVOKE ALL PRIVILEGES ON TABLE
  public.roles, public.permissions, public.user_roles, public.role_permissions,
  public.payments, public.refunds, public.order_items, public.wishlists,
  public.ai_conversations, public.ai_usage_logs, public.business_locations,
  public.merchant_categories, public.promotions
FROM PUBLIC, anon, authenticated;

GRANT ALL PRIVILEGES ON TABLE
  public.roles, public.permissions, public.user_roles, public.role_permissions,
  public.payments, public.refunds, public.order_items, public.wishlists,
  public.ai_conversations, public.ai_usage_logs, public.business_locations,
  public.merchant_categories, public.promotions
TO service_role;

GRANT SELECT ON TABLE public.roles, public.permissions, public.user_roles,
  public.role_permissions, public.order_items, public.ai_conversations,
  public.ai_usage_logs TO authenticated;
GRANT SELECT ON TABLE public.business_locations, public.merchant_categories,
  public.promotions TO anon, authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.wishlists TO authenticated;

-- has_app_role is SECURITY DEFINER and reads RBAC tables as their owner, so
-- these policies do not recurse and existing role checks keep working.
CREATE POLICY "Admins read roles" ON public.roles
  FOR SELECT TO authenticated USING (public.has_app_role('super_admin'));
CREATE POLICY "Admins read permissions" ON public.permissions
  FOR SELECT TO authenticated USING (public.has_app_role('super_admin'));
CREATE POLICY "Users read own role assignments" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_app_role('super_admin'));
CREATE POLICY "Admins read role permissions" ON public.role_permissions
  FOR SELECT TO authenticated USING (public.has_app_role('super_admin'));

-- No browser grants or policies for payments/refunds: their full rows contain
-- gateway signatures and raw payloads. Customers already read payment_status
-- through orders. Even browser super-admin sessions must use server endpoints.

CREATE POLICY "Participants read order items" ON public.order_items
  FOR SELECT TO authenticated USING (
    EXISTS (
      SELECT 1 FROM public.merchant_orders mo
      WHERE mo.id = order_items.merchant_order_id
        AND (
          EXISTS (SELECT 1 FROM public.orders o
                  WHERE o.id = mo.parent_order_id AND o.user_id = auth.uid())
          OR EXISTS (SELECT 1 FROM public.merchants m
                     WHERE m.id = mo.merchant_id AND m.owner_user_id = auth.uid())
        )
    ) OR public.has_app_role('super_admin')
  );

CREATE POLICY "Users manage own wishlist" ON public.wishlists
  FOR ALL TO authenticated
  USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE POLICY "Users read own AI conversations" ON public.ai_conversations
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_app_role('super_admin'));
CREATE POLICY "Admins read AI usage logs" ON public.ai_usage_logs
  FOR SELECT TO authenticated USING (public.has_app_role('super_admin'));

CREATE POLICY "Public read verified business locations" ON public.business_locations
  FOR SELECT TO anon, authenticated USING (
    EXISTS (
      SELECT 1 FROM public.merchants m
      WHERE m.id = business_locations.merchant_id
        AND ((m.status = 'verified' AND m.is_verified = TRUE)
             OR m.owner_user_id = auth.uid())
    ) OR public.has_app_role('super_admin')
  );
CREATE POLICY "Public read active categories" ON public.merchant_categories
  FOR SELECT TO anon, authenticated
  USING (is_active = TRUE OR public.has_app_role('super_admin'));
CREATE POLICY "Public read current verified promotions" ON public.promotions
  FOR SELECT TO anon, authenticated USING (
    public.has_app_role('super_admin')
    OR (
      is_active = TRUE AND starts_at <= NOW() AND ends_at > NOW()
      AND (merchant_id IS NULL OR EXISTS (
        SELECT 1 FROM public.merchants m
        WHERE m.id = promotions.merchant_id
          AND m.status = 'verified' AND m.is_verified = TRUE
      ))
    )
  );

COMMIT;
