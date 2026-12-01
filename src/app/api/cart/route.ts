import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const upsertCartItemSchema = z.object({
  merchantId: z.string().uuid(),
  variantId: z.string().uuid(),
  quantity: z.number().int().min(0).max(50),
});

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ items: [] });
  }

  const { data: cart } = await supabase
    .from("carts")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!cart) {
    return NextResponse.json({ items: [] });
  }

  const { data: items, error } = await supabase
    .from("cart_items")
    .select(
      `
      variant_id,
      merchant_id,
      quantity,
      merchants (business_name),
      product_variants (
        variant_name,
        selling_price_inr,
        products (name, gst_rate_pct)
      )
    `
    )
    .eq("cart_id", cart.id);

  if (error) {
    return NextResponse.json({ error: "Failed to load cart" }, { status: 500 });
  }

  const normalized = (items ?? []).map((row) => {
    const m = row.merchants as unknown as { business_name: string } | null;
    const pv = row.product_variants as unknown as {
      variant_name: string;
      selling_price_inr: number;
      products: { name: string; gst_rate_pct: number };
    } | null;
    return {
      variantId: row.variant_id,
      merchantId: row.merchant_id,
      merchantName: m?.business_name ?? "Merchant",
      productName: pv?.products?.name ?? "Product",
      variantName: pv?.variant_name ?? "Standard",
      priceInr: Number(pv?.selling_price_inr ?? 0),
      gstRatePct: Number(pv?.products?.gst_rate_pct ?? 5),
      quantity: row.quantity,
    };
  });

  return NextResponse.json({ items: normalized });
}

export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = upsertCartItemSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid cart item" }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let { data: cart } = await supabase
    .from("carts")
    .select("id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!cart) {
    const { data: created, error: createErr } = await supabase
      .from("carts")
      .insert({ user_id: user.id })
      .select("id")
      .single();
    if (createErr || !created) {
      return NextResponse.json({ error: "Failed to initialize cart" }, { status: 500 });
    }
    cart = created;
  }

  if (parsed.data.quantity === 0) {
    await supabase
      .from("cart_items")
      .delete()
      .eq("cart_id", cart.id)
      .eq("variant_id", parsed.data.variantId);
    return NextResponse.json({ removed: true });
  }

  const { error } = await supabase.from("cart_items").upsert(
    {
      cart_id: cart.id,
      merchant_id: parsed.data.merchantId,
      variant_id: parsed.data.variantId,
      quantity: parsed.data.quantity,
    },
    { onConflict: "cart_id,variant_id" }
  );

  if (error) {
    return NextResponse.json({ error: "Failed to update cart" }, { status: 500 });
  }

  return NextResponse.json({ synced: true });
}
