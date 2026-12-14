"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { Bookmark } from "@/components/ui/brand-icons";
import { useSignedIn } from "@/hooks/use-signed-in";
import { Button } from "@/components/ui/button";
import { queryKeys } from "@/lib/queries";
import {
  fetchSavedPlaceIds,
  savePlace,
  unsavePlace,
} from "@/lib/saved-places";

export function SavePlaceButton({
  placeId,
  variant = "outline",
  iconOnly = false,
  className,
}: {
  placeId: string;
  variant?: "outline" | "ghost";
  iconOnly?: boolean;
  className?: string;
}) {
  const signedIn = useSignedIn();
  const router = useRouter();
  const queryClient = useQueryClient();
  const ids = useQuery({
    queryKey: queryKeys.savedPlaceIds,
    queryFn: fetchSavedPlaceIds,
    enabled: signedIn,
  });
  const saved = ids.data?.placeIds.includes(placeId) ?? false;
  const toggle = useMutation({
    mutationFn: () => (saved ? unsavePlace(placeId) : savePlace(placeId)),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaceIds });
      void queryClient.invalidateQueries({ queryKey: queryKeys.savedPlaces });
    },
  });

  const onClick = () => {
    if (!signedIn) {
      router.push(`/login?next=${encodeURIComponent(`/places/${placeId}`)}`);
      return;
    }
    toggle.mutate();
  };

  return (
    <Button
      type="button"
      size={iconOnly ? "icon-sm" : "sm"}
      variant={variant}
      aria-label={saved ? "Remove from saved places" : "Save place"}
      aria-pressed={saved}
      title={saved ? "Remove from saved places" : "Save place"}
      disabled={toggle.isPending}
      className={className}
      onClick={onClick}
    >
      <Bookmark fill={saved ? "currentColor" : "none"} />
      {!iconOnly && (saved ? "Saved" : "Save place")}
    </Button>
  );
}
