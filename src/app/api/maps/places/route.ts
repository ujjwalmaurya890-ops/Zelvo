import { NextResponse } from "next/server";
import { z } from "zod";
import { searchGooglePlacesNew } from "@/lib/maps/google-server";
import { checkRateLimit } from "@/lib/security/rate-limit";

const bodySchema = z.object({
  query: z.string().trim().min(2).max(160),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusMetres: z.number().min(200).max(20000).optional(),
});

export async function POST(request: Request) {
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  const rl = await checkRateLimit(`maps-places:${clientIp}`, 30, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many location search requests. Please wait." },
      { status: 429 }
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = bodySchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid Places search payload" },
      { status: 400 }
    );
  }

  try {
    const places = await searchGooglePlacesNew({
      textQuery: parsed.data.query,
      center: { lat: parsed.data.lat, lng: parsed.data.lng },
      radiusMetres: parsed.data.radiusMetres,
    });
    return NextResponse.json({ places });
  } catch {
    return NextResponse.json(
      { error: "Places lookup failed" },
      { status: 502 }
    );
  }
}
