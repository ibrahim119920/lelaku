"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

import Icon, { type IconName } from "@/components/ui/icon";

const ITEMS: { href: string; label: string; icon: IconName }[] = [
  { href: "/", label: "Beranda", icon: "home" },
  { href: "/trips", label: "Cari", icon: "search" },
  { href: "/requests", label: "Perjalananku", icon: "trips" },
  { href: "/profile", label: "Profil", icon: "person" },
];

const HIDE_NAV_ON: RegExp[] = [
  /^\/trips(\/|$)/, 
  /^\/vehicles\/.+/,
  /^\/profile\/verification/,
  /^\/chat\//,
];

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/profile" && pathname.startsWith("/vehicles")) return true; // Kendaraanku ada di bawah Profil
  return pathname === href || pathname.startsWith(`${href}/`);
}

export default function BottomNav() {
  const pathname = usePathname();

  if (HIDE_NAV_ON.some((rule) => rule.test(pathname))) {
    return null;
  }

  return (
    <nav className="bottom-nav" aria-label="Navigasi utama">
      {ITEMS.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          aria-current={isActive(pathname, item.href) ? "page" : undefined}
        >
          <span className="nav-icon">
            <Icon name={item.icon} />
          </span>
          {item.label}
        </Link>
      ))}
    </nav>
  );
}