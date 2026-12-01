import Link from "next/link";
import { ArrowLeft, Map, ShieldAlert, Users } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { AdminConsoleClient } from "@/components/admin/admin-console-client";

export default async function SuperAdminDashboardPage() {
  let isAdmin = false;
  let zones: Array<{ id: string; name: string; city: string; is_serviceable: boolean }> = [];
  let pendingMerchants: Array<{ id: string; business_name: string; status: string }> = [];
  let totalOrders = 0;

  try {
    const supabase = await createSupabaseServerClient();
    const { data: adminCheck } = await supabase.rpc("has_app_role", {
      p_role: "super_admin",
    });
    isAdmin = Boolean(adminCheck);

    if (isAdmin) {
      const [{ data: zData }, { data: pmData }, { count: oc }] = await Promise.all([
        supabase.from("service_zones").select("id, name, city, is_serviceable").order("name"),
        supabase
          .from("merchants")
          .select("id, business_name, status")
          .eq("status", "pending_verification"),
        supabase.from("orders").select("id", { count: "exact", head: true }),
      ]);
      zones = zData ?? [];
      pendingMerchants = pmData ?? [];
      totalOrders = oc ?? 0;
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
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-[#A99BFF]/15 text-[#A99BFF]">
              <ShieldAlert className="h-6 w-6" />
            </div>
            <div>
              <h1 className="text-xl font-bold">Super Admin Console</h1>
              <p className="text-xs text-[var(--text-secondary)]">
                {isAdmin
                  ? "Authenticated Super Admin • Server-side RBAC enforced"
                  : "Restricted to Super Admin role via server-side Supabase RBAC"}
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {[
              { title: "Serviceability Zones", value: `${zones.length} PostGIS zones`, icon: Map },
              { title: "Pending Merchant KYC", value: `${pendingMerchants.length} awaiting review`, icon: Users },
              { title: "Platform Orders", value: `${totalOrders} total orders`, icon: ShieldAlert },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <div
                  key={card.title}
                  className="rounded-2xl border border-[var(--border-subtle)] p-4 space-y-1.5"
                >
                  <div className="flex items-center justify-between text-xs text-[var(--text-secondary)]">
                    <span>{card.title}</span>
                    <Icon className="h-4 w-4 text-[#5795FF]" />
                  </div>
                  <p className="text-base font-bold">{card.value}</p>
                </div>
              );
            })}
          </div>

          {isAdmin && (
            <AdminConsoleClient
              initialZones={zones}
              initialMerchants={pendingMerchants}
            />
          )}
        </GlassPanel>
      </div>
    </div>
  );
}
