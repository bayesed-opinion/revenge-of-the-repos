import type { Metadata, Viewport } from "next";
import { Barlow_Condensed, Dela_Gothic_One } from "next/font/google";
import type { ReactNode } from "react";
import { NAME, PITCH, siteUrl } from "@/lib/site";
import "./globals.css";

const big = Dela_Gothic_One({ subsets: ["latin"], weight: "400", variable: "--big" });
const ui = Barlow_Condensed({ subsets: ["latin"], weight: ["500", "700"], variable: "--ui" });

export const metadata: Metadata = {
  metadataBase: new URL(siteUrl),
  title: NAME,
  description: PITCH,
};
export const viewport: Viewport = { themeColor: "#170a1c", colorScheme: "dark", width: "device-width", initialScale: 1 };

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`${big.variable} ${ui.variable}`}>
      <body>{children}</body>
    </html>
  );
}
