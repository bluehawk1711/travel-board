import type { Metadata } from "next";
import { GroupDetails } from "@/components/group-details";

export const metadata: Metadata = {
  title: "Group details",
  robots: { index: false, follow: false },
};

export default async function GroupDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  return <GroupDetails id={id} />;
}
