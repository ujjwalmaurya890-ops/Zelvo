import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [{ data: profile }, { data: ledger }] = await Promise.all([
    supabase
      .from("profiles")
      .select("loyalty_points")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("reward_ledger")
      .select("*")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(25),
  ]);

  const points = profile?.loyalty_points ?? 0;
  const tier = points >= 2000 ? "Aurora" : points >= 500 ? "Gold" : "Silver";

  return NextResponse.json({
    points,
    tier,
    ledger: ledger ?? [],
  });
}
