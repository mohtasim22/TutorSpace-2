// A tutor's profile as students see it. Used on the tutor's own profile page and on the
// public tutor page, so both always show the same thing. On the public page the name is
// the page's main heading (h1).
type Profile = { displayName: string; headline: string; bio: string; qualification: string; subjects: string[] };

export function TutorProfileView({ profile, headingLevel = "h2" }: { profile: Profile; headingLevel?: "h1" | "h2" }) {
  const Heading = headingLevel;
  return (
    <article className="flex max-w-2xl flex-col gap-4 rounded-xl bg-card p-5">
      <div className="flex flex-col gap-1">
                <Heading className="font-heading text-2xl font-bold">{profile.displayName}</Heading>
        <p className="text-muted-foreground">{profile.headline}</p>
      </div>
      <ul aria-label="Subjects" className="flex flex-wrap gap-2">
        {profile.subjects.map((subject) => (
          <li key={subject} className="rounded-md bg-raised px-2.5 py-1 text-sm font-medium">
            {subject}
          </li>
        ))}
      </ul>
      <div className="flex flex-col gap-1">
        <h3 className="text-sm text-faint">About</h3>
        <p className="whitespace-pre-line">{profile.bio}</p>
      </div>
      <div className="flex flex-col gap-1">
        <h3 className="text-sm text-faint">Qualification</h3>
        <p>{profile.qualification}</p>
      </div>
    </article>
  );
}