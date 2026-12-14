import { PublicHeader } from "@/components/shell/public-header";
import { SiteFooter } from "@/components/shell/site-footer";

// Pages anyone can open, signed in or not: Find a tutor, Classes, About, a class's page.
// (The home page has its own wide sections, so it uses the same header and footer itself.)
export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <PublicHeader />
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-9 sm:px-10">{children}</main>
      <SiteFooter />
    </>
  );
}
