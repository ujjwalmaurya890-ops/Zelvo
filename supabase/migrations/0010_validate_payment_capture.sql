-- A valid checkout signature authenticates IDs, not capture or monetary value.
-- Require trusted capture evidence and compare against locked local records.
-- Apply after 0009 before deploying capture-aware routes. Old capture callers
-- without evidence now fail closed; failure/refund events keep their contract.
BEGIN;

ALTER TABLE public.payment_events ADD COLUMN capture_evidence jsonb;

-- Keep the transactional effects implementation, but remove ALL API-role access
-- to it. Only the guarded SECURITY DEFINER entrypoint below can invoke it.
ALTER FUNCTION public.apply_razorpay_payment_event(text, text, text, text, jsonb, text, uuid)
  RENAME TO apply_razorpay_payment_event_effects;
REVOKE ALL ON FUNCTION public.apply_razorpay_payment_event_effects(text, text, text, text, jsonb, text, uuid)
FROM PUBLIC, anon, authenticated, service_role;

CREATE FUNCTION public.apply_razorpay_payment_event(
  p_event_key text,
  p_event_type text,
  p_gateway_order_id text,
  p_gateway_payment_id text,
  p_payload jsonb,
  p_signature text DEFAULT NULL,
  p_expected_order_id uuid DEFAULT NULL,
  p_capture jsonb DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_amount numeric;
  v_result jsonb;
BEGIN
  IF p_event_type = 'payment.captured' THEN
    SELECT * INTO v_payment FROM public.payments
      WHERE gateway = 'razorpay' AND gateway_order_id = p_gateway_order_id;
    IF NOT FOUND THEN
      RAISE EXCEPTION 'Matching payment record not found' USING ERRCODE = 'P0002';
    END IF;
    -- Match 0009's lock order; hold these locks through evidence checks AND all
    -- effects, so a stale pre-RPC route read cannot validate changed amounts.
    SELECT * INTO STRICT v_order FROM public.orders WHERE id = v_payment.order_id FOR UPDATE;
    SELECT * INTO STRICT v_payment FROM public.payments WHERE id = v_payment.id FOR UPDATE;

    IF p_capture IS NULL OR jsonb_typeof(p_capture) IS DISTINCT FROM 'object'
       OR p_capture->>'entity' IS DISTINCT FROM 'payment'
       OR jsonb_typeof(p_capture->'id') IS DISTINCT FROM 'string'
       OR jsonb_typeof(p_capture->'order_id') IS DISTINCT FROM 'string'
       OR p_capture->>'id' IS DISTINCT FROM p_gateway_payment_id
       OR p_capture->>'order_id' IS DISTINCT FROM p_gateway_order_id
       OR p_capture->>'status' IS DISTINCT FROM 'captured'
       OR p_capture->'captured' IS DISTINCT FROM 'true'::jsonb
       OR jsonb_typeof(p_capture->'amount') IS DISTINCT FROM 'number'
       OR p_capture->>'currency' IS DISTINCT FROM 'INR' THEN
      RAISE EXCEPTION 'Invalid or missing capture evidence' USING ERRCODE = '22023';
    END IF;
    v_amount := (p_capture->>'amount')::numeric;
    IF v_amount <= 0 OR v_amount <> trunc(v_amount) OR v_amount > 9007199254740991
       OR v_payment.amount_inr <= 0 OR v_order.grand_total_inr <= 0
       OR v_payment.currency <> 'INR'
       OR v_amount <> v_payment.amount_inr * 100
       OR v_amount <> v_order.grand_total_inr * 100
       OR v_payment.order_id <> v_order.id
       OR v_payment.gateway_order_id IS DISTINCT FROM p_gateway_order_id
       OR (v_payment.gateway_payment_id IS NOT NULL
           AND v_payment.gateway_payment_id <> p_gateway_payment_id)
       OR (p_expected_order_id IS NOT NULL AND p_expected_order_id <> v_order.id)
       OR v_order.payment_method = 'cod' THEN
      RAISE EXCEPTION 'Capture amount, currency or binding mismatch' USING ERRCODE = '22023';
    END IF;
  END IF;

  -- Validation happens even for duplicates. Evidence is separate from the stable
  -- payload/replay identity; mutable fields from a fresh gateway fetch do not
  -- cause event-key collisions. No gateway network calls happen inside SQL.
  v_result := public.apply_razorpay_payment_event_effects(
    p_event_key, p_event_type, p_gateway_order_id, p_gateway_payment_id,
    p_payload, p_signature, p_expected_order_id
  );
  IF p_event_type = 'payment.captured' THEN
    UPDATE public.payment_events SET capture_evidence = coalesce(capture_evidence, p_capture)
      WHERE event_key = p_event_key;
  END IF;
  RETURN v_result;
END;
$$;

REVOKE ALL ON FUNCTION public.apply_razorpay_payment_event(text, text, text, text, jsonb, text, uuid, jsonb)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.apply_razorpay_payment_event(text, text, text, text, jsonb, text, uuid, jsonb)
TO service_role;

COMMIT;
