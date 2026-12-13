import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

// A search box for an admin list (a plain GET form: the words go in the address, so a search
// can be bookmarked or shared with another admin).
export function SearchBox({ action, q, label, keep }: { action: string; q: string; label: string; keep?: Record<string, string> }) {
  return (
    <form action={action} method="get" role="search" className="flex w-full max-w-xl flex-wrap gap-2">
      {Object.entries(keep ?? {}).map(([name, value]) => (
        <input key={name} type="hidden" name={name} value={value} />
      ))}
      <label htmlFor="admin-q" className="sr-only">
        {label}
      </label>
      <Input id="admin-q" name="q" defaultValue={q} placeholder={label} className="min-w-0 flex-1" maxLength={100} />
      <Button type="submit" variant="secondary">
        Search
      </Button>
    </form>
  );
}

// Filter links above a list ("All", "Students", ...); the current one is marked.
export function FilterTabs({ label, tabs }: { label: string; tabs: { href: string; label: string; current: boolean }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.current ? "page" : undefined}
          className="inline-flex min-h-11 items-center rounded-md bg-card px-3.5 font-medium text-muted-foreground hover:text-foreground aria-[current=page]:bg-raised aria-[current=page]:font-bold aria-[current=page]:text-foreground"
        >
          {tab.label}
        </Link>
      ))}
    </nav>
  );
}
