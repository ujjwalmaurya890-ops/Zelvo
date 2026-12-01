-- ==============================================================================
-- ZELVO — Migration 0004: Server-side Coupon Validation inside Atomic Checkout
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.create_atomic_checkout(
  p_user_id UUID,
  p_address_id UUID,
  p_payment_method payment_method,
  p_coupon_code TEXT,
  p_idempotency_key TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_existing_order RECORD;
  v_address RECORD;
  v_cart_id UUID;
  v_item RECORD;
  v_available INTEGER;
  v_subtotal NUMERIC(12, 2) := 0;
  v_gst_total NUMERIC(12, 2) := 0;
  v_delivery_fee NUMERIC(12, 2) := 0;
  v_discount NUMERIC(12, 2) := 0;
  v_grand_total NUMERIC(12, 2) := 0;
  v_coupon RECORD;
  v_order_id UUID;
  v_order_number TEXT;
  v_merchant_id UUID;
  v_merchant_sub NUMERIC(12, 2);
  v_merchant_gst NUMERIC(12, 2);
  v_merchant_order_id UUID;
  v_merchant_count INTEGER := 0;
BEGIN
  SELECT id, order_number, grand_total_inr, payment_status
  INTO v_existing_order
  FROM public.orders
  WHERE idempotency_key = p_idempotency_key AND user_id = p_user_id
  LIMIT 1;

  IF FOUND THEN
    RETURN jsonb_build_object(
      'idempotent_replay', TRUE,
      'order_id', v_existing_order.id,
      'order_number', v_existing_order.order_number,
      'grand_total_inr', v_existing_order.grand_total_inr,
      'payment_status', v_existing_order.payment_status
    );
  END IF;

  SELECT * INTO v_address
  FROM public.addresses
  WHERE id = p_address_id AND user_id = p_user_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Delivery address not found';
  END IF;

  SELECT id INTO v_cart_id FROM public.carts WHERE user_id = p_user_id;
  IF v_cart_id IS NULL OR NOT EXISTS (SELECT 1 FROM public.cart_items WHERE cart_id = v_cart_id) THEN
    RAISE EXCEPTION 'Cart is empty';
  END IF;

  FOR v_item IN
    SELECT
      ci.merchant_id, ci.variant_id, ci.quantity,
      pv.selling_price_inr, pv.variant_name,
      p.name AS product_name, p.gst_rate_pct,
      inv.stock_qty, inv.reserved_qty
    FROM public.cart_items ci
    JOIN public.product_variants pv ON pv.id = ci.variant_id
    JOIN public.products p ON p.id = pv.product_id
    JOIN public.inventory inv ON inv.variant_id = pv.id
    WHERE ci.cart_id = v_cart_id
    ORDER BY ci.variant_id
    FOR UPDATE OF inv
  LOOP
    v_available := v_item.stock_qty - v_item.reserved_qty;
    IF v_available < v_item.quantity THEN
      RAISE EXCEPTION 'Insufficient stock for % (%)', v_item.product_name, v_item.variant_name;
    END IF;

    UPDATE public.inventory
    SET reserved_qty = reserved_qty + v_item.quantity, updated_at = NOW()
    WHERE variant_id = v_item.variant_id;

    v_subtotal := v_subtotal + (v_item.selling_price_inr * v_item.quantity);
    v_gst_total := v_gst_total + ROUND(((v_item.selling_price_inr * v_item.quantity * v_item.gst_rate_pct) / 100.0)::numeric, 2);
  END LOOP;

  -- Validate and apply coupon if provided
  IF p_coupon_code IS NOT NULL AND LENGTH(TRIM(p_coupon_code)) > 0 THEN
    SELECT * INTO v_coupon
    FROM public.coupons
    WHERE code = UPPER(TRIM(p_coupon_code))
      AND is_active = TRUE
      AND valid_from <= NOW()
      AND valid_until >= NOW();

    IF FOUND AND v_subtotal >= v_coupon.min_order_inr THEN
      IF v_coupon.discount_type = 'flat' THEN
        v_discount := v_coupon.discount_value;
      ELSE
        v_discount := ROUND(((v_subtotal * v_coupon.discount_value) / 100.0)::numeric, 2);
      END IF;
      IF v_coupon.max_discount_inr IS NOT NULL THEN
        v_discount := LEAST(v_discount, v_coupon.max_discount_inr);
      END IF;
      v_discount := LEAST(v_discount, v_subtotal);
    END IF;
  END IF;

  SELECT COUNT(DISTINCT merchant_id) INTO v_merchant_count
  FROM public.cart_items WHERE cart_id = v_cart_id;

  v_delivery_fee := v_merchant_count * 25.00;
  v_grand_total := GREATEST(0, ROUND((v_subtotal + v_gst_total + v_delivery_fee - v_discount)::numeric, 2));
  v_order_number := 'ZLV-' || TO_CHAR(NOW(), 'YYMMDDHH24MISS') || '-' || UPPER(SUBSTRING(gen_random_uuid()::text, 1, 4));

  INSERT INTO public.orders (
    order_number, user_id, delivery_address_snapshot,
    subtotal_inr, gst_total_inr, delivery_fee_inr, discount_inr, grand_total_inr,
    coupon_code, payment_method, payment_status, idempotency_key
  ) VALUES (
    v_order_number, p_user_id, to_jsonb(v_address),
    v_subtotal, v_gst_total, v_delivery_fee, v_discount, v_grand_total,
    CASE WHEN v_discount > 0 THEN UPPER(TRIM(p_coupon_code)) ELSE NULL END, p_payment_method, 'created', p_idempotency_key
  )
  RETURNING id INTO v_order_id;

  FOR v_merchant_id IN
    SELECT DISTINCT merchant_id FROM public.cart_items WHERE cart_id = v_cart_id
  LOOP
    SELECT
      COALESCE(SUM(pv.selling_price_inr * ci.quantity), 0),
      COALESCE(SUM(ROUND(((pv.selling_price_inr * ci.quantity * p.gst_rate_pct) / 100.0)::numeric, 2)), 0)
    INTO v_merchant_sub, v_merchant_gst
    FROM public.cart_items ci
    JOIN public.product_variants pv ON pv.id = ci.variant_id
    JOIN public.products p ON p.id = pv.product_id
    WHERE ci.cart_id = v_cart_id AND ci.merchant_id = v_merchant_id;

    INSERT INTO public.merchant_orders (
      parent_order_id, merchant_id, status,
      subtotal_inr, gst_inr, delivery_fee_inr,
      pickup_otp, delivery_otp
    ) VALUES (
      v_order_id, v_merchant_id, 'pending',
      v_merchant_sub, v_merchant_gst, 25.00,
      LPAD(FLOOR(RANDOM() * 9000 + 1000)::text, 4, '0'),
      LPAD(FLOOR(RANDOM() * 9000 + 1000)::text, 4, '0')
    )
    RETURNING id INTO v_merchant_order_id;

    INSERT INTO public.order_items (
      merchant_order_id, variant_id, product_name_snapshot,
      variant_name_snapshot, unit_price_inr, gst_rate_pct, quantity
    )
    SELECT
      v_merchant_order_id, pv.id, p.name,
      pv.variant_name, pv.selling_price_inr, p.gst_rate_pct, ci.quantity
    FROM public.cart_items ci
    JOIN public.product_variants pv ON pv.id = ci.variant_id
    JOIN public.products p ON p.id = pv.product_id
    WHERE ci.cart_id = v_cart_id AND ci.merchant_id = v_merchant_id;
  END LOOP;

  DELETE FROM public.cart_items WHERE cart_id = v_cart_id;

  RETURN jsonb_build_object(
    'idempotent_replay', FALSE,
    'order_id', v_order_id,
    'order_number', v_order_number,
    'grand_total_inr', v_grand_total,
    'payment_status', 'created'
  );
END;
$$;
