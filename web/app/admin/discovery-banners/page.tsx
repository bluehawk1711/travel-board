import type { Metadata } from "next";
import { AdminDiscoveryBanners } from "@/components/admin-discovery-banners";

export const metadata: Metadata = {
  title: "Discovery banners",
  robots: { index: false, follow: false },
};

export default function DiscoveryBannersPage() {
  return <AdminDiscoveryBanners />;
}
