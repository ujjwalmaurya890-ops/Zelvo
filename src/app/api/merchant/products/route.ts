import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const productSchema = z
  .object({
    merchantId: z.string().uuid(),
    name: z.string().trim().min(2).max(120),
    description: z.string().max(600).optional(),
    isVeg: z.boolean().optional(),
    gstRatePct: z.number().min(0).max(28).default(5),
    sku: z.string().trim().min(2).max(60),
    variantName: z.string().trim().min(1).max(60).default("Standard"),
    mrpInr: z.number().min(0),
    sellingPriceInr: z.number().min(0),
    stockQty: z.number().int().min(0),
  })
  .refine((d) => d.sellingPriceInr <= d.mrpInr, {
    message: "Selling price cannot exceed MRP",
    path: ["sellingPriceInr"],
  });

export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = productSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid product payload", details: parsed.error.flatten() },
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

  // Verify merchant ownership
  const { data: merchant } = await supabase
    .from("merchants")
    .select("id")
    .eq("id", parsed.data.merchantId)
    .eq("owner_user_id", user.id)
    .maybeSingle();

  if (!merchant) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data: product, error: prodErr } = await supabase
    .from("products")
    .insert({
      merchant_id: merchant.id,
      name: parsed.data.name,
      description: parsed.data.description ?? null,
      is_veg: parsed.data.isVeg ?? null,
      gst_rate_pct: parsed.data.gstRatePct,
    })
    .select()
    .single();

  if (prodErr || !product) {
    return NextResponse.json(
      { error: "Failed to create product" },
      { status: 500 }
    );
  }

  const { data: variant, error: varErr } = await supabase
    .from("product_variants")
    .insert({
      product_id: product.id,
      sku: parsed.data.sku,
      variant_name: parsed.data.variantName,
      mrp_inr: parsed.data.mrpInr,
      selling_price_inr: parsed.data.sellingPriceInr,
      is_default: true,
    })
    .select()
    .single();

  if (varErr || !variant) {
    await supabase.from("products").delete().eq("id", product.id);
    return NextResponse.json(
      { error: "Failed to create product variant" },
      { status: 500 }
    );
  }

  const { error: invErr } = await supabase.from("inventory").insert({
    variant_id: variant.id,
    merchant_id: merchant.id,
    stock_qty: parsed.data.stockQty,
  });

  if (invErr) {
    await supabase.from("products").delete().eq("id", product.id);
    return NextResponse.json(
      { error: "Failed to initialize product inventory" },
      { status: 500 }
    );
  }

  return NextResponse.json({ product, variant }, { status: 201 });
}
