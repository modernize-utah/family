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
        src="/logo.png"
        alt={withWordmark ? "" : "Family"}
        width={size}
        height={size}
        preload={preload}
        className="shrink-0"
      />
      {withWordmark ? <span className="font-semibold tracking-tight">Family</span> : null}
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
