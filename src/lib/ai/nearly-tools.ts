import { Type, type FunctionDeclaration } from "@google/genai";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { calculateHaversineMetres } from "@/lib/utils";

export const ZELVO_AI_TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "search_nearby_businesses",
    description:
      "Search verified local businesses in Jaipur within a radius (metres) optionally filtered by category slug.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        lat: { type: Type.NUMBER },
        lng: { type: Type.NUMBER },
        radiusMetres: { type: Type.NUMBER },
        categorySlug: { type: Type.STRING },
      },
      required: ["lat", "lng"],
    },
  },
  {
    name: "search_restaurants",
    description:
      "Search verified Jaipur restaurants and cafes near coordinates, optionally filtering vegetarian-friendly spots.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        lat: { type: Type.NUMBER },
        lng: { type: Type.NUMBER },
        radiusMetres: { type: Type.NUMBER },
        vegOnly: { type: Type.BOOLEAN },
      },
      required: ["lat", "lng"],
    },
  },
  {
    name: "search_products",
    description:
      "Search verified products by keyword across active Jaipur merchants.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: { type: Type.STRING },
        vegOnly: { type: Type.BOOLEAN },
      },
      required: ["query"],
    },
  },
  {
    name: "get_store_inventory",
    description: "Fetch live inventory and variant pricing for a merchant ID.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        merchantId: { type: Type.STRING },
      },
      required: ["merchantId"],
    },
  },
  {
    name: "compare_products",
    description:
      "Compare multiple product IDs on real selling price, MRP, GST rate, and stock availability.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        productIds: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
        },
      },
      required: ["productIds"],
    },
  },
  {
    name: "calculate_distance",
    description: "Calculate Haversine distance in metres between two coordinates.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        fromLat: { type: Type.NUMBER },
        fromLng: { type: Type.NUMBER },
        toLat: { type: Type.NUMBER },
        toLng: { type: Type.NUMBER },
      },
      required: ["fromLat", "fromLng", "toLat", "toLng"],
    },
  },
  {
    name: "get_delivery_estimate",
    description:
      "Get merchant preparation time and distance-based delivery estimate (never fabricates fixed promises).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        merchantId: { type: Type.STRING },
        userLat: { type: Type.NUMBER },
        userLng: { type: Type.NUMBER },
      },
      required: ["merchantId", "userLat", "userLng"],
    },
  },
  {
    name: "get_business_details",
    description: "Fetch verified profile and operating details for a merchant.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        merchantId: { type: Type.STRING },
      },
      required: ["merchantId"],
    },
  },
  {
    name: "manage_shopping_list",
    description:
      "Add or remove an item in the user's conversational shopping list without placing an order or authorizing payment.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: { type: Type.STRING, enum: ["add", "remove", "list"] },
        itemName: { type: Type.STRING },
      },
      required: ["action"],
    },
  },
];

export async function executeZelvoAiTool(
  name: string,
  args: Record<string, unknown>
): Promise<unknown> {
  const supabase = await createSupabaseServerClient();

  switch (name) {
    case "search_nearby_businesses": {
      const { data, error } = await supabase.rpc("find_nearby_merchants", {
        p_lat: Number(args.lat),
        p_lng: Number(args.lng),
        p_radius_metres: Math.min(20000, Math.max(200, Number(args.radiusMetres ?? 3000))),
        p_category_slug: (args.categorySlug as string) ?? null,
      });
      if (error) return { error: "Unable to search nearby businesses" };
      return { businesses: data ?? [] };
    }

    case "search_restaurants": {
      const { data, error } = await supabase.rpc("find_nearby_merchants", {
        p_lat: Number(args.lat),
        p_lng: Number(args.lng),
        p_radius_metres: Math.min(20000, Math.max(200, Number(args.radiusMetres ?? 2500))),
        p_category_slug: "restaurants",
      });
      if (error) return { error: "Unable to search restaurants" };
      return { restaurants: data ?? [] };
    }

    case "search_products": {
      const rawQuery = String(args.query ?? "")
        .replace(/[%_]/g, "")
        .trim()
        .slice(0, 80);
      if (!rawQuery) return { products: [] };

      let query = supabase
        .from("products")
        .select(
          "id, name, is_veg, gst_rate_pct, merchant_id, product_variants(id, variant_name, selling_price_inr, mrp_inr)"
        )
        .ilike("name", `%${rawQuery}%`)
        .eq("is_active", true)
        .limit(15);

      if (args.vegOnly === true) {
        query = query.eq("is_veg", true);
      }

      const { data, error } = await query;
      if (error) return { error: "Unable to search products" };
      return { products: data ?? [] };
    }

    case "get_store_inventory": {
      const { data, error } = await supabase
        .from("inventory")
        .select(
          "variant_id, stock_qty, reserved_qty, product_variants(variant_name, selling_price_inr, products(name))"
        )
        .eq("merchant_id", String(args.merchantId));
      if (error) return { error: "Unable to fetch store inventory" };
      return { inventory: data ?? [] };
    }

    case "compare_products": {
      const ids = Array.isArray(args.productIds)
        ? args.productIds.map(String).slice(0, 10)
        : [];
      if (ids.length === 0) return { comparison: [] };
      const { data, error } = await supabase
        .from("products")
        .select(
          "id, name, gst_rate_pct, product_variants(id, variant_name, selling_price_inr, mrp_inr, inventory(stock_qty, reserved_qty))"
        )
        .in("id", ids);
      if (error) return { error: "Unable to compare products" };
      return { comparison: data ?? [] };
    }

    case "calculate_distance": {
      const metres = calculateHaversineMetres(
        { lat: Number(args.fromLat), lng: Number(args.fromLng) },
        { lat: Number(args.toLat), lng: Number(args.toLng) }
      );
      return { distanceMetres: Math.round(metres) };
    }

    case "get_delivery_estimate": {
      const { data: merchant } = await supabase
        .from("merchants")
        .select("id, business_name, avg_prep_minutes, is_delivery_enabled")
        .eq("id", String(args.merchantId))
        .maybeSingle();

      if (!merchant) return { error: "Merchant not found" };
      return {
        merchantName: merchant.business_name,
        prepMinutes: merchant.avg_prep_minutes,
        deliveryEnabled: merchant.is_delivery_enabled,
      };
    }

    case "get_business_details": {
      const { data, error } = await supabase
        .from("merchants")
        .select("id, business_name, slug, description, avg_prep_minutes, min_order_inr, is_delivery_enabled, is_pickup_enabled, business_locations(address_line1, neighbourhood, city, pin_code, operating_hours)")
        .eq("id", String(args.merchantId))
        .eq("status", "verified")
        .maybeSingle();
      if (error) return { error: "Unable to fetch business details" };
      return { business: data };
    }

    case "manage_shopping_list": {
      return {
        status: "noted_in_session",
        action: args.action,
        itemName: args.itemName ?? null,
        requiresUserConfirmationForCheckout: true,
      };
    }

    default:
      return { error: `Unknown tool: ${name}` };
  }
}

export const executeNearlyAiTool = executeZelvoAiTool;
