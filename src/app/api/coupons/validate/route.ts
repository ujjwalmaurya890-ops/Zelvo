import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";

const couponSchema = z.object({
  code: z.string().min(2).max(32),
  subtotalInr: z.number().min(0).max(1_000_000),
});

export async function POST(request: Request) {
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  const rl = await checkRateLimit(`coupon:${clientIp}`, 20, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many coupon checks. Please wait a moment." },
      { status: 429 }
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = couponSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid coupon request" }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const now = new Date().toISOString();

  const { data: coupon } = await supabase
    .from("coupons")
    .select("code, discount_type, discount_value, min_order_inr, max_discount_inr")
    .eq("code", parsed.data.code.trim().toUpperCase())
    .eq("is_active", true)
    .lte("valid_from", now)
    .gte("valid_until", now)
    .maybeSingle();

  if (!coupon) {
    return NextResponse.json(
      { valid: false, error: "Coupon is invalid or expired" },
      { status: 404 }
    );
  }

  if (parsed.data.subtotalInr < Number(coupon.min_order_inr)) {
    return NextResponse.json(
      {
        valid: false,
        error: `Minimum order of ₹${coupon.min_order_inr} required`,
      },
      { status: 400 }
    );
  }

  let discountInr =
    coupon.discount_type === "flat"
      ? Number(coupon.discount_value)
      : (parsed.data.subtotalInr * Number(coupon.discount_value)) / 100;

  if (coupon.max_discount_inr !== null) {
    discountInr = Math.min(discountInr, Number(coupon.max_discount_inr));
  }
  discountInr = Math.min(discountInr, parsed.data.subtotalInr);

  return NextResponse.json({
    valid: true,
    code: coupon.code,
    discountInr: Math.round(discountInr * 100) / 100,
  });
}
