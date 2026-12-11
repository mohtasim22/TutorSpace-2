import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { LiveRoom } from "@/components/live/live-room";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { homeFor } from "@/lib/roles";
import { formatClassTime } from "@/lib/time";
import { enterLiveClass } from "@/server/access/enter";
import { getCurrentUser } from "@/server/auth/session";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Live class · TutorSpace" };

// The live class. The one access check runs first; if it says no, the page shows its reason
// and nothing else: no video pass and no whiteboard room id ever reach the browser.
export default async function LiveClassPage({ params }: { params: Promise<{ classId: string }> }) {
  const { classId } = await params;
  const now = await pageNow();
  const user = await getCurrentUser();
  if (!user) redirect(`/sign-in?next=${encodeURIComponent(`/live/${classId}`)}`);

  const entry = await enterLiveClass(classId, now);
  if (!entry.ok) return <Refused message={entry.message} home={homeFor(user.role)} />;

  const { cls } = entry;
  const leaveHref =
    entry.user.role === "STUDENT"
      ? "/student/bookings"
      : entry.user.role === "TUTOR"
        ? `/tutor/courses/${cls.courseId}`
        : "/admin";

  return (
    <LiveRoom
      classId={cls.id}
      title={cls.title}
      timeText={formatClassTime(cls.startsAt, cls.endsAt)}
      subtitle={`${cls.courseTitle} · ${cls.tutorName}`}
      userName={entry.user.name}
      isOwner={entry.isOwner}
      video={entry.video}
      boardRoomId={entry.boardRoomId}
      leaveHref={leaveHref}
      notesHref={`/courses/${cls.courseId}/materials`}
    />
  );
}

function Refused({ message, home }: { message: string; home: string }) {
  return (
    <>
      <header className="bg-band">
        <div className="mx-auto flex w-full max-w-6xl items-center px-4 py-3 sm:px-10">
          <Logo />
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-2xl flex-1 flex-col items-start gap-4 px-4 py-16 sm:px-10">
        <h1 className="text-4xl font-extrabold tracking-tight">You can&apos;t join this class</h1>
        <p role="alert" className="text-lg text-muted-foreground">
          {message}
        </p>
        <Button asChild size="lg">
          <Link href={home}>Back to your home</Link>
        </Button>
      </main>
    </>
  );
}
