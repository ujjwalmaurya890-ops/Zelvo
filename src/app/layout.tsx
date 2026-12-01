import type { Metadata } from "next";
import { Inter, JetBrains_Mono, Plus_Jakarta_Sans } from "next/font/google";
import { ThemeProvider } from "@/components/providers/theme-provider";
import { LocaleProvider } from "@/components/providers/locale-provider";
import { CartProvider } from "@/components/cart/cart-provider";
import { CartDrawer } from "@/components/cart/cart-drawer";
import "./globals.css";

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-display",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "ZELVO — Your world. Within reach.",
    template: "%s | ZELVO",
  },
  description:
    "ZELVO is an AI-powered hyperlocal commerce and location discovery platform launching in Jaipur, Rajasthan. Discover verified stores, restaurants, cafes, and daily essentials.",
  openGraph: {
    title: "ZELVO — Your world. Within reach.",
    description:
      "Discover verified local stores, restaurants, and services around you with ZELVO.",
    type: "website",
    locale: "en_IN",
    siteName: "ZELVO",
  },
  manifest: "/manifest.webmanifest",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${inter.variable} ${plusJakarta.variable} ${jetbrainsMono.variable} dark`}
      suppressHydrationWarning
    >
      <body className="min-h-screen antialiased selection:bg-[#5795FF]/30">
        <ThemeProvider>
          <LocaleProvider>
            <CartProvider>
              {children}
              <CartDrawer />
            </CartProvider>
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
