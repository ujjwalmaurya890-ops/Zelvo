import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const zoneToggleSchema = z.object({
  zoneId: z.string().uuid(),
  isServiceable: z.boolean(),
});

export async function PATCH(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = zoneToggleSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid zone update" }, { status: 400 });
  }

  const supabase = await createSupabaseServerClient();
  const { data: isAdmin } = await supabase.rpc("has_app_role", {
    p_role: "super_admin",
  });

  if (!isAdmin) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data, error } = await supabase
    .from("service_zones")
    .update({ is_serviceable: parsed.data.isServiceable })
    .eq("id", parsed.data.zoneId)
    .select("id, slug, name, is_serviceable")
    .single();

  if (error) {
    return NextResponse.json({ error: "Failed to update service zone" }, { status: 500 });
  }

  return NextResponse.json({ zone: data });
}
