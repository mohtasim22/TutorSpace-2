import Link from "next/link";
import { Logo } from "@/components/logo";

const COLUMNS = [
  {
    title: "Learn",
    links: [
      { href: "/tutors", label: "Find a tutor" },
      { href: "/classes", label: "Browse classes" },
      { href: "/sign-up", label: "Create an account" },
    ],
  },
  {
    title: "TutorSpace",
    links: [
      { href: "/about", label: "About" },
      { href: "/sign-up?role=TUTOR", label: "Teach on TutorSpace" },
      { href: "/sign-in", label: "Sign in" },
    ],
  },
];

// The bottom of every public page.
export function SiteFooter() {
  return (
    <footer className="mt-auto bg-band">
      <div className="mx-auto flex w-full max-w-6xl flex-wrap justify-between gap-10 px-4 py-12 sm:px-10">
        <div className="flex max-w-sm flex-col gap-3">
          <Logo />
          <p className="text-muted-foreground">
            Live online classes with Bangladeshi tutors: video and a shared whiteboard on one screen.
          </p>
        </div>
        <div className="flex flex-wrap gap-12">
          {COLUMNS.map((column) => (
            <nav key={column.title} aria-label={column.title} className="flex flex-col gap-1">
              <span className="mb-1 text-sm font-bold tracking-wide text-primary uppercase">{column.title}</span>
              {column.links.map((link) => (
                <Link
                  key={link.href}
                  href={link.href}
                  className="inline-flex min-h-11 items-center text-muted-foreground hover:text-foreground"
                >
                  {link.label}
                </Link>
              ))}
            </nav>
          ))}
        </div>
      </div>
      <div className="border-t border-dashed border-border">
        <p className="mx-auto w-full max-w-6xl px-4 py-5 text-sm text-faint sm:px-10">
          Times are shown in Bangladesh time. Payments by SSLCommerz: card, bKash, Nagad or Rocket.
          <br />
          Demo site for a thesis project. Tutors and classes are examples.
        </p>
      </div>
    </footer>
  );
}
