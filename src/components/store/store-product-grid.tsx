"use client";

import React, { useState } from "react";
import { Plus } from "lucide-react";
import { useCart } from "@/components/cart/cart-provider";
import { GlassPanel } from "@/components/ui/liquid-glass";
import { formatINR } from "@/lib/utils";

interface StoreProduct {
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
}

export function StoreProductGrid({
  merchantId,
  merchantName,
  products,
}: {
  merchantId: string;
  merchantName: string;
  products: StoreProduct[];
}) {
  const { addItem } = useCart();
  const [selectedVariants, setSelectedVariants] = useState<
    Record<string, string>
  >({});

  if (products.length === 0) {
    return (
      <GlassPanel
        radius="xl"
        className="p-8 text-center text-sm text-[var(--text-secondary)]"
      >
        No active products listed for this store yet.
      </GlassPanel>
    );
  }

  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
      {products.map((product) => {
        const selectedId = selectedVariants[product.id];
        const v =
          product.product_variants.find((pv) => pv.id === selectedId) ??
          product.product_variants[0];
        const selling = v ? Number(v.selling_price_inr) : 0;
        const mrp = v ? Number(v.mrp_inr) : 0;
        const discountPct =
          mrp > selling ? Math.round(((mrp - selling) / mrp) * 100) : 0;

        return (
          <GlassPanel
            key={product.id}
            radius="lg"
            className="p-5 flex flex-col justify-between gap-4 hover:border-[var(--accent-primary)]/50 transition-colors"
          >
            <div className="space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <h2 className="font-display font-semibold text-base leading-snug">
                  {product.name}
                </h2>
                {product.is_veg !== null && (
                  <span
                    className={`mt-1 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-sm border ${
                      product.is_veg ? "border-emerald-500" : "border-red-500"
                    }`}
                    title={product.is_veg ? "Vegetarian" : "Non-Vegetarian"}
                  >
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${
                        product.is_veg ? "bg-emerald-500" : "bg-red-500"
                      }`}
                    />
                  </span>
                )}
              </div>

              {product.description && (
                <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
                  {product.description}
                </p>
              )}

              {product.product_variants.length > 1 && (
                <div className="flex flex-wrap gap-1.5 pt-1">
                  {product.product_variants.map((pv) => {
                    const active = pv.id === v?.id;
                    return (
                      <button
                        key={pv.id}
                        type="button"
                        onClick={() =>
                          setSelectedVariants((prev) => ({
                            ...prev,
                            [product.id]: pv.id,
                          }))
                        }
                        className={`rounded-lg px-2 py-1 text-[11px] font-medium border transition-colors ${
                          active
                            ? "border-[var(--accent-primary)] bg-[var(--accent-primary)]/15 text-[var(--accent-primary)]"
                            : "border-[var(--border-subtle)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                        }`}
                      >
                        {pv.variant_name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {v && (
              <div className="flex items-center justify-between pt-3 border-t border-[var(--border-subtle)]">
                <div className="flex items-baseline gap-1.5 flex-wrap">
                  <span className="font-mono-tabular font-bold text-sm text-[var(--accent-secondary)]">
                    {formatINR(selling)}
                  </span>
                  {mrp > selling && (
                    <span className="font-mono-tabular text-[11px] text-[var(--text-secondary)] line-through">
                      {formatINR(mrp)}
                    </span>
                  )}
                  {discountPct > 0 && (
                    <span className="font-mono-tabular rounded-full bg-[var(--accent-secondary)]/15 px-1.5 py-0.5 text-[10px] font-semibold text-[var(--accent-secondary)]">
                      {discountPct}% OFF
                    </span>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() =>
                    addItem({
                      variantId: v.id,
                      merchantId,
                      merchantName,
                      productName: product.name,
                      variantName: v.variant_name,
                      priceInr: selling,
                      gstRatePct: Number(product.gst_rate_pct),
                    })
                  }
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-[var(--accent-primary)] px-3 py-1.5 text-xs font-semibold text-white hover:opacity-95 transition-opacity"
                >
                  <Plus className="h-3.5 w-3.5" />
                  Add
                </button>
              </div>
            )}
          </GlassPanel>
        );
      })}
    </div>
  );
}
