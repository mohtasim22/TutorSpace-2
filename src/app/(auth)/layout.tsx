import { Logo } from "@/components/logo";

// Shared frame for sign-in and sign-up: logo on top, one narrow column.
export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <main className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center gap-8 px-4 py-12">
      <Logo />
      {children}
    </main>
  );
}