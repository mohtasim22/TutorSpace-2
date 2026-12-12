import { redirect } from "next/navigation";

// The course notes page of M4 is now a section of the course space.
export default async function CourseMaterialsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  redirect(`/courses/${id}#notes`);
}
