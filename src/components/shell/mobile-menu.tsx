"use client";

import { useEffect, useId, useState } from "react";
import { usePathname } from "next/navigation";
import { Menu, X } from "lucide-react";
import type { NavItem } from "@/components/shell/nav";
import { NavLink } from "@/components/shell/nav-link";
import { SignOutButton } from "@/components/auth/sign-out-button";

// On a phone the header has no room for every link, so they sit behind "Menu". The panel
// closes by itself when a link opens another page.
export function MobileMenu({ nav, name }: { nav: NavItem[]; name: string }) {
  const [open, setOpen] = useState(false);
  const pathname = usePathname();
  const panelId = useId();
  // eslint-disable-next-line react-hooks/set-state-in-effect -- close the panel after navigating
  useEffect(() => setOpen(false), [pathname]);

  return (
    <>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen(!open)}
        className="inline-flex min-h-11 items-center gap-2 rounded-md px-3 font-semibold text-foreground hover:bg-raised"
      >
        {open ? <X aria-hidden className="size-5" /> : <Menu aria-hidden className="size-5" />}
        Menu
      </button>
      {open && (
        <div id={panelId} className="flex w-full flex-col gap-1 border-t border-border pt-3 pb-1">
          <nav aria-label="Main" className="flex flex-col">
            {nav.map((item, i) => (
              <NavLink key={item.href} href={item.href} exact={i === 0}>
                {item.label}
              </NavLink>
            ))}
          </nav>
          <div className="mt-2 flex items-center justify-between gap-3">
            <span className="truncate text-sm text-muted-foreground">Signed in as {name}</span>
            <SignOutButton />
          </div>
        </div>
      )}
    </>
  );
}
