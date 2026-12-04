import { Badge } from "@/components/ui/badge";
import type { TutorStatus } from "@/generated/prisma/enums";

// The tutor's approval status, said plainly. Used on the tutor home and profile pages.
export function TutorStatusCard({ status, reviewNote }: { status: TutorStatus | null; reviewNote?: string | null }) {
  if (status === null) {
    return (
      <div className="flex flex-col gap-1 rounded-xl bg-card p-5">
        <span className="font-bold">Start with your profile</span>
        <span className="text-muted-foreground">
          Students see it before they book. An admin checks it, then you can create classes.
        </span>
      </div>
    );
  }
  if (status === "PENDING") {
    return (
      <div className="flex flex-col gap-2 rounded-xl bg-card p-5">
        <Badge variant="warning" className="self-start">Waiting for approval</Badge>
        <span className="text-muted-foreground">
          An admin checks new profiles. You can create classes once yours is approved.
        </span>
      </div>
    );
  }
  if (status === "REJECTED") {
    return (
      <div className="flex flex-col gap-2 rounded-xl bg-card p-5">
        <Badge variant="destructive" className="self-start">Not approved</Badge>
        {reviewNote && <span>{reviewNote}</span>}
        <span className="text-muted-foreground">Fix your profile and save it to send it for review again.</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col gap-2 rounded-xl bg-card p-5">
      <Badge variant="success" className="self-start">Approved</Badge>
      <span className="text-muted-foreground">Your profile is public and you can create classes.</span>
    </div>
  );
}