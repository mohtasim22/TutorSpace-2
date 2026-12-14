"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { Menu, X } from "lucide-react";
import type { NavItem } from "@/components/shell/nav";

// The public header on a phone: the links and the account buttons sit behind "Menu".
// Plain links (public pages don't read the address on the server), and the panel closes
// when one is tapped.
export function PublicMenu({ nav, children }: { nav: NavItem[]; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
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
          <nav aria-label="Main" className="flex flex-col" onClick={() => setOpen(false)}>
            {nav.map((item) => (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex min-h-11 items-center px-3.5 font-medium text-muted-foreground hover:text-foreground"
              >
                {item.label}
              </Link>
            ))}
          </nav>
          <div className="mt-2 flex flex-wrap items-center gap-2" onClick={() => setOpen(false)}>
            {children}
          </div>
        </div>
      )}
    </>
  );
}
