import { NextResponse, type NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";

function applySecurityHeaders(res: NextResponse) {
  res.headers.set("X-Frame-Options", "DENY");
  res.headers.set("X-Content-Type-Options", "nosniff");
  res.headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
  res.headers.set(
    "Permissions-Policy",
    "geolocation=(self), microphone=(self)"
  );
  return res;
}

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

  if (supabaseUrl && supabaseAnonKey) {
    const supabase = createServerClient(supabaseUrl, supabaseAnonKey, {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) =>
            request.cookies.set(name, value)
          );
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) =>
            response.cookies.set(name, value, options)
          );
        },
      },
    });

    const {
      data: { user },
    } = await supabase.auth.getUser();

    const pathname = request.nextUrl.pathname;
    const protectedPrefixes = [
      "/merchant",
      "/delivery",
      "/admin",
      "/checkout",
      "/orders",
    ];
    const isProtected = protectedPrefixes.some((prefix) =>
      pathname.startsWith(prefix)
    );

    if (isProtected && !user) {
      const loginUrl = new URL("/login", request.url);
      loginUrl.searchParams.set("redirect", pathname);
      return applySecurityHeaders(NextResponse.redirect(loginUrl));
    }

    if (user) {
      // Prevent authenticated users from lingering on /login
      if (pathname === "/login") {
        const nextParam = request.nextUrl.searchParams.get("redirect");
        const safeNext =
          nextParam && nextParam.startsWith("/") && !nextParam.startsWith("//")
            ? nextParam
            : "/";
        return applySecurityHeaders(
          NextResponse.redirect(new URL(safeNext, request.url))
        );
      }

      // Role-based route protection (redirect unauthorized users to "/" to avoid loops)
      if (pathname.startsWith("/admin")) {
        const { data: isAdmin } = await supabase.rpc("has_app_role", {
          p_role: "super_admin",
        });
        if (!isAdmin) {
          return applySecurityHeaders(
            NextResponse.redirect(new URL("/", request.url))
          );
        }
      } else if (pathname.startsWith("/merchant")) {
        const [{ data: isMerchant }, { data: isAdmin }] = await Promise.all([
          supabase.rpc("has_app_role", { p_role: "merchant" }),
          supabase.rpc("has_app_role", { p_role: "super_admin" }),
        ]);
        if (!isMerchant && !isAdmin) {
          return applySecurityHeaders(
            NextResponse.redirect(new URL("/", request.url))
          );
        }
      } else if (pathname.startsWith("/delivery")) {
        const [{ data: isPartner }, { data: isAdmin }] = await Promise.all([
          supabase.rpc("has_app_role", { p_role: "delivery_partner" }),
          supabase.rpc("has_app_role", { p_role: "super_admin" }),
        ]);
        if (!isPartner && !isAdmin) {
          return applySecurityHeaders(
            NextResponse.redirect(new URL("/", request.url))
          );
        }
      }
    }
  }

  return applySecurityHeaders(response);
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
  ],
};
