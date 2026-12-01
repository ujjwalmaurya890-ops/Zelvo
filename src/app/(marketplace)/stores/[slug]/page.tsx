import Link from "next/link";
import { ArrowLeft, MapPin, ShieldCheck, Store } from "lucide-react";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { StoreProductGrid } from "@/components/store/store-product-grid";
import { formatINR } from "@/lib/utils";

export default async function StorefrontPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;

  let merchant: {
    id: string;
    business_name: string;
    description: string | null;
    is_verified: boolean;
    min_order_inr: number;
    avg_prep_minutes: number;
  } | null = null;

  let products: Array<{
    id: string;
    name: string;
    description: string | null;
    is_veg: boolean | null;
    gst_rate_pct: number;
    product_variants: Array<{
      id: string;
      variant_name: string;
      selling_price_inr: number;
      mrp_inr: number;
    }>;
  }> = [];

  try {
    const supabase = await createSupabaseServerClient();
    const { data: m } = await supabase
      .from("merchants")
      .select(
        "id, business_name, description, is_verified, min_order_inr, avg_prep_minutes"
      )
      .eq("slug", slug)
      .eq("status", "verified")
      .maybeSingle();

    if (m) {
      merchant = m;
      const { data: prods } = await supabase
        .from("products")
        .select(
          "id, name, description, is_veg, gst_rate_pct, product_variants(id, variant_name, selling_price_inr, mrp_inr)"
        )
        .eq("merchant_id", m.id)
        .eq("is_active", true);
      products = prods ?? [];
    }
  } catch {
    // Supabase not configured in offline environment
  }

  return (
    <div className="min-h-screen px-4 py-8 sm:px-6">
      <div className="mx-auto max-w-5xl space-y-6">
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-xs text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Discovery
        </Link>

        {!merchant ? (
          <GlassPanel radius="xl" className="p-8 text-center space-y-3">
            <Store className="mx-auto h-10 w-10 text-[#5795FF]" />
            <h1 className="text-xl font-semibold">
              Storefront &ldquo;{slug}&rdquo; Not Found
            </h1>
            <p className="text-sm text-[var(--text-secondary)] max-w-md mx-auto">
              Verified merchant profiles and live product catalogues load directly from your Supabase PostgreSQL database.
            </p>
          </GlassPanel>
        ) : (
          <>
            <GlassPanel radius="xl" className="p-6 sm:p-8 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <h1 className="text-2xl font-bold">{merchant.business_name}</h1>
                    {merchant.is_verified && (
                      <ShieldCheck className="h-5 w-5 text-[#64DDB2]" />
                    )}
                  </div>
                  {merchant.description && (
                    <p className="text-sm text-[var(--text-secondary)]">
                      {merchant.description}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="rounded-full bg-[#5795FF]/15 px-3 py-1.5 text-[#5795FF] font-medium">
                    Min order {formatINR(Number(merchant.min_order_inr))}
                  </span>
                  <span className="rounded-full bg-[#64DDB2]/15 px-3 py-1.5 text-[#64DDB2] font-medium inline-flex items-center gap-1">
                    <MapPin className="h-3.5 w-3.5" />
                    ~{merchant.avg_prep_minutes} min prep
                  </span>
                </div>
              </div>
            </GlassPanel>

            <StoreProductGrid
              merchantId={merchant.id}
              merchantName={merchant.business_name}
              products={products}
            />
          </>
        )}
      </div>
    </div>
  );
}
