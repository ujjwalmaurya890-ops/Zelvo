import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRazorpayClient, verifyRazorpayPaymentSignature } from "@/lib/payments/razorpay";
import { paymentEventResultSchema } from "@/lib/payments/events";
import { gatewayPaymentSchema, isCapturedPayment, matchesExpectedPayment } from "@/lib/payments/capture";

const verifySchema = z.object({
  orderId: z.string().uuid(),
  razorpayOrderId: z.string().min(1).max(128),
  razorpayPaymentId: z.string().min(1).max(128),
  razorpaySignature: z.string().min(1).max(256),
});

export async function POST(request: Request) {
  const parsed = verifySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payment verification payload" }, { status: 400 });
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { data: { user }, error: authError } = await supabase.auth.getUser();
    if (authError) {
      return NextResponse.json({ error: "Authentication failed" }, { status: 401 });
    }
    if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const admin = createSupabaseAdminClient();
    const { data: order, error: orderError } = await admin.from("orders")
      .select("id, user_id, grand_total_inr, payment_method").eq("id", parsed.data.orderId).maybeSingle();
    if (orderError) throw new Error("Order lookup failed");
    if (!order) return NextResponse.json({ error: "Order not found" }, { status: 404 });
    if (order.user_id !== user.id) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const { data: payment, error: paymentError } = await admin.from("payments")
      .select("id, gateway_order_id, amount_inr, currency")
      .eq("order_id", order.id).eq("gateway", "razorpay")
      .eq("gateway_order_id", parsed.data.razorpayOrderId).maybeSingle();
    if (paymentError) throw new Error("Payment lookup failed");
    if (!payment || order.payment_method === "cod") {
      return NextResponse.json({ error: "Matching online payment record not found" }, { status: 409 });
    }

    // Use the stored gateway order ID to authenticate every callback, including
    // duplicates. A valid HMAC is not evidence that funds have been captured.
    if (!verifyRazorpayPaymentSignature({ ...parsed.data, razorpayOrderId: payment.gateway_order_id })) {
      return NextResponse.json({ error: "Payment signature verification failed" }, { status: 400 });
    }

    // Fetch using server credentials. No capture flags, amounts or currency from
    // the browser are trusted, and this read never attempts a manual capture.
    const gatewayPayment = gatewayPaymentSchema.parse(
      await getRazorpayClient().payments.fetch(parsed.data.razorpayPaymentId)
    );
    if (!matchesExpectedPayment(gatewayPayment, {
      paymentId: parsed.data.razorpayPaymentId,
      gatewayOrderId: payment.gateway_order_id,
      paymentAmountInr: payment.amount_inr,
      orderTotalInr: order.grand_total_inr,
      currency: payment.currency,
    })) {
      return NextResponse.json({ error: "Payment amount, currency or order mismatch" }, { status: 409 });
    }
    if (!isCapturedPayment(gatewayPayment)) {
      return NextResponse.json({
        verified: false,
        paymentStatus: gatewayPayment.status,
        error: gatewayPayment.status === "authorized"
          ? "Payment is authorized but not captured yet. Wait for confirmation; do not pay again."
          : "Payment has not been captured.",
      }, { status: 409 });
    }

    // SQL rechecks capture evidence and amounts against locked local records.
    const { data, error } = await admin.rpc("apply_razorpay_payment_event", {
      p_event_key: `verify:${parsed.data.razorpayPaymentId}`,
      p_event_type: "payment.captured",
      p_gateway_order_id: parsed.data.razorpayOrderId,
      p_gateway_payment_id: parsed.data.razorpayPaymentId,
      p_payload: {
        order_id: order.id,
        gateway_order_id: parsed.data.razorpayOrderId,
        gateway_payment_id: parsed.data.razorpayPaymentId,
      },
      p_signature: parsed.data.razorpaySignature,
      p_expected_order_id: order.id,
      p_capture: gatewayPayment,
    });
    if (error) {
      if (error.code === "22023") {
        return NextResponse.json({ error: "Payment/order conflict" }, { status: 409 });
      }
      throw new Error("Payment transaction failed");
    }
    const result = paymentEventResultSchema.parse(data);
    if (result.payment_status !== "captured") {
      return NextResponse.json({ error: "Payment is not captured" }, { status: 409 });
    }
    return NextResponse.json({ verified: true, idempotentReplay: result.idempotent_replay });
  } catch {
    return NextResponse.json(
      { error: "Payment processing temporarily unavailable. Please retry." },
      { status: 503, headers: { "Retry-After": "5" } }
    );
  }
}
