import Image from "next/image";
import Link from "next/link";
import {
  HiOutlineAcademicCap,
  HiOutlineArrowPath,
  HiOutlineCalendarDays,
  HiOutlineChatBubbleLeftRight,
  HiOutlineCheckCircle,
  HiOutlineClipboardDocumentList,
  HiOutlineFaceSmile,
  HiOutlineHome,
  HiOutlineShieldCheck,
  HiOutlineUser,
  HiOutlineUsers,
} from "react-icons/hi2";
import { Button } from "@/components/ui/button";
import { signInChildWithMuAuth, signInWithMuAuth } from "@/server/auth/actions";

const features = [
  {
    title: "One family home",
    description: "See members, relationships, and the people who belong together in a shared household.",
    icon: HiOutlineUsers,
    tone: "navy" as const,
  },
  {
    title: "Messages",
    description: "Talk with your family in a private conversation space that stays inside the home.",
    icon: HiOutlineChatBubbleLeftRight,
    tone: "coral" as const,
  },
  {
    title: "Calendar",
    description: "Keep family plans, school days, and everyday events on one calendar everyone can follow.",
    icon: HiOutlineCalendarDays,
    tone: "gold" as const,
  },
  {
    title: "Lists",
    description: "Share groceries and household lists so the next person can pick up where you left off.",
    icon: HiOutlineClipboardDocumentList,
    tone: "navy" as const,
  },
  {
    title: "Responsibilities and turns",
    description: "Assign chores, rotate duties, and send reminders when it is someone’s turn.",
    icon: HiOutlineCheckCircle,
    tone: "coral" as const,
  },
  {
    title: "School",
    description: "Students see their own due work. Parents can follow along without mixing siblings’ items.",
    icon: HiOutlineAcademicCap,
    tone: "gold" as const,
  },
  {
    title: "Profiles",
    description: "Each person has a profile. Private details stay private until the right person unlocks them.",
    icon: HiOutlineShieldCheck,
    tone: "navy" as const,
  },
  {
    title: "A rhythm for the week",
    description: "Turns, reminders, and shared plans help the household move through the week together.",
    icon: HiOutlineArrowPath,
    tone: "coral" as const,
  },
];

const toneClass = {
  navy: "bg-brand-navy text-white",
  coral: "bg-brand-coral text-white",
  gold: "bg-brand-gold text-brand-navy",
};

export function LandingHome({ signInConfigured }: { signInConfigured: boolean }) {
  return (
    <div className="flex min-h-full flex-1 flex-col bg-brand-cream text-brand-navy">
      <header className="sticky top-0 z-20 border-b border-brand-navy/10 bg-brand-cream/90 backdrop-blur-md">
        <div className="mx-auto flex w-full max-w-6xl items-center justify-between gap-4 px-4 py-3 md:px-6">
          <Link href="/" className="flex min-w-0 items-center" aria-label="Family is Life home">
            <Image
              src="/icons/fil-logo.png"
              alt="Family is Life"
              width={2000}
              height={667}
              preload
              className="h-10 w-auto md:h-12"
            />
          </Link>
          <nav aria-label="Sign in" className="flex items-center gap-2">
            <Button asChild variant="outline">
              <Link href="/games/join">Join a game</Link>
            </Button>
            <SignInIconButton
              kind="parent"
              configured={signInConfigured}
              label="Parent Sign-in"
              icon={HiOutlineUser}
            />
            <SignInIconButton
              kind="child"
              configured={signInConfigured}
              label="Child Sign-in"
              icon={HiOutlineFaceSmile}
            />
          </nav>
        </div>
      </header>

      <main id="main" className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-16 px-4 py-12 md:gap-20 md:px-6 md:py-16">
        <section className="grid items-center gap-10 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,0.9fr)]">
          <div className="flex flex-col gap-6">
            <p className="text-sm font-semibold tracking-[0.18em] text-brand-coral uppercase">familyis.life</p>
            <h1 className="max-w-xl text-4xl leading-tight font-semibold tracking-tight text-balance md:text-5xl">
              A private home for the people you love.
            </h1>
            <p className="max-w-xl text-lg leading-8 text-brand-navy/80 md:text-xl md:leading-9">
              Family is Life keeps the household together. Plan the week, share the work, follow school, and talk with
              one another in one calm place.
            </p>
            <p className="max-w-xl text-base leading-7 text-brand-navy/70">
              Parents sign in to set up the family. Children sign in with their own account. Use the icons in the top
              right to begin.
            </p>
          </div>
          <div className="relative mx-auto flex w-full max-w-md items-center justify-center">
            <div className="absolute inset-6 rounded-full bg-brand-gold/20 blur-2xl" aria-hidden />
            <div className="absolute top-8 right-4 size-24 rounded-full bg-brand-coral/15 blur-xl" aria-hidden />
            <Image
              src="/icons/icon-logo.png"
              alt=""
              width={1100}
              height={1000}
              preload
              className="relative h-auto w-64 drop-shadow-sm md:w-80"
            />
          </div>
        </section>

        <section aria-labelledby="what-family-can-do" className="flex flex-col gap-8">
          <div className="flex max-w-2xl flex-col gap-3">
            <div className="flex items-center gap-3">
              <span className="flex size-10 items-center justify-center rounded-full bg-brand-navy text-white">
                <HiOutlineHome className="size-5" aria-hidden />
              </span>
              <h2 id="what-family-can-do" className="text-3xl font-semibold tracking-tight">
                What Family is Life can do
              </h2>
            </div>
            <p className="text-lg leading-8 text-brand-navy/75">
              The workspace is built for everyday family life: people, plans, school, and the work that keeps a home
              running.
            </p>
          </div>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {features.map((feature) => (
              <li
                key={feature.title}
                className="flex flex-col gap-4 rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand-navy/10"
              >
                <span className={`flex size-11 items-center justify-center rounded-xl ${toneClass[feature.tone]}`}>
                  <feature.icon className="size-6" aria-hidden />
                </span>
                <div className="flex flex-col gap-2">
                  <h3 className="text-xl font-semibold tracking-tight">{feature.title}</h3>
                  <p className="text-base leading-7 text-brand-navy/75">{feature.description}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>

        <section className="rounded-3xl bg-brand-navy px-6 py-10 text-brand-cream md:px-10">
          <div className="flex flex-col gap-6 md:flex-row md:items-center md:justify-between">
            <div className="flex max-w-2xl flex-col gap-3">
              <h2 className="text-3xl font-semibold tracking-tight">Come in as a parent or as a child</h2>
              <p className="text-lg leading-8 text-brand-cream/80">
                Parent Sign-in opens the household for grown-ups. Child Sign-in is for a child’s own account. Both
                buttons sit in the top right as icons.
              </p>
            </div>
            <div className="flex items-center gap-3">
              <span className="flex size-12 items-center justify-center rounded-full bg-white text-brand-navy">
                <HiOutlineUser className="size-6" aria-hidden />
              </span>
              <span className="flex size-12 items-center justify-center rounded-full bg-brand-gold text-brand-navy">
                <HiOutlineFaceSmile className="size-6" aria-hidden />
              </span>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-brand-navy/10">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-6 text-sm text-brand-navy/70 md:flex-row md:items-center md:justify-between md:px-6">
          <p>Family is Life · familyis.life</p>
          <nav className="flex flex-wrap gap-4">
            <Link href="/privacy" className="underline-offset-4 hover:underline">
              Privacy policy
            </Link>
            <Link href="/terms" className="underline-offset-4 hover:underline">
              Terms of service
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}

function SignInIconButton({
  kind,
  configured,
  label,
  icon: Icon,
}: {
  kind: "parent" | "child";
  configured: boolean;
  label: string;
  icon: typeof HiOutlineUser;
}) {
  const className =
    kind === "parent"
      ? "size-11 rounded-full bg-brand-navy text-white hover:bg-brand-navy/90"
      : "size-11 rounded-full bg-brand-gold text-brand-navy hover:bg-brand-gold/90";

  const button = (
    <Button type={configured ? "submit" : "button"} size="icon-lg" className={className} aria-label={label} title={label}>
      <Icon className="size-5" aria-hidden />
    </Button>
  );

  return (
    <span className="group relative">
      {configured ? (
        <form action={kind === "parent" ? signInWithMuAuth : signInChildWithMuAuth}>
          <input type="hidden" name="redirectTo" value="/home" />
          {button}
        </form>
      ) : (
        <Button asChild size="icon-lg" className={className}>
          <Link href="/sign-in" aria-label={label} title={label}>
            <Icon className="size-5" aria-hidden />
          </Link>
        </Button>
      )}
      <span className="pointer-events-none absolute top-full right-0 z-10 mt-2 hidden rounded-md bg-brand-navy px-2 py-1 text-xs whitespace-nowrap text-white shadow-sm group-hover:block group-focus-within:block">
        {label}
      </span>
    </span>
  );
}
