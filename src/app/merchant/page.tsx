import Link from "next/link";
import { ArrowLeft, BarChart3, ClipboardList, Package, Store } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { MerchantPortalClient } from "@/components/merchant/merchant-portal-client";
import { formatINR } from "@/lib/utils";

export default async function MerchantDashboardPage() {
  let merchant: { id: string; business_name: string; status: string } | null = null;
  let totalOrders = 0;
  let pendingOrders = 0;
  let completedOrders = 0;
  let totalRevenueInr = 0;
  let ordersList: Array<{
    id: string;
    status: string;
    subtotal_inr: number;
    created_at: string;
  }> = [];

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();

    if (user) {
      const { data: m } = await supabase
        .from("merchants")
        .select("id, business_name, status")
        .eq("owner_user_id", user.id)
        .maybeSingle();

      if (m) {
        merchant = m;
        const { data: orders } = await supabase
          .from("merchant_orders")
          .select("id, status, subtotal_inr, created_at")
          .eq("merchant_id", m.id)
          .order("created_at", { ascending: false })
          .limit(30);

        ordersList = orders ?? [];
        totalOrders = ordersList.length;
        pendingOrders = ordersList.filter((o) =>
          ["pending", "confirmed", "preparing", "ready_for_pickup"].includes(o.status)
        ).length;
        completedOrders = ordersList.filter((o) => o.status === "delivered").length;
        totalRevenueInr = ordersList
          .filter((o) => o.status === "delivered")
          .reduce((sum, o) => sum + Number(o.subtotal_inr), 0);
      }
    }
  } catch {
    // Offline/unconfigured Supabase fallback
  }

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to ZELVO
        </Link>

        <GlassPanel radius="xl" className="p-6 sm:p-8 space-y-6">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#5795FF]/15 text-[#5795FF]">
                <Store className="h-6 w-6" />
              </div>
              <div>
                <h1 className="text-xl font-bold">
                  {merchant ? merchant.business_name : "Merchant Portal"}
                </h1>
                <p className="text-xs text-[var(--text-secondary)]">
                  {merchant
                    ? `Status: ${merchant.status} • Real-time Supabase RLS isolated`
                    : "Sign in with a merchant account to manage your store, inventory, and orders."}
                </p>
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
            {[
              { label: "Total Orders", value: String(totalOrders), icon: ClipboardList },
              { label: "Pending Orders", value: String(pendingOrders), icon: ClipboardList },
              { label: "Completed", value: String(completedOrders), icon: Package },
              { label: "Delivered Revenue", value: formatINR(totalRevenueInr), icon: BarChart3 },
            ].map((stat) => {
              const Icon = stat.icon;
              return (
                <div
                  key={stat.label}
                  className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>{stat.label}</span>
                    <Icon className="h-4 w-4 text-[#64DDB2]" />
                  </div>
                  <p className="text-lg font-bold">{stat.value}</p>
                </div>
              );
            })}
          </div>

          {merchant && (
            <MerchantPortalClient
              merchantId={merchant.id}
              initialOrders={ordersList}
            />
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
