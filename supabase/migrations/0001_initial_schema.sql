-- ==============================================================================
-- ZELVO — Phase 2 Initial PostgreSQL + PostGIS Schema
-- ==============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "postgis";

-- Enums
CREATE TYPE app_role AS ENUM ('customer', 'merchant', 'delivery_partner', 'super_admin');
CREATE TYPE merchant_status AS ENUM ('pending_verification', 'verified', 'suspended', 'rejected');
CREATE TYPE order_status AS ENUM (
  'pending',
  'confirmed',
  'preparing',
  'ready_for_pickup',
  'picked_up',
  'out_for_delivery',
  'delivered',
  'rejected',
  'cancelled',
  'refund_pending',
  'refunded',
  'failed_payment'
);
CREATE TYPE payment_status AS ENUM ('created', 'authorized', 'captured', 'failed', 'refund_pending', 'refunded');
CREATE TYPE payment_method AS ENUM ('upi', 'card', 'netbanking', 'cod');

-- 1. Users (mirrors auth.users for FK integrity) & Profiles
CREATE TABLE public.users (
  id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  email TEXT UNIQUE,
  phone TEXT UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  deleted_at TIMESTAMPTZ
);

CREATE TABLE public.profiles (
  user_id UUID PRIMARY KEY REFERENCES public.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  preferred_locale TEXT NOT NULL DEFAULT 'en' CHECK (preferred_locale IN ('en', 'hi', 'hinglish')),
  loyalty_points INTEGER NOT NULL DEFAULT 0,
  dpdp_consent_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 2. RBAC: Roles & Permissions
CREATE TABLE public.roles (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name app_role UNIQUE NOT NULL,
  description TEXT
);

CREATE TABLE public.permissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  description TEXT
);

CREATE TABLE public.user_roles (
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  granted_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, role_id)
);

CREATE TABLE public.role_permissions (
  role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

-- 3. Jaipur Serviceability Zones (PostGIS Polygons)
CREATE TABLE public.service_zones (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  city TEXT NOT NULL DEFAULT 'Jaipur',
  name TEXT NOT NULL,
  hindi_name TEXT,
  pin_codes TEXT[] NOT NULL DEFAULT '{}',
  boundary GEOGRAPHY(Polygon, 4326) NOT NULL,
  center GEOGRAPHY(Point, 4326) NOT NULL,
  is_serviceable BOOLEAN NOT NULL DEFAULT TRUE,
  base_delivery_fee_inr NUMERIC(10, 2) NOT NULL DEFAULT 25.00,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_service_zones_boundary ON public.service_zones USING GIST (boundary);

-- 4. Categories & Merchants
CREATE TABLE public.merchant_categories (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug TEXT UNIQUE NOT NULL,
  name_en TEXT NOT NULL,
  name_hi TEXT NOT NULL,
  name_hinglish TEXT NOT NULL,
  icon_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE public.merchants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_user_id UUID NOT NULL REFERENCES public.users(id),
  category_id UUID NOT NULL REFERENCES public.merchant_categories(id),
  slug TEXT UNIQUE NOT NULL,
  business_name TEXT NOT NULL,
  description TEXT,
  logo_url TEXT,
  cover_url TEXT,
  status merchant_status NOT NULL DEFAULT 'pending_verification',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  gstin TEXT,
  fssai_license TEXT,
  contact_phone TEXT NOT NULL,
  contact_email TEXT,
  min_order_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  avg_prep_minutes INTEGER NOT NULL DEFAULT 20,
  commission_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 10.00,
  rating_avg NUMERIC(3, 2) NOT NULL DEFAULT 0.00,
  rating_count INTEGER NOT NULL DEFAULT 0,
  is_delivery_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  is_pickup_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_merchants_category ON public.merchants (category_id);
CREATE INDEX idx_merchants_status ON public.merchants (status, is_verified);

CREATE TABLE public.merchant_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  member_role TEXT NOT NULL DEFAULT 'staff' CHECK (member_role IN ('owner', 'manager', 'staff')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (merchant_id, user_id)
);

CREATE TABLE public.business_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  zone_id UUID REFERENCES public.service_zones(id),
  address_line1 TEXT NOT NULL,
  landmark TEXT,
  neighbourhood TEXT NOT NULL,
  city TEXT NOT NULL DEFAULT 'Jaipur',
  state TEXT NOT NULL DEFAULT 'Rajasthan',
  pin_code TEXT NOT NULL,
  coords GEOGRAPHY(Point, 4326) NOT NULL,
  google_place_id TEXT,
  operating_hours JSONB NOT NULL DEFAULT '{}'::jsonb,
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_business_locations_coords ON public.business_locations USING GIST (coords);
CREATE INDEX idx_business_locations_merchant ON public.business_locations (merchant_id);

-- 5. Products, Variants, Inventory & Images
CREATE TABLE public.products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  description TEXT,
  category_tag TEXT,
  is_veg BOOLEAN,
  gst_rate_pct NUMERIC(5, 2) NOT NULL DEFAULT 5.00,
  hsn_sac_code TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_products_merchant ON public.products (merchant_id, is_active);

CREATE TABLE public.product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  sku TEXT NOT NULL,
  variant_name TEXT NOT NULL,
  mrp_inr NUMERIC(10, 2) NOT NULL CHECK (mrp_inr >= 0),
  selling_price_inr NUMERIC(10, 2) NOT NULL CHECK (selling_price_inr >= 0),
  unit_label TEXT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (product_id, sku)
);

CREATE TABLE public.inventory (
  variant_id UUID PRIMARY KEY REFERENCES public.product_variants(id) ON DELETE CASCADE,
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  stock_qty INTEGER NOT NULL DEFAULT 0 CHECK (stock_qty >= 0),
  reserved_qty INTEGER NOT NULL DEFAULT 0 CHECK (reserved_qty >= 0),
  low_stock_threshold INTEGER NOT NULL DEFAULT 5,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (reserved_qty <= stock_qty)
);

CREATE TABLE public.product_images (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  storage_path TEXT NOT NULL,
  public_url TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

-- 6. Customer Addresses, Wishlists & Carts
CREATE TABLE public.addresses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  label TEXT NOT NULL DEFAULT 'Home',
  recipient_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  address_line1 TEXT NOT NULL,
  landmark TEXT,
  neighbourhood TEXT,
  city TEXT NOT NULL DEFAULT 'Jaipur',
  pin_code TEXT NOT NULL,
  coords GEOGRAPHY(Point, 4326) NOT NULL,
  is_default BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_addresses_user ON public.addresses (user_id);

CREATE TABLE public.wishlists (
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES public.products(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, product_id)
);

CREATE TABLE public.carts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.cart_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  cart_id UUID NOT NULL REFERENCES public.carts(id) ON DELETE CASCADE,
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  variant_id UUID NOT NULL REFERENCES public.product_variants(id) ON DELETE CASCADE,
  quantity INTEGER NOT NULL CHECK (quantity > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (cart_id, variant_id)
);

-- 7. Multi-Merchant Orders, Payments & Refunds
CREATE TABLE public.orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_number TEXT UNIQUE NOT NULL,
  user_id UUID NOT NULL REFERENCES public.users(id),
  delivery_address_snapshot JSONB NOT NULL,
  subtotal_inr NUMERIC(12, 2) NOT NULL,
  gst_total_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  delivery_fee_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  discount_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  grand_total_inr NUMERIC(12, 2) NOT NULL,
  coupon_code TEXT,
  payment_method payment_method NOT NULL,
  payment_status payment_status NOT NULL DEFAULT 'created',
  idempotency_key TEXT UNIQUE NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_orders_user ON public.orders (user_id, created_at DESC);

CREATE TABLE public.merchant_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  parent_order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  merchant_id UUID NOT NULL REFERENCES public.merchants(id),
  status order_status NOT NULL DEFAULT 'pending',
  subtotal_inr NUMERIC(12, 2) NOT NULL,
  gst_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  delivery_fee_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  commission_inr NUMERIC(12, 2) NOT NULL DEFAULT 0,
  pickup_otp TEXT,
  delivery_otp TEXT,
  rejection_reason TEXT,
  confirmed_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_merchant_orders_merchant ON public.merchant_orders (merchant_id, status, created_at DESC);

CREATE TABLE public.order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_order_id UUID NOT NULL REFERENCES public.merchant_orders(id) ON DELETE CASCADE,
  variant_id UUID NOT NULL REFERENCES public.product_variants(id),
  product_name_snapshot TEXT NOT NULL,
  variant_name_snapshot TEXT NOT NULL,
  unit_price_inr NUMERIC(10, 2) NOT NULL,
  gst_rate_pct NUMERIC(5, 2) NOT NULL,
  quantity INTEGER NOT NULL CHECK (quantity > 0)
);

CREATE TABLE public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  order_id UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  gateway TEXT NOT NULL DEFAULT 'razorpay',
  gateway_order_id TEXT UNIQUE,
  gateway_payment_id TEXT UNIQUE,
  gateway_signature TEXT,
  amount_inr NUMERIC(12, 2) NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  status payment_status NOT NULL DEFAULT 'created',
  raw_webhook_payload JSONB,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_id UUID NOT NULL REFERENCES public.payments(id),
  merchant_order_id UUID REFERENCES public.merchant_orders(id),
  gateway_refund_id TEXT UNIQUE,
  amount_inr NUMERIC(12, 2) NOT NULL,
  reason TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'processed', 'failed')),
  initiated_by UUID REFERENCES public.users(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 8. Delivery Partners & Live Tracking
CREATE TABLE public.delivery_partners (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID UNIQUE NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL,
  vehicle_type TEXT NOT NULL CHECK (vehicle_type IN ('bike', 'scooter', 'ev_scooter', 'bicycle')),
  vehicle_number TEXT,
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  is_online BOOLEAN NOT NULL DEFAULT FALSE,
  location_consent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.deliveries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_order_id UUID UNIQUE NOT NULL REFERENCES public.merchant_orders(id) ON DELETE CASCADE,
  partner_id UUID REFERENCES public.delivery_partners(id),
  status TEXT NOT NULL DEFAULT 'unassigned' CHECK (status IN ('unassigned', 'assigned', 'picked_up', 'in_transit', 'delivered', 'cancelled')),
  earnings_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  assigned_at TIMESTAMPTZ,
  picked_up_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ
);

CREATE TABLE public.delivery_locations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  partner_id UUID NOT NULL REFERENCES public.delivery_partners(id) ON DELETE CASCADE,
  delivery_id UUID REFERENCES public.deliveries(id) ON DELETE SET NULL,
  coords GEOGRAPHY(Point, 4326) NOT NULL,
  heading_deg NUMERIC(5, 2),
  recorded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '7 days')
);
CREATE INDEX idx_delivery_locations_partner ON public.delivery_locations (partner_id, recorded_at DESC);

-- 9. Reviews, Coupons, Promotions, Notifications & Support
CREATE TABLE public.reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id),
  merchant_id UUID NOT NULL REFERENCES public.merchants(id) ON DELETE CASCADE,
  merchant_order_id UUID REFERENCES public.merchant_orders(id),
  rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  comment TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.coupons (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code TEXT UNIQUE NOT NULL,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('flat', 'percent')),
  discount_value NUMERIC(10, 2) NOT NULL,
  min_order_inr NUMERIC(10, 2) NOT NULL DEFAULT 0,
  max_discount_inr NUMERIC(10, 2),
  valid_from TIMESTAMPTZ NOT NULL,
  valid_until TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE public.promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  merchant_id UUID REFERENCES public.merchants(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  banner_url TEXT,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  is_active BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'order',
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_notifications_user ON public.notifications (user_id, is_read, created_at DESC);

CREATE TABLE public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id),
  merchant_order_id UUID REFERENCES public.merchant_orders(id),
  subject TEXT NOT NULL,
  description TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'in_progress', 'resolved', 'closed')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 10. Gemini AI Logs & Audit Logs
CREATE TABLE public.ai_conversations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  locale TEXT NOT NULL DEFAULT 'en',
  messages JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.ai_usage_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  conversation_id UUID REFERENCES public.ai_conversations(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  model TEXT NOT NULL,
  tool_calls JSONB NOT NULL DEFAULT '[]'::jsonb,
  prompt_tokens INTEGER,
  completion_tokens INTEGER,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id UUID REFERENCES public.users(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id UUID,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  ip_address TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_audit_logs_created ON public.audit_logs (created_at DESC);

-- ==============================================================================
-- PostGIS Geospatial RPC Functions
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.check_jaipur_serviceability(p_lat DOUBLE PRECISION, p_lng DOUBLE PRECISION)
RETURNS TABLE (
  zone_id UUID,
  slug TEXT,
  name TEXT,
  is_serviceable BOOLEAN,
  base_delivery_fee_inr NUMERIC
)
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT id, slug, name, is_serviceable, base_delivery_fee_inr
  FROM public.service_zones
  WHERE ST_Contains(boundary::geometry, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326))
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.find_nearby_merchants(
  p_lat DOUBLE PRECISION,
  p_lng DOUBLE PRECISION,
  p_radius_metres INTEGER DEFAULT 3000,
  p_category_slug TEXT DEFAULT NULL
)
RETURNS TABLE (
  merchant_id UUID,
  business_name TEXT,
  slug TEXT,
  category_slug TEXT,
  is_verified BOOLEAN,
  rating_avg NUMERIC,
  avg_prep_minutes INTEGER,
  min_order_inr NUMERIC,
  neighbourhood TEXT,
  lat DOUBLE PRECISION,
  lng DOUBLE PRECISION,
  distance_metres DOUBLE PRECISION
)
LANGUAGE sql STABLE SECURITY DEFINER AS $$
  SELECT
    m.id,
    m.business_name,
    m.slug,
    c.slug,
    m.is_verified,
    m.rating_avg,
    m.avg_prep_minutes,
    m.min_order_inr,
    bl.neighbourhood,
    ST_Y(bl.coords::geometry) AS lat,
    ST_X(bl.coords::geometry) AS lng,
    ST_Distance(bl.coords, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography) AS distance_metres
  FROM public.merchants m
  JOIN public.merchant_categories c ON c.id = m.category_id
  JOIN public.business_locations bl ON bl.merchant_id = m.id AND bl.is_primary = TRUE
  WHERE m.status = 'verified'
    AND m.is_verified = TRUE
    AND (p_category_slug IS NULL OR p_category_slug = 'all' OR c.slug = p_category_slug)
    AND ST_DWithin(bl.coords, ST_SetSRID(ST_MakePoint(p_lng, p_lat), 4326)::geography, p_radius_metres)
  ORDER BY distance_metres ASC;
$$;

-- Foreign-key indexes for join, RLS, and webhook/checkout performance
CREATE INDEX IF NOT EXISTS idx_merchant_orders_parent ON public.merchant_orders (parent_order_id);
CREATE INDEX IF NOT EXISTS idx_order_items_merchant_order ON public.order_items (merchant_order_id);
CREATE INDEX IF NOT EXISTS idx_payments_order ON public.payments (order_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_cart ON public.cart_items (cart_id);
CREATE INDEX IF NOT EXISTS idx_cart_items_merchant ON public.cart_items (merchant_id);
CREATE INDEX IF NOT EXISTS idx_product_variants_product ON public.product_variants (product_id);
CREATE INDEX IF NOT EXISTS idx_reviews_merchant ON public.reviews (merchant_id);
CREATE INDEX IF NOT EXISTS idx_reviews_user ON public.reviews (user_id);
CREATE INDEX IF NOT EXISTS idx_support_tickets_user ON public.support_tickets (user_id);
CREATE INDEX IF NOT EXISTS idx_deliveries_partner ON public.deliveries (partner_id);
