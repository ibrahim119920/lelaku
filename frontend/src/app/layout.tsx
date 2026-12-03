import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Inter, Open_Sans } from "next/font/google";
import RegisterServiceWorker from "@/components/ui/register-service-worker";

const inter = Inter({
  subsets: ["latin"],
  weight: ["300", "400", "500", "600", "700"],
  variable: "--font-sans",
  display: "swap",
});

const openSans = Open_Sans({
  subsets: ["latin"],
  weight: ["800"],
  variable: "--font-display",
  display: "swap",
});

import "./globals.css";

export const metadata: Metadata = {
  title: "Lelaku",
  description: "Temukan teman seperjalanan dan rencanakan perjalanan bersama.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={`${inter.variable} ${openSans.variable}`}>
      <body><RegisterServiceWorker />{children}</body>
    </html>
  );
}
