import type { Metadata } from "next";
import { PrivatePresentation } from "@/components/travel-workspace/private-presentation";

export const metadata: Metadata = { title: "Trip presentation", robots: { index: false, follow: false } };

export default async function PresentationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <PrivatePresentation id={id} />;
}
