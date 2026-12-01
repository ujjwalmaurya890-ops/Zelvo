import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const locationSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  headingDeg: z.number().min(0).max(360).optional(),
  deliveryId: z.string().uuid().optional(),
});

export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = locationSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid delivery coordinates" },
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

  const { data: partner } = await supabase
    .from("delivery_partners")
    .select("id, is_online, location_consent_at")
    .eq("user_id", user.id)
    .single();

  if (!partner) {
    return NextResponse.json(
      { error: "Delivery partner profile not found" },
      { status: 404 }
    );
  }

  if (!partner.is_online || !partner.location_consent_at) {
    return NextResponse.json(
      { error: "Partner must be online with active location consent" },
      { status: 403 }
    );
  }

  const pointWkt = `SRID=4326;POINT(${parsed.data.lng} ${parsed.data.lat})`;
  const { error } = await supabase.from("delivery_locations").insert({
    partner_id: partner.id,
    delivery_id: parsed.data.deliveryId ?? null,
    coords: pointWkt,
    heading_deg: parsed.data.headingDeg ?? null,
  });

  if (error) {
    return NextResponse.json({ error: "Failed to record delivery location" }, { status: 500 });
  }

  return NextResponse.json({ recorded: true });
}
