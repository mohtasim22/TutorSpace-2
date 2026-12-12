import { Badge } from "@/components/ui/badge";

type State = "to-do" | "overdue" | "handed-in" | "graded";

const BADGE: Record<State, { label: string; variant: "default" | "warning" | "secondary" | "success" }> = {
  "to-do": { label: "To do", variant: "default" },
  overdue: { label: "Overdue", variant: "warning" },
  "handed-in": { label: "Handed in", variant: "secondary" },
  graded: { label: "Graded", variant: "success" },
};

// Where a student's homework stands, as a small label.
export function HomeworkBadge({ state }: { state: State }) {
  const badge = BADGE[state];
  return <Badge variant={badge.variant}>{badge.label}</Badge>;
}
