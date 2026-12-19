import { cn } from "@ksiega/ui/lib/utils";
import { encode } from "uqr";

const QUIET_ZONE_MODULES = 4;

export const KsefQrCode = ({
  link,
  className,
}: {
  readonly link: string;
  readonly className?: string;
}) => {
  const { size, data } = encode(link, { ecc: "M", border: QUIET_ZONE_MODULES });

  const modules = data
    .flatMap((row, y) =>
      row.flatMap((dark, x) => (dark ? [`M${String(x)} ${String(y)}h1v1h-1z`] : [])),
    )
    .join("");

  return (
    <svg
      role="img"
      aria-label="Kod QR, który prowadzi do tej faktury w KSeF"
      viewBox={`0 0 ${String(size)} ${String(size)}`}
      className={cn("[shape-rendering:crispEdges]", className)}
    >
      <rect width={size} height={size} fill="#ffffff" />
      <path d={modules} fill="#000000" />
    </svg>
  );
};
