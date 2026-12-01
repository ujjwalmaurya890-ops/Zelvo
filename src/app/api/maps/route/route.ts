import { NextResponse } from "next/server";
import { z } from "zod";
import { computeGoogleRoute } from "@/lib/maps/google-server";
import { checkRateLimit } from "@/lib/security/rate-limit";

const coordSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

const routeSchema = z.object({
  origin: coordSchema,
  destination: coordSchema,
});

export async function POST(request: Request) {
  const clientIp =
    request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "anon";
  const rl = await checkRateLimit(`maps-route:${clientIp}`, 30, 60);
  if (!rl.allowed) {
    return NextResponse.json(
      { error: "Too many route requests. Please wait." },
      { status: 429 }
    );
  }

  const json = await request.json().catch(() => null);
  const parsed = routeSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid origin/destination coordinates" },
      { status: 400 }
    );
  }

  try {
    const route = await computeGoogleRoute(
      parsed.data.origin,
      parsed.data.destination
    );
    return NextResponse.json({ route });
  } catch {
    return NextResponse.json(
      { error: "Route computation failed" },
      { status: 502 }
    );
  }
}
