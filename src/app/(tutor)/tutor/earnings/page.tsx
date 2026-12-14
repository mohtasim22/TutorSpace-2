import type { Metadata } from "next";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { formatBdt } from "@/lib/money";
import { requireRole } from "@/server/auth/session";
import { myEarnings } from "@/server/tutors/earnings";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Earnings · TutorSpace" };

function Tile({ label, value, note }: { label: string; value: string; note: string }) {
  return (
    <div className="flex flex-col gap-1 rounded-xl bg-card p-5">
      <span className="text-sm font-semibold text-muted-foreground">{label}</span>
      <span className="font-heading text-3xl font-extrabold tabular-nums">{value}</span>
      <span className="text-sm text-faint">{note}</span>
    </div>
  );
}

// What students have paid for this tutor's classes, from the payment records themselves.
export default async function EarningsPage() {
  await requireRole("TUTOR");
  const earnings = await myEarnings(await pageNow());

  return (
    <>
      <div className="flex flex-col gap-2">
        <h1 className="text-4xl font-extrabold tracking-tight">Earnings</h1>
        <p className="text-muted-foreground">
          What students have paid for your classes through SSLCommerz, in taka.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Tile label="Earned" value={formatBdt(earnings.kept)} note={`${earnings.payments} ${earnings.payments === 1 ? "payment" : "payments"} in all`} />
        <Tile label="From classes held" value={formatBdt(earnings.keptHeld)} note="The class has taken place" />
        <Tile label="From classes to come" value={formatBdt(earnings.keptUpcoming)} note="A student may still cancel" />
        <Tile label="Refunded" value={formatBdt(earnings.refunded)} note="Returned, or on its way back" />
      </div>

      <section aria-labelledby="months" className="flex flex-col gap-3">
        <h2 id="months" className="font-heading text-2xl font-bold">
          By month
        </h2>
        {earnings.months.length === 0 ? (
          <p className="rounded-xl bg-card p-5 text-muted-foreground">No payments yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl bg-card">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Month</TableHead>
                  <TableHead className="text-right">Payments</TableHead>
                  <TableHead className="text-right">Earned</TableHead>
                  <TableHead className="text-right">Refunded</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {earnings.months.map((m) => (
                  <TableRow key={m.key}>
                    <TableCell className="font-semibold">{m.label}</TableCell>
                    <TableCell className="text-right tabular-nums">{m.payments}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatBdt(m.kept)}</TableCell>
                    <TableCell className="text-right tabular-nums text-muted-foreground">{formatBdt(m.refunded)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </section>

      <p className="rounded-xl bg-band p-5 text-sm text-muted-foreground">
        Payments are made in the SSLCommerz sandbox for this project. Paying tutors out (to a bank or bKash account) is
        future work, so this page shows what was paid, not what was sent to you.
      </p>
    </>
  );
}
