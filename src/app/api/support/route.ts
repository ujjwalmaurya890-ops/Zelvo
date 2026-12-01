import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const ticketSchema = z.object({
  merchantOrderId: z.string().uuid().optional(),
  subject: z.string().min(4).max(120),
  description: z.string().min(10).max(2000),
});

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data, error } = await supabase
    .from("support_tickets")
    .select("*")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "Failed to load support tickets" }, { status: 500 });
  }

  return NextResponse.json({ tickets: data ?? [] });
}

export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = ticketSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid support ticket", details: parsed.error.flatten() },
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

  const { data, error } = await supabase
    .from("support_tickets")
    .insert({
      user_id: user.id,
      merchant_order_id: parsed.data.merchantOrderId ?? null,
      subject: parsed.data.subject,
      description: parsed.data.description,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: "Failed to create support ticket" }, { status: 500 });
  }

  return NextResponse.json({ ticket: data }, { status: 201 });
}
