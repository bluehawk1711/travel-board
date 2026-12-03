import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AdminPlacesCatalog } from "@/components/admin-places-catalog";
import { catalogSections } from "@/lib/catalog";

export const metadata = {
  title: "Places administration",
  robots: { index: false, follow: false },
};

export default function CatalogAdminPage({
  params,
}: PageProps<"/admin/places-catalog/[resource]">) {
  return (
    <Suspense
      fallback={
        <p role="status" className="mx-auto px-4 py-12 text-sm">
          Loading catalog…
        </p>
      }
    >
      <CatalogAdminSection params={params} />
    </Suspense>
  );
}

async function CatalogAdminSection({
  params,
}: {
  params: Promise<{ resource: string }>;
}) {
  const { resource } = await params;
  if (!Object.hasOwn(catalogSections, resource)) notFound();
  return (
    <AdminPlacesCatalog
      key={resource}
      section={resource as keyof typeof catalogSections}
    />
  );
}
