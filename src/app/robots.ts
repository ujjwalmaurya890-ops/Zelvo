import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const baseUrl = process.env.NEXT_PUBLIC_APP_URL || "https://zelvo.in";

  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/stores/"],
      disallow: [
        "/api/",
        "/admin/",
        "/merchant/",
        "/delivery/",
        "/checkout/",
        "/account/",
      ],
    },
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
