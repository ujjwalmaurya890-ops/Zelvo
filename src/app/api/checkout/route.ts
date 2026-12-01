import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import { getRazorpayClient } from "@/lib/payments/razorpay";
import { checkRateLimit } from "@/lib/security/rate-limit";

const checkoutSchema = z.object({
  addressId: z.string().uuid(),
  paymentMethod: z.enum(["upi", "card", "netbanking", "cod"]),
  couponCode: z.string().max(32).optional(),
  idempotencyKey: z.string().min(8).max(128),
});

export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = checkoutSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid checkout payload", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const rl = await checkRateLimit(`checkout:${user.id}`, 10, 60);
    if (!rl.allowed) {
      return NextResponse.json(
        { error: "Too many checkout attempts. Please wait a moment." },
        { status: 429 }
      );
    }

    // Execute atomic transactional checkout via PostgreSQL RPC
    const admin = createSupabaseAdminClient();
    const { data: txResult, error: txErr } = await admin.rpc(
      "create_atomic_checkout",
      {
        p_user_id: user.id,
        p_address_id: parsed.data.addressId,
        p_payment_method: parsed.data.paymentMethod,
        p_coupon_code: parsed.data.couponCode ?? null,
        p_idempotency_key: parsed.data.idempotencyKey,
      }
    );

    if (txErr || !txResult) {
      const msg = txErr?.message ?? "";
      if (msg.includes("Insufficient stock")) {
        return NextResponse.json({ error: msg }, { status: 409 });
      }
      if (
        msg.includes("Cart is empty") ||
        msg.includes("Delivery address not found")
      ) {
        return NextResponse.json({ error: msg }, { status: 400 });
      }
      return NextResponse.json(
        { error: "Unable to process checkout right now." },
        { status: 400 }
      );
    }

    const result = txResult as {
      idempotent_replay: boolean;
      order_id: string;
      order_number: string;
      grand_total_inr: number;
      payment_status: string;
    };

    if (result.idempotent_replay) {
      return NextResponse.json({
        order: {
          id: result.order_id,
          order_number: result.order_number,
          grand_total_inr: result.grand_total_inr,
          payment_status: result.payment_status,
        },
        idempotentReplay: true,
      });
    }

    let razorpayOrder = null;
    if (parsed.data.paymentMethod !== "cod") {
      try {
        const rzp = getRazorpayClient();
        razorpayOrder = await rzp.orders.create({
          amount: Math.round(Number(result.grand_total_inr) * 100),
          currency: "INR",
          receipt: result.order_number,
        });

        const { error: payInsertErr } = await admin.from("payments").insert({
          order_id: result.order_id,
          gateway: "razorpay",
          gateway_order_id: razorpayOrder.id,
          amount_inr: result.grand_total_inr,
          currency: "INR",
          status: "created",
        });

        if (payInsertErr) {
          throw new Error("Payment record creation failed");
        }
      } catch {
        // Compensation is one transaction too: do not commit failed statuses
        // separately from inventory release. This cannot roll back a remote
        // gateway request; gateway/DB reconciliation remains necessary.
        const { error: compensationError } = await admin.rpc(
          "fail_checkout_payment_initialization",
          { p_order_id: result.order_id }
        );
        if (compensationError) {
          return NextResponse.json(
            { error: "Payment initialization needs recovery. Please contact support with your order reference." },
            { status: 503, headers: { "Retry-After": "5" } }
          );
        }

        return NextResponse.json(
          { error: "Payment gateway initialization failed. Please try again." },
          { status: 502 }
        );
      }
    }

    return NextResponse.json({
      order: {
        id: result.order_id,
        order_number: result.order_number,
        grand_total_inr: result.grand_total_inr,
        payment_status: result.payment_status,
      },
      razorpayOrder,
    });
  } catch {
    return NextResponse.json(
      { error: "Checkout failed. Please try again." },
      { status: 500 }
    );
  }
}
