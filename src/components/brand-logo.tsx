import Image from "next/image";
import Link from "next/link";
import { cn } from "@/lib/utils";

type BrandLogoProps = {
  href?: string;
  size?: number;
  withWordmark?: boolean;
  wordmarkImage?: boolean;
  preload?: boolean;
  className?: string;
};

export function BrandLogo({
  href = "/",
  size = 40,
  withWordmark = false,
  wordmarkImage = false,
  preload = false,
  className,
}: BrandLogoProps) {
  const content = wordmarkImage ? (
    <Image
      src="/icons/family-is-life-text.png"
      alt="Family is Life"
      width={2000}
      height={706}
      preload={preload}
      className="h-9 w-auto max-w-[11.5rem] object-contain object-left dark:rounded-md dark:bg-brand-cream dark:px-1.5 dark:py-1"
    />
  ) : (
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
