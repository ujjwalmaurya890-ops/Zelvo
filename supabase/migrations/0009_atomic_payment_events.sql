-- Every payment event and all its database effects commit or roll back together.
-- This is database atomicity, NOT proof of gateway capture (review issue 6) or
-- correct partial-refund allocation (issue 7). Apply after 0008 as migration owner.
BEGIN;

CREATE TABLE public.payment_events (
  event_key text PRIMARY KEY CHECK (length(event_key) BETWEEN 1 AND 256),
  event_type text NOT NULL CHECK (event_type IN ('payment.captured', 'payment.failed', 'refund.processed')),
  payment_id uuid NOT NULL REFERENCES public.payments(id),
  gateway_payment_id text NOT NULL,
  payload jsonb NOT NULL,
  outcome text NOT NULL CHECK (outcome IN ('applied', 'ignored')),
  processed_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.payment_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.payment_events FROM PUBLIC, anon, authenticated;
GRANT ALL ON TABLE public.payment_events TO service_role;
CREATE INDEX idx_payment_events_payment ON public.payment_events(payment_id);

-- Shared compensation for a failed event or gateway initialization failure.
-- Lock the parent first, as does apply_razorpay_payment_event, so events for
-- different payment attempts on the same order serialize in the same lock order.
CREATE FUNCTION public.fail_checkout_payment_initialization(p_order_id uuid)
RETURNS void
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_order public.orders%ROWTYPE;
  v_child record;
BEGIN
  SELECT * INTO STRICT v_order FROM public.orders WHERE id = p_order_id FOR UPDATE;
  IF v_order.payment_status IN ('captured', 'refund_pending', 'refunded') THEN
    RETURN;
  END IF;

  UPDATE public.payments SET status = 'failed'
    WHERE order_id = p_order_id AND status IN ('created', 'authorized');
  UPDATE public.orders SET payment_status = 'failed', updated_at = now() WHERE id = p_order_id;
  -- Only newly transitioned children release reservations. A repeat cannot
  -- subtract from reservations belonging to a different order.
  FOR v_child IN
    UPDATE public.merchant_orders SET status = 'failed_payment', updated_at = now()
      WHERE parent_order_id = p_order_id AND status = 'pending'
      RETURNING id
  LOOP
    PERFORM public.restore_inventory_for_merchant_order(v_child.id);
  END LOOP;
END;
$$;

CREATE FUNCTION public.apply_razorpay_payment_event(
  p_event_key text,
  p_event_type text,
  p_gateway_order_id text,
  p_gateway_payment_id text,
  p_payload jsonb,
  p_signature text DEFAULT NULL,
  p_expected_order_id uuid DEFAULT NULL
)
RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER
SET search_path = pg_catalog, public, pg_temp
AS $$
DECLARE
  v_payment public.payments%ROWTYPE;
  v_order public.orders%ROWTYPE;
  v_event public.payment_events%ROWTYPE;
  v_outcome text := 'applied';
BEGIN
  IF p_event_key IS NULL OR length(p_event_key) NOT BETWEEN 1 AND 256
     OR p_event_type IS NULL OR p_event_type NOT IN ('payment.captured', 'payment.failed', 'refund.processed')
     OR p_gateway_payment_id IS NULL OR length(p_gateway_payment_id) NOT BETWEEN 1 AND 128
     OR p_payload IS NULL OR jsonb_typeof(p_payload) <> 'object' THEN
    RAISE EXCEPTION 'Invalid payment event' USING ERRCODE = '22023';
  END IF;

  IF p_event_type = 'refund.processed' THEN
    SELECT * INTO v_payment FROM public.payments
      WHERE gateway = 'razorpay' AND gateway_payment_id = p_gateway_payment_id;
  ELSE
    SELECT * INTO v_payment FROM public.payments
      WHERE gateway = 'razorpay' AND gateway_order_id = p_gateway_order_id;
  END IF;
  IF NOT FOUND THEN
    -- A webhook may beat payment-row creation. Do not acknowledge it as a
    -- duplicate: return an error so the gateway retries after the row exists.
    RAISE EXCEPTION 'Matching payment record not found' USING ERRCODE = 'P0002';
  END IF;
  IF p_expected_order_id IS NOT NULL AND p_expected_order_id <> v_payment.order_id THEN
    RAISE EXCEPTION 'Payment/order mismatch' USING ERRCODE = '22023';
  END IF;

  SELECT * INTO STRICT v_order FROM public.orders WHERE id = v_payment.order_id FOR UPDATE;
  SELECT * INTO STRICT v_payment FROM public.payments WHERE id = v_payment.id FOR UPDATE;

  SELECT * INTO v_event FROM public.payment_events WHERE event_key = p_event_key;
  IF FOUND THEN
    IF v_event.payment_id <> v_payment.id OR v_event.event_type <> p_event_type
       OR v_event.gateway_payment_id <> p_gateway_payment_id OR v_event.payload <> p_payload THEN
      RAISE EXCEPTION 'Payment event key reused with different data' USING ERRCODE = '22023';
    END IF;
    RETURN jsonb_build_object('idempotent_replay', true, 'outcome', v_event.outcome,
      'payment_status', v_payment.status);
  END IF;

  IF p_event_type = 'payment.captured' THEN
    IF v_payment.gateway_payment_id IS NOT NULL
       AND v_payment.gateway_payment_id <> p_gateway_payment_id THEN
      RAISE EXCEPTION 'Gateway payment binding conflict' USING ERRCODE = '22023';
    END IF;
    IF v_payment.status IN ('refunded', 'refund_pending')
       OR v_order.payment_status IN ('refunded', 'refund_pending') THEN
      v_outcome := 'ignored'; -- late capture cannot undo a refund
    ELSIF v_payment.status = 'failed' OR v_order.payment_status = 'failed' THEN
      -- Failure already released stock. Never confirm without reacquiring it.
      -- Leave the event unprocessed for reconciliation rather than lying with 2xx.
      RAISE EXCEPTION 'Capture after failure requires reconciliation' USING ERRCODE = 'P0001';
    ELSE
      UPDATE public.payments SET gateway_payment_id = p_gateway_payment_id,
        gateway_signature = coalesce(p_signature, gateway_signature), status = 'captured',
        raw_webhook_payload = CASE WHEN p_signature IS NULL THEN p_payload ELSE raw_webhook_payload END,
        verified_at = coalesce(verified_at, now()) WHERE id = v_payment.id;
      UPDATE public.orders SET payment_status = 'captured', updated_at = now() WHERE id = v_order.id;
      UPDATE public.merchant_orders SET status = 'confirmed',
        confirmed_at = coalesce(confirmed_at, now()), updated_at = now()
        WHERE parent_order_id = v_order.id AND status = 'pending';
      -- Run side effects even if a legacy payment row already says captured;
      -- do not use payment.status alone as proof that all effects completed.
      PERFORM public.award_zelvo_order_points(v_order.user_id, v_order.id,
        floor(v_order.grand_total_inr / 100)::integer);
    END IF;
  ELSIF p_event_type = 'payment.failed' THEN
    IF v_payment.status IN ('captured', 'refund_pending', 'refunded')
       OR v_order.payment_status IN ('captured', 'refund_pending', 'refunded') THEN
      v_outcome := 'ignored'; -- delayed failure cannot downgrade a paid order
    ELSE
      PERFORM public.fail_checkout_payment_initialization(v_order.id);
      UPDATE public.payments SET raw_webhook_payload = p_payload WHERE id = v_payment.id;
    END IF;
  ELSE
    -- Preserve the existing whole-order refund behavior for now (issue 7).
    -- It is atomic here, but partial allocation and refund initiation remain open.
    UPDATE public.payments SET status = 'refunded', raw_webhook_payload = p_payload WHERE id = v_payment.id;
    UPDATE public.orders SET payment_status = 'refunded', updated_at = now() WHERE id = v_order.id;
    UPDATE public.merchant_orders SET status = 'refunded', updated_at = now() WHERE parent_order_id = v_order.id;
  END IF;

  -- Last step of this SAME transaction. Any exception, including event-key
  -- collisions, rolls back all preceding effects. A failed transaction is retryable.
  INSERT INTO public.payment_events(event_key, event_type, payment_id, gateway_payment_id, payload, outcome)
    VALUES (p_event_key, p_event_type, v_payment.id, p_gateway_payment_id, p_payload, v_outcome);
  SELECT * INTO v_payment FROM public.payments WHERE id = v_payment.id;
  RETURN jsonb_build_object('idempotent_replay', false, 'outcome', v_outcome,
    'payment_status', v_payment.status);
END;
$$;

REVOKE ALL ON FUNCTION public.fail_checkout_payment_initialization(uuid),
  public.apply_razorpay_payment_event(text, text, text, text, jsonb, text, uuid)
FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.fail_checkout_payment_initialization(uuid),
  public.apply_razorpay_payment_event(text, text, text, text, jsonb, text, uuid)
TO service_role;

COMMIT;
