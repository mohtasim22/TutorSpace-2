// After a cancel, the page says what happened (the cancel action adds ?cancelled=…).
const CANCEL_NOTES: Record<string, string> = {
  none: "Booking cancelled.",
  processing: "Booking cancelled. SSLCommerz is returning the money in full.",
  review: "Booking cancelled. An admin is checking the refund with SSLCommerz.",
};

export function CancelNote({ value }: { value: string | string[] | undefined }) {
  if (typeof value !== "string" || !Object.hasOwn(CANCEL_NOTES, value)) return null;
  return (
    <p role="status" className="font-semibold text-success">
      {CANCEL_NOTES[value]}
    </p>
  );
}
