import Link from "next/link";
import { ArrowLeft, LifeBuoy, Package } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { OrderTimeline } from "@/components/orders/order-timeline";
import { CancelOrderButton } from "@/components/orders/cancel-order-button";
import { formatINR } from "@/lib/utils";
import type { OrderStatus } from "@/lib/orders/state-machine";

export default async function OrdersPage() {
  let orders: Array<{
    id: string;
    order_number: string;
    grand_total_inr: number;
    payment_status: string;
    created_at: string;
    merchant_orders: Array<{
      id: string;
      status: OrderStatus;
      delivery_otp: string | null;
    }>;
  }> = [];

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data } = await supabase
        .from("orders")
        .select(
          "id, order_number, grand_total_inr, payment_status, created_at, merchant_orders(id, status, delivery_otp)"
        )
        .eq("user_id", user.id)
        .order("created_at", { ascending: false })
        .limit(15);
      orders = (data as unknown as typeof orders) ?? [];
    }
  } catch {
    // Offline/unconfigured Supabase fallback
  }

  return (
    <div className="relative min-h-screen px-4 py-8 sm:px-6">
      <div className="aurora-gradient pointer-events-none fixed inset-0" />
      <div className="relative z-10 mx-auto max-w-4xl space-y-6">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to ZELVO
          </Link>
          <Link
            href="/support"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--accent-primary)] hover:underline"
          >
            <LifeBuoy className="h-3.5 w-3.5" />
            Customer Support
          </Link>
        </div>

        <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight">
          Your Orders
        </h1>

        {orders.length === 0 ? (
          <GlassPanel radius="xl" className="p-8 text-center space-y-2">
            <Package className="mx-auto h-9 w-9 text-[var(--accent-primary)]" />
            <p className="text-sm font-semibold">No orders yet</p>
            <p className="text-xs text-[var(--text-secondary)]">
              Sign in and place an order from a verified Jaipur store to track live status and OTPs here.
            </p>
          </GlassPanel>
        ) : (
          <div className="space-y-4">
            {orders.map((order) => (
              <GlassPanel key={order.id} radius="xl" className="p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-mono-tabular text-sm font-bold">
                      {order.order_number}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)]">
                      {new Date(order.created_at).toLocaleString("en-IN")}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="font-mono-tabular text-sm font-bold text-[var(--accent-secondary)]">
                      {formatINR(Number(order.grand_total_inr))}
                    </p>
                    <p className="text-[11px] text-[var(--text-secondary)] uppercase">
                      Payment: {order.payment_status}
                    </p>
                  </div>
                </div>

                {order.merchant_orders.map((mo) => (
                  <div key={mo.id} className="space-y-2.5">
                    <OrderTimeline status={mo.status} />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      {mo.delivery_otp && mo.status !== "delivered" ? (
                        <p className="text-xs text-[var(--text-secondary)]">
                          Delivery OTP:{" "}
                          <strong className="font-mono-tabular text-[var(--accent-tertiary)]">
                            {mo.delivery_otp}
                          </strong>
                        </p>
                      ) : (
                        <span />
                      )}
                      {(mo.status === "pending" || mo.status === "confirmed") && (
                        <CancelOrderButton merchantOrderId={mo.id} />
                      )}
                    </div>
                  </div>
                ))}
              </GlassPanel>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
