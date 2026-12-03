import type { Metadata } from "next";
import { AdminBoardTaxonomy } from "@/components/admin-board-taxonomy";

export const metadata: Metadata = {
  title: "Trip taxonomy",
  robots: { index: false, follow: false },
};

export default function BoardTaxonomyAdminPage() {
  return <AdminBoardTaxonomy />;
}
