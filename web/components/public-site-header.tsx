"use client";

import { usePathname } from "next/navigation";
import { SiteHeader } from "@/components/site-header";

export function PublicSiteHeader() {
  const pathname = usePathname();
  if (pathname === "/admin" || pathname?.startsWith("/admin/")) return null;
  return <SiteHeader />;
}
