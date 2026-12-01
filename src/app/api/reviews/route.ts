import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const reviewSchema = z.object({
  merchantId: z.string().uuid(),
  merchantOrderId: z.string().uuid().optional(),
  rating: z.number().int().min(1).max(5),
  comment: z.string().max(600).optional(),
});

export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = reviewSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid review payload" }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("reviews")
    .insert({
      user_id: user.id,
      merchant_id: parsed.data.merchantId,
      merchant_order_id: parsed.data.merchantOrderId ?? null,
      rating: parsed.data.rating,
      comment: parsed.data.comment ?? null,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: "Failed to submit review" }, { status: 500 });
  }

  return NextResponse.json({ review: data }, { status: 201 });
}
