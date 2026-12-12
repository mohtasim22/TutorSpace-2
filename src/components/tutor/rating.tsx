// A tutor's star rating: "★ 4.6 (12 reviews)", or "No reviews yet".
export function Rating({ avg, count }: { avg: number | null; count: number }) {
  if (count === 0 || avg === null) return <span className="text-sm text-faint">No reviews yet</span>;
  return (
    <span className="text-sm font-semibold tabular-nums">
      <span aria-hidden className="text-primary">
        ★{" "}
      </span>
      {avg.toFixed(1)}
      <span className="sr-only"> out of 5</span>{" "}
      <span className="font-normal text-muted-foreground">
        ({count} {count === 1 ? "review" : "reviews"})
      </span>
    </span>
  );
}
