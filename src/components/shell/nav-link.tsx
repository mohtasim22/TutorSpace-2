"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { cn } from "@/lib/utils";

// A header link that shows when it is the page you are on.
// exact: only this address counts (used for Home, so it is not lit on every page).
export function NavLink({ href, exact = false, children }: { href: string; exact?: boolean; children: React.ReactNode }) {
  const pathname = usePathname();
  const active = pathname === href || (!exact && pathname.startsWith(`${href}/`));
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "inline-flex min-h-11 items-center border-b-[3px] border-transparent px-3.5 font-medium text-muted-foreground hover:text-foreground",
        active && "border-primary font-bold text-foreground",
      )}
    >
      {children}
    </Link>
  );
}