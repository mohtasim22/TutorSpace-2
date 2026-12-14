import { Badge } from "@/components/ui/badge";

// Seats left in a class: "Full", "1 seat left" (hurry) or "3 seats left".
export function SeatsBadge({ left }: { left: number }) {
  if (left <= 0) return <Badge variant="destructive">Full</Badge>;
  if (left === 1) return <Badge variant="warning">1 seat left</Badge>;
  return <Badge variant="success">{left} seats left</Badge>;
}
