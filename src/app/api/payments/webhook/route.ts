import { createHash } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { verifyRazorpayWebhookSignature } from "@/lib/payments/razorpay";
import { paymentEventResultSchema } from "@/lib/payments/events";
import { gatewayPaymentSchema, isCapturedPayment } from "@/lib/payments/capture";

const gatewayId = z.string().min(1).max(128);
const paymentSchema = z.object({ id: gatewayId, order_id: gatewayId });
const refundSchema = z.object({ id: gatewayId, payment_id: gatewayId, amount: z.number().int().positive() });

export async function POST(request: Request) {
  const rawBody = await request.text();
  if (!verifyRazorpayWebhookSignature(rawBody, request.headers.get("x-razorpay-signature"))) {
    return NextResponse.json({ error: "Invalid webhook signature" }, { status: 401 });
  }

  let event: Record<string, unknown>;
  try {
    event = z.object({ event: z.string().min(1) }).passthrough().parse(JSON.parse(rawBody));
  } catch {
    return NextResponse.json({ error: "Malformed webhook event" }, { status: 400 });
  }
  const type = event.event as string;
  if (!["payment.captured", "payment.failed", "refund.processed"].includes(type)) {
    return NextResponse.json({ received: true, ignored: true });
  }

  const payload = event.payload as Record<string, { entity?: unknown }> | undefined;
  const entity = type === "refund.processed"
    ? refundSchema.safeParse(payload?.refund?.entity)
    : paymentSchema.safeParse(payload?.payment?.entity);
  if (!entity.success) {
    return NextResponse.json({ error: "Malformed payment event" }, { status: 400 });
  }
  const gatewayEventId = request.headers.get("x-razorpay-event-id")?.trim();
  if (gatewayEventId && gatewayEventId.length > 200) {
    return NextResponse.json({ error: "Invalid event ID" }, { status: 400 });
  }
  // Use gateway delivery identity when supplied; raw-body digest supports older
  // integrations. Either path has a durable identity, unlike a status snapshot.
  const eventKey = gatewayEventId
    ? `webhook:${gatewayEventId}`
    : `webhook-sha256:${createHash("sha256").update(rawBody).digest("hex")}`;

  try {
    const admin = createSupabaseAdminClient();
    const payment = paymentSchema.safeParse(entity.data);
    const refund = refundSchema.safeParse(entity.data);
    // Unlike a checkout callback, this entity is covered by the gateway's
    // webhook HMAC. Require explicit capture fields, then let SQL compare the
    // signed amount/currency/IDs with the locked payment and parent order.
    const capture = type === "payment.captured"
      ? gatewayPaymentSchema.parse(payload?.payment?.entity)
      : null;
    if (capture && !isCapturedPayment(capture)) {
      throw new Error("Capture event does not establish captured funds");
    }
    const { data, error } = await admin.rpc("apply_razorpay_payment_event", {
      p_event_key: eventKey,
      p_event_type: type,
      p_gateway_order_id: payment.success ? payment.data.order_id : null,
      p_gateway_payment_id: refund.success ? refund.data.payment_id : entity.data.id,
      p_payload: event,
      p_signature: null,
      p_expected_order_id: null,
      p_capture: capture,
    });
    if (error) throw new Error("Payment transaction failed");
    const result = paymentEventResultSchema.parse(data);
    return NextResponse.json({
      received: true,
      idempotentReplay: result.idempotent_replay,
      ignored: result.outcome === "ignored",
    });
  } catch {
    // Includes missing payment rows, event collisions and transaction errors.
    // Never acknowledge a failed/unknown transaction as a successful replay.
    return NextResponse.json(
      { error: "Payment event processing failed. Please retry." },
      { status: 503, headers: { "Retry-After": "5" } }
    );
  }
}
