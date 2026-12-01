import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ZELVO — Your world. Within reach.",
    short_name: "ZELVO",
    description:
      "AI-powered hyperlocal commerce and location discovery platform.",
    start_url: "/",
    display: "standalone",
    background_color: "#10131C",
    theme_color: "#5795FF",
    icons: [
      {
        src: "/icon",
        sizes: "64x64",
        type: "image/png",
      },
    ],
  };
}
