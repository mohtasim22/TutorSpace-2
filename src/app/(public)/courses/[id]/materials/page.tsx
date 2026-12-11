import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Badge } from "@/components/ui/badge";
import { cloudinaryThumbnail } from "@/lib/cloudinary";
import { formatClock, formatDay } from "@/lib/time";
import { listCourseMaterials } from "@/server/materials/materials";
import { pageNow } from "@/server/time";

export const metadata: Metadata = { title: "Course notes · TutorSpace" };

// A course's notes: for now the whiteboards saved after its classes (PDF uploads come in M5).
// Only the course's tutor, an admin, or a student with a paid booking in the course may see it.
export default async function CourseMaterialsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  await pageNow(); // made fresh for every visit: who may see it depends on the person
  const result = await listCourseMaterials(id);
  if (!result.ok) {
    if (result.signIn) redirect(`/sign-in?next=${encodeURIComponent(`/courses/${id}/materials`)}`);
    return (
      <div className="flex max-w-2xl flex-col gap-3">
        <h1 className="text-4xl font-extrabold tracking-tight">Course notes</h1>
        <p role="alert" className="text-lg text-muted-foreground">
          {result.message}
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="flex max-w-2xl flex-col gap-2">
        <p className="text-sm text-faint">{result.course.tutorName}</p>
        <h1 className="text-4xl font-extrabold tracking-tight">{result.course.title}: notes</h1>
      </div>
      {result.items.length === 0 ? (
        <p className="max-w-2xl rounded-xl bg-card p-5 text-muted-foreground">
          Nothing here yet. When the tutor saves the whiteboard during a class, it appears here.
        </p>
      ) : (
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {result.items.map((item) => (
            <li key={item.id} className="flex flex-col gap-3 rounded-xl bg-card p-4">
              <a href={item.fileUrl} target="_blank" rel="noopener noreferrer" className="block overflow-hidden rounded-md bg-band">
                {/* A plain <img>: Cloudinary already serves the right size (the thumbnail address). */}
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={cloudinaryThumbnail(item.fileUrl, 640)}
                  alt={`Picture of the whiteboard: ${item.title}`}
                  className="aspect-video w-full object-contain"
                  loading="lazy"
                />
              </a>
              <div className="flex flex-col gap-1">
                <Badge variant="secondary">{item.kind === "BOARD" ? "Whiteboard" : "PDF"}</Badge>
                <span className="font-bold">{item.title}</span>
                <span className="text-sm text-faint tabular-nums">
                  Saved {formatDay(item.createdAt)}, {formatClock(item.createdAt)}
                </span>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Link href="/account" className="self-start font-semibold text-primary hover:underline">
        ← Back to your home
      </Link>
    </>
  );
}
