-- ==============================================================================
-- ZELVO — Row-Level Security (RLS) Policies
-- ==============================================================================

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.carts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cart_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchant_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.merchants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.delivery_partners ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deliveries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper function: check if current user holds a given role
CREATE OR REPLACE FUNCTION public.has_app_role(p_role app_role)
RETURNS BOOLEAN
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid() AND r.name = p_role
  );
$$;

-- Profiles: users read/update own profile; super_admin reads all
CREATE POLICY "Users manage own profile" ON public.profiles
  FOR ALL USING (auth.uid() = user_id OR public.has_app_role('super_admin'));

-- Addresses: strict owner isolation
CREATE POLICY "Users manage own addresses" ON public.addresses
  FOR ALL USING (auth.uid() = user_id);

-- Carts & Cart Items: strict owner isolation
CREATE POLICY "Users manage own cart" ON public.carts
  FOR ALL USING (auth.uid() = user_id);

CREATE POLICY "Users manage own cart items" ON public.cart_items
  FOR ALL USING (
    EXISTS (SELECT 1 FROM public.carts c WHERE c.id = cart_id AND c.user_id = auth.uid())
  );

-- Merchants: public reads verified merchants; owners/members manage their own
CREATE POLICY "Public read verified merchants" ON public.merchants
  FOR SELECT USING (status = 'verified' OR owner_user_id = auth.uid() OR public.has_app_role('super_admin'));

CREATE POLICY "Merchant owners update own store" ON public.merchants
  FOR UPDATE USING (owner_user_id = auth.uid() OR public.has_app_role('super_admin'));

-- Products & Inventory: public reads active products; merchant members manage own
CREATE POLICY "Public read active products" ON public.products
  FOR SELECT USING (is_active = TRUE OR public.has_app_role('super_admin'));

CREATE POLICY "Merchants manage own products" ON public.products
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.merchants m
      WHERE m.id = merchant_id AND m.owner_user_id = auth.uid()
    ) OR public.has_app_role('super_admin')
  );

CREATE POLICY "Merchants manage own inventory" ON public.inventory
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.merchants m
      WHERE m.id = merchant_id AND m.owner_user_id = auth.uid()
    ) OR public.has_app_role('super_admin')
  );

-- Orders & Merchant Orders
CREATE POLICY "Customers read own orders" ON public.orders
  FOR SELECT USING (user_id = auth.uid() OR public.has_app_role('super_admin'));

CREATE POLICY "Customers and merchants read relevant merchant_orders" ON public.merchant_orders
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.orders o WHERE o.id = parent_order_id AND o.user_id = auth.uid())
    OR EXISTS (SELECT 1 FROM public.merchants m WHERE m.id = merchant_id AND m.owner_user_id = auth.uid())
    OR public.has_app_role('super_admin')
  );

-- Delivery Partners & Deliveries
CREATE POLICY "Delivery partners manage own profile" ON public.delivery_partners
  FOR ALL USING (user_id = auth.uid() OR public.has_app_role('super_admin'));

CREATE POLICY "Assigned partners read deliveries" ON public.deliveries
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.delivery_partners dp WHERE dp.id = partner_id AND dp.user_id = auth.uid())
    OR public.has_app_role('super_admin')
  );

-- Notifications & Audit Logs
CREATE POLICY "Users read own notifications" ON public.notifications
  FOR ALL USING (user_id = auth.uid());

CREATE POLICY "Only super_admin reads audit logs" ON public.audit_logs
  FOR SELECT USING (public.has_app_role('super_admin'));

-- Users: read own user record or super_admin
CREATE POLICY "Users read own record" ON public.users
  FOR SELECT USING (auth.uid() = id OR public.has_app_role('super_admin'));

-- Merchant Orders: authorized updates (merchant owner, assigned partner, customer cancel, or super_admin)
CREATE POLICY "Authorized roles update merchant_orders" ON public.merchant_orders
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.merchants m WHERE m.id = merchant_id AND m.owner_user_id = auth.uid())
    OR EXISTS (
      SELECT 1 FROM public.deliveries d
      JOIN public.delivery_partners dp ON dp.id = d.partner_id
      WHERE d.merchant_order_id = merchant_orders.id AND dp.user_id = auth.uid()
    )
    OR (
      status IN ('pending', 'confirmed')
      AND EXISTS (SELECT 1 FROM public.orders o WHERE o.id = parent_order_id AND o.user_id = auth.uid())
    )
    OR public.has_app_role('super_admin')
  );

-- Product Variants & Images: public read for active products, merchant manage own
ALTER TABLE public.product_variants ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read active product variants" ON public.product_variants
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM public.products p WHERE p.id = product_id AND p.is_active = TRUE)
    OR public.has_app_role('super_admin')
  );
CREATE POLICY "Merchants manage own product variants" ON public.product_variants
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.products p
      JOIN public.merchants m ON m.id = p.merchant_id
      WHERE p.id = product_id AND m.owner_user_id = auth.uid()
    ) OR public.has_app_role('super_admin')
  );

ALTER TABLE public.product_images ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read product images" ON public.product_images
  FOR SELECT USING (TRUE);
CREATE POLICY "Merchants manage own product images" ON public.product_images
  FOR ALL USING (
    EXISTS (
      SELECT 1 FROM public.products p
      JOIN public.merchants m ON m.id = p.merchant_id
      WHERE p.id = product_id AND m.owner_user_id = auth.uid()
    ) OR public.has_app_role('super_admin')
  );

-- Reviews & Support Tickets
ALTER TABLE public.reviews ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read reviews" ON public.reviews
  FOR SELECT USING (TRUE);
CREATE POLICY "Users create own reviews" ON public.reviews
  FOR INSERT WITH CHECK (auth.uid() = user_id);

ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Users manage own support tickets" ON public.support_tickets
  FOR ALL USING (user_id = auth.uid() OR public.has_app_role('super_admin'));

-- Coupons & Service Zones
ALTER TABLE public.coupons ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Authenticated read active coupons" ON public.coupons
  FOR SELECT USING (is_active = TRUE OR public.has_app_role('super_admin'));

ALTER TABLE public.service_zones ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Public read service zones" ON public.service_zones
  FOR SELECT USING (TRUE);
CREATE POLICY "Super admins manage service zones" ON public.service_zones
  FOR ALL USING (public.has_app_role('super_admin'));

-- Deliveries: assigned partners update own deliveries
CREATE POLICY "Assigned partners update deliveries" ON public.deliveries
  FOR UPDATE USING (
    EXISTS (SELECT 1 FROM public.delivery_partners dp WHERE dp.id = partner_id AND dp.user_id = auth.uid())
    OR public.has_app_role('super_admin')
  );
