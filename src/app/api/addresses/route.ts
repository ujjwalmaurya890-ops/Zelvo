import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { isValidIndianMobile, isValidIndianPinCode } from "@/lib/utils";

const addressSchema = z.object({
  label: z.string().min(1).max(40).default("Home"),
  recipientName: z.string().min(2).max(100),
  phone: z.string().refine(isValidIndianMobile, "Invalid Indian mobile number"),
  addressLine1: z.string().min(5).max(240),
  landmark: z.string().max(120).optional(),
  neighbourhood: z.string().max(80).optional(),
  pinCode: z.string().refine(isValidIndianPinCode, "Invalid 6-digit PIN code"),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  isDefault: z.boolean().optional(),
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
    .from("addresses")
    .select("*")
    .eq("user_id", user.id)
    .order("is_default", { ascending: false })
    .order("created_at", { ascending: false });

  if (error) {
    return NextResponse.json({ error: "Failed to load addresses" }, { status: 500 });
  }

  return NextResponse.json({ addresses: data ?? [] });
}

export async function POST(request: Request) {
  const json = await request.json().catch(() => null);
  const parsed = addressSchema.safeParse(json);

  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid address", details: parsed.error.flatten() },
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

  const pointWkt = `SRID=4326;POINT(${parsed.data.lng} ${parsed.data.lat})`;
  const { data, error } = await supabase
    .from("addresses")
    .insert({
      user_id: user.id,
      label: parsed.data.label,
      recipient_name: parsed.data.recipientName,
      phone: parsed.data.phone,
      address_line1: parsed.data.addressLine1,
      landmark: parsed.data.landmark ?? null,
      neighbourhood: parsed.data.neighbourhood ?? null,
      pin_code: parsed.data.pinCode,
      coords: pointWkt,
      is_default: parsed.data.isDefault ?? false,
    })
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: "Failed to save address" }, { status: 500 });
  }

  return NextResponse.json({ address: data }, { status: 201 });
}
