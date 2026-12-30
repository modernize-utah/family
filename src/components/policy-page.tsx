import Link from "next/link";
import { BrandLogo } from "@/components/brand-logo";

export function PolicyPage({
  title,
  updated,
  children,
}: {
  title: string;
  updated: string;
  children: React.ReactNode;
}) {
  return (
    <main id="main" className="mx-auto flex w-full max-w-3xl flex-1 flex-col gap-8 px-4 py-12 md:px-6">
      <div className="flex flex-col gap-4">
        <BrandLogo href="/" size={56} withWordmark className="w-fit" />
        <div>
          <p className="text-sm text-muted-foreground">Family is Life · familyis.life</p>
          <h1 className="text-3xl font-semibold tracking-tight">{title}</h1>
          <p className="mt-2 text-sm text-muted-foreground">Last updated {updated}</p>
        </div>
      </div>
      <article className="flex flex-col gap-6 text-sm leading-6 text-foreground [&_h2]:text-lg [&_h2]:font-semibold [&_h3]:mt-2 [&_h3]:text-base [&_h3]:font-semibold [&_strong]:font-semibold [&_strong]:text-foreground [&_p]:text-muted-foreground [&_ul]:list-disc [&_ul]:space-y-1 [&_ul]:pl-5 [&_ul]:text-muted-foreground">
        {children}
      </article>
      <nav className="flex flex-wrap gap-4 text-sm">
        <Link href="/" className="text-primary underline-offset-4 hover:underline">
          Home
        </Link>
        <Link href="/privacy" className="text-primary underline-offset-4 hover:underline">
          Privacy policy
        </Link>
        <Link href="/terms" className="text-primary underline-offset-4 hover:underline">
          Terms of service
        </Link>
      </nav>
    </main>
  );
}
