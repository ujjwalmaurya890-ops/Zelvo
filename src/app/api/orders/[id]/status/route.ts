import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";
import {
  canTransitionOrderStatus,
  type OrderStatus,
} from "@/lib/orders/state-machine";

const uuidSchema = z.string().uuid();

const statusSchema = z.object({
  nextStatus: z.enum([
    "pending",
    "confirmed",
    "preparing",
    "ready_for_pickup",
    "picked_up",
    "out_for_delivery",
    "delivered",
    "rejected",
    "cancelled",
    "refund_pending",
    "refunded",
    "failed_payment",
  ]),
  reason: z.string().max(300).optional(),
});

const MERCHANT_ALLOWED: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ["confirmed", "rejected", "cancelled"],
  confirmed: ["preparing", "cancelled"],
  preparing: ["ready_for_pickup", "cancelled"],
  ready_for_pickup: ["cancelled"],
};

const DELIVERY_ALLOWED: Partial<Record<OrderStatus, OrderStatus[]>> = {
  ready_for_pickup: ["picked_up"],
  picked_up: ["out_for_delivery"],
  out_for_delivery: ["delivered"],
};

const CUSTOMER_ALLOWED: Partial<Record<OrderStatus, OrderStatus[]>> = {
  pending: ["cancelled"],
  confirmed: ["cancelled"],
};

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  if (!uuidSchema.safeParse(id).success) {
    return NextResponse.json({ error: "Invalid order ID" }, { status: 400 });
  }

  const json = await request.json().catch(() => null);
  const parsed = statusSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid order status update" },
      { status: 400 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const { data: order } = await admin
    .from("merchant_orders")
    .select(
      "id, status, merchant_id, parent_order_id, orders!inner(user_id), merchants!inner(owner_user_id)"
    )
    .eq("id", id)
    .maybeSingle();

  if (!order) {
    return NextResponse.json({ error: "Order not found" }, { status: 404 });
  }

  const currentStatus = order.status as OrderStatus;
  const nextStatus = parsed.data.nextStatus;

  if (!canTransitionOrderStatus(currentStatus, nextStatus)) {
    return NextResponse.json(
      {
        error: `Transition from ${currentStatus} to ${nextStatus} is not permitted`,
      },
      { status: 409 }
    );
  }

  // Enforce role-specific transition permissions
  const { data: isAdmin } = await supabase.rpc("has_app_role", {
    p_role: "super_admin",
  });

  if (!isAdmin) {
    const parentOrder = order.orders as unknown as { user_id: string };
    const merchantObj = order.merchants as unknown as { owner_user_id: string };
    const isMerchantOwner = merchantObj?.owner_user_id === user.id;
    const isCustomer = parentOrder?.user_id === user.id;

    let isAssignedPartner = false;
    if (!isMerchantOwner && !isCustomer) {
      const { data: delivery } = await admin
        .from("deliveries")
        .select("id, delivery_partners!inner(user_id)")
        .eq("merchant_order_id", id)
        .maybeSingle();
      const partner = delivery?.delivery_partners as unknown as
        | { user_id: string }
        | undefined;
      isAssignedPartner = partner?.user_id === user.id;
    }

    const permitted =
      (isMerchantOwner &&
        (MERCHANT_ALLOWED[currentStatus]?.includes(nextStatus) ?? false)) ||
      (isAssignedPartner &&
        (DELIVERY_ALLOWED[currentStatus]?.includes(nextStatus) ?? false)) ||
      (isCustomer &&
        (CUSTOMER_ALLOWED[currentStatus]?.includes(nextStatus) ?? false));

    if (!permitted) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
  }

  const nowIso = new Date().toISOString();
  const updatePayload: Record<string, unknown> = {
    status: nextStatus,
    rejection_reason: parsed.data.reason ?? null,
    updated_at: nowIso,
  };
  if (nextStatus === "confirmed") updatePayload.confirmed_at = nowIso;
  if (nextStatus === "delivered") updatePayload.delivered_at = nowIso;

  const { data: updated, error } = await admin
    .from("merchant_orders")
    .update(updatePayload)
    .eq("id", id)
    .eq("status", currentStatus)
    .select()
    .maybeSingle();

  if (error) {
    return NextResponse.json(
      { error: "Failed to update order status" },
      { status: 500 }
    );
  }

  if (!updated) {
    return NextResponse.json(
      { error: "Order status was modified concurrently. Please refresh." },
      { status: 409 }
    );
  }

  if (nextStatus === "cancelled" || nextStatus === "rejected") {
    await admin.rpc("restore_inventory_for_merchant_order", {
      p_merchant_order_id: id,
    });
  }

  return NextResponse.json({ merchantOrder: updated });
}
