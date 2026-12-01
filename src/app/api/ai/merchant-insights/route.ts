import { NextResponse } from "next/server";
import { GoogleGenAI } from "@google/genai";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rate-limit";

export async function GET() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return NextResponse.json(
      { error: "GEMINI_API_KEY is not configured" },
      { status: 503 }
    );
  }

  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const rl = await checkRateLimit(`ai-insights:${user.id}`, 10, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many insight requests. Please wait a minute." },
      { status: 429 }
    );
  }

  const { data: merchant } = await supabase
    .from("merchants")
    .select("id, business_name")
    .eq("owner_user_id", user.id)
    .maybeSingle();

  if (!merchant) {
    return NextResponse.json({ error: "Merchant not found" }, { status: 404 });
  }

  const [{ data: lowStock }, { data: recentOrders }] = await Promise.all([
    supabase
      .from("inventory")
      .select("stock_qty, low_stock_threshold, product_variants(variant_name)")
      .eq("merchant_id", merchant.id)
      .lte("stock_qty", 10)
      .limit(10),
    supabase
      .from("merchant_orders")
      .select("status, subtotal_inr, created_at")
      .eq("merchant_id", merchant.id)
      .order("created_at", { ascending: false })
      .limit(20),
  ]);

  try {
    const ai = new GoogleGenAI({ apiKey });
    const response = await ai.models.generateContent({
      model: process.env.GEMINI_MODEL || "gemini-2.5-flash",
      contents: `Analyze these real operational metrics for Jaipur merchant "${merchant.business_name}" and give 3 concise, actionable bullet recommendations (in INR):
Low stock items: ${JSON.stringify(lowStock ?? [])}
Recent orders: ${JSON.stringify(recentOrders ?? [])}`,
    });

    return NextResponse.json({
      merchantName: merchant.business_name,
      insights: response.text ?? "",
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to generate merchant insights right now." },
      { status: 502 }
    );
  }
}
