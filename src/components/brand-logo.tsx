import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

type BrandLogoProps = {
  href?: string;
  size?: number;
  withWordmark?: boolean;
  preload?: boolean;
  className?: string;
};

export function BrandLogo({
  href = "/",
  size = 40,
  withWordmark = false,
  preload = false,
  className,
}: BrandLogoProps) {
  const content = (
    <>
      <Image
        src="/icons/icon-logo.png"
        alt={withWordmark ? "" : "Family"}
        width={1100}
        height={1000}
        preload={preload}
        className="shrink-0 object-contain"
        style={{ width: size, height: "auto" }}
      />
      {withWordmark ? <span className="font-semibold tracking-tight whitespace-nowrap">Family is Life</span> : null}
    </>
  );

  const classes = cn("inline-flex items-center gap-2 text-foreground", className);

  if (!href) {
    return <span className={classes}>{content}</span>;
  }

  return (
    <Link href={href} className={classes}>
      {content}
    </Link>
  );
}
