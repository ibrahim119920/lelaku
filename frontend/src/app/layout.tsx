import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Roboto } from "next/font/google";
import RegisterServiceWorker from "@/components/ui/register-service-worker";

const roboto = Roboto({
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  variable: "--font-sans",
  display: "swap",
});

import "./globals.css";

export const metadata: Metadata = {
  title: "Lelaku",
  description: "Temukan teman seperjalanan dan rencanakan perjalanan bersama.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="id" className={roboto.variable}>
      <body><RegisterServiceWorker />{children}</body>
    </html>
  );
}
