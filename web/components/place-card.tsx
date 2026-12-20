import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, MapPin } from "@/components/ui/brand-icons";
import { Card, CardContent } from "@/components/ui/card";
import { isLocalCatalogPhoto, type CatalogPlace } from "@/lib/catalog";

export function PlaceCard({
  place,
  action,
  href,
}: {
  place: CatalogPlace;
  /** Optional control rendered above the whole-card link overlay. */
  action?: ReactNode;
  /** Overrides the default `/places/:id` detail link. */
  href?: string;
}) {
  return (
    <Card className="group relative gap-0 overflow-hidden rounded-2xl p-0 shadow-none">
      <div className="relative aspect-[4/3] overflow-hidden bg-muted">
        {place.primaryImageUrl ? (
          <Image
            src={place.primaryImageUrl}
            unoptimized={isLocalCatalogPhoto(place.primaryImageUrl)}
            alt=""
            fill
            sizes="(min-width: 1024px) 32vw, (min-width: 640px) 50vw, 100vw"
            className="object-cover object-[center_30%] transition-transform duration-300 group-hover:scale-[1.025] motion-reduce:transition-none"
          />
        ) : (
          <MapPin
            aria-hidden
            className="absolute inset-0 m-auto size-8 text-muted-foreground"
          />
        )}
      </div>
      {action && <div className="absolute right-3 top-3 z-10">{action}</div>}
      <CardContent className="flex items-center justify-between gap-3 p-4">
        <div className="min-w-0 space-y-1">
          <h2 className="text-base font-bold tracking-tight">
            <Link
              href={href ?? `/places/${place.id}`}
              className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-inset focus-visible:after:ring-ring"
            >
              {place.name}
            </Link>
          </h2>
          <p className="text-sm text-muted-foreground">
            {place.city.name}, {place.country.name}
          </p>
        </div>
        <ArrowUpRight
          aria-hidden
          className="size-4 shrink-0 text-muted-foreground"
        />
      </CardContent>
    </Card>
  );
}
