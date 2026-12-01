import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
  radius: z.coerce.number().min(200).max(20000).default(3000),
  category: z.string().optional(),
});

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const parsed = querySchema.safeParse({
    lat: searchParams.get("lat"),
    lng: searchParams.get("lng"),
    radius: searchParams.get("radius") ?? 3000,
    category: searchParams.get("category") ?? undefined,
  });

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid coordinates or radius", details: parsed.error.flatten() },
      { status: 400 }
    );
  }

  try {
    const supabase = await createSupabaseServerClient();
    const { lat, lng, radius, category } = parsed.data;

    const [{ data: zoneData, error: zoneErr }, { data: merchants, error: merchErr }] =
      await Promise.all([
        supabase.rpc("check_jaipur_serviceability", {
          p_lat: lat,
          p_lng: lng,
        }),
        supabase.rpc("find_nearby_merchants", {
          p_lat: lat,
          p_lng: lng,
          p_radius_metres: radius,
          p_category_slug: category ?? null,
        }),
      ]);

    if (zoneErr || merchErr) {
      return NextResponse.json(
        { error: "Database query failed" },
        { status: 500 }
      );
    }

    const zone = Array.isArray(zoneData) ? zoneData[0] ?? null : zoneData;

    return NextResponse.json({
      serviceable: Boolean(zone?.is_serviceable),
      zone,
      merchants: merchants ?? [],
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: "Location service is temporarily unavailable",
      },
      { status: 503 }
    );
  }
}
