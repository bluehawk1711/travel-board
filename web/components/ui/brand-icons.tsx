import { forwardRef, useId } from "react";
import type { LucideProps } from "lucide-react";

function brandIcon(name: string, file: string, filledFile?: string) {
  const Icon = forwardRef<SVGSVGElement, LucideProps>(
    ({ size = 24, color = "currentColor", absoluteStrokeWidth: _absoluteStrokeWidth, ...props }, ref) => {
      const mask = useId();
      const isFilled = (props.fill != null && props.fill !== "none") || /(^|\s)fill-(?!none\b)/.test(props.className ?? "");
      const artwork = isFilled && filledFile ? filledFile : file;
      const url = `/icons/${artwork.split("/").map(encodeURIComponent).join("/")}`;
      return (
        <svg ref={ref} width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
          <mask id={mask} style={{ maskType: "alpha" }}>
            <image href={url} width="24" height="24" />
          </mask>
          <rect width="24" height="24" fill={color} mask={`url(#${mask})`} />
        </svg>
      );
    },
  );
  Icon.displayName = name;
  return Icon;
}

export const Home = brandIcon("Home", "home_24dp_1F1F1F_FILL0_wght400_GRAD0_opsz24.svg");
export const Search = brandIcon("Search", "search_24dp_1F1F1F_FILL0_wght400_GRAD0_opsz24.svg");
export const Heart = brandIcon("Heart", "heart line.svg", "heart fill.svg");
export const Bookmark = brandIcon("Bookmark", "andrsrxn--bookmark.svg", "andrsrxn--bookmark-filled.svg");
export const Bell = brandIcon("Bell", "mingcute--notification-line.svg");
export const MapPin = brandIcon("MapPin", "boxicons--location-filled.svg");
export const SlidersHorizontal = brandIcon("SlidersHorizontal", "solar--tuning-2-linear.svg");
export const ArrowUpRight = brandIcon("ArrowUpRight", "akar-icons--arrow-up-right.svg");
export const Plus = brandIcon("Plus", "akar-icons--plus.svg");
export const Share2 = brandIcon("Share2", "codicon--share.svg");
export const MessageCircle = brandIcon("MessageCircle", "akar-icons--comment.svg");
export const Compass = brandIcon("Compass", "material-symbols-light--explore-outline-rounded.svg");
export const LayoutGrid = brandIcon("LayoutGrid", "board icon.svg");
export const MessageSquare = brandIcon("MessageSquare", "mingcute--message-1-line.svg");
