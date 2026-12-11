"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useState } from "react";
import type { Editor } from "tldraw";
import { saveBoardAction } from "@/app/live/[classId]/actions";
import { VideoCall } from "@/components/live/video-call";
import { Logo } from "@/components/logo";
import { Button } from "@/components/ui/button";
import { cloudinaryConfig } from "@/lib/cloudinary";

// tldraw only works in the browser, so it is never rendered on the server.
const Board = dynamic(() => import("@/components/live/board"), {
  ssr: false,
  loading: () => <Panel>Opening the whiteboard…</Panel>,
});

type Props = {
  classId: string;
  title: string;
  timeText: string; // "Fri 13 Dec · 6:00 pm to 7:00 pm"
  subtitle: string; // course · tutor
  userName: string;
  isOwner: boolean;
  video: { ok: true; roomUrl: string; token: string } | { ok: false; message: string };
  boardRoomId: string | null;
  leaveHref: string;
  notesHref: string;
};

function Panel({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full min-h-72 items-center justify-center rounded-xl bg-band p-6 text-center text-muted-foreground">
      {children}
    </div>
  );
}

// The live class: video and whiteboard side by side on one screen (stacked on a phone).
// Everything here was allowed by the server's one access check before this page was sent.
export function LiveRoom(props: Props) {
  const [editor, setEditor] = useState<Editor | null>(null);

  return (
    <div className="flex min-h-dvh flex-col lg:h-dvh">
      <header className="bg-band">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex min-w-0 items-center gap-4">
            <Logo />
            <div className="min-w-0">
              <h1 className="truncate font-heading text-xl font-bold">{props.title}</h1>
              <p className="truncate text-sm text-muted-foreground tabular-nums">
                {props.timeText} · {props.subtitle}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {props.isOwner && props.boardRoomId && (
              <SaveBoardButton classId={props.classId} editor={editor} notesHref={props.notesHref} />
            )}
            <Button asChild variant="secondary">
              <Link href={props.leaveHref}>Leave class</Link>
            </Button>
          </div>
        </div>
      </header>

      <main className="grid flex-1 gap-3 p-3 lg:min-h-0 lg:grid-cols-[minmax(320px,2fr)_3fr]">
        <section aria-label="Video" className="h-[45dvh] lg:h-auto lg:min-h-0">
          {props.video.ok ? (
            <VideoCall roomUrl={props.video.roomUrl} token={props.video.token} />
          ) : (
            <Panel>{props.video.message}</Panel>
          )}
        </section>
        <section aria-label="Whiteboard" className="h-[70dvh] overflow-hidden rounded-xl lg:h-auto lg:min-h-0">
          {props.boardRoomId ? (
            <Board roomId={props.boardRoomId} userName={props.userName} onMount={setEditor} />
          ) : (
            <Panel>The whiteboard isn&apos;t set up on this server yet.</Panel>
          )}
        </section>
      </main>
    </div>
  );
}

// Tutor (or admin) only: a picture of the board goes into the course notes.
// 1. tldraw draws the board as a PNG in the browser. 2. It is uploaded to our Cloudinary
// account. 3. The server checks the access again and that the address is ours, then saves it.
function SaveBoardButton({ classId, editor, notesHref }: { classId: string; editor: Editor | null; notesHref: string }) {
  const [state, setState] = useState<{ kind: "idle" | "saving" | "saved" } | { kind: "error"; message: string }>({
    kind: "idle",
  });

  async function save() {
    const cloudinary = cloudinaryConfig();
    if (!editor) return;
    if (!cloudinary) return setState({ kind: "error", message: "File uploads aren't set up yet." });
    const shapes = [...editor.getCurrentPageShapeIds()];
    if (shapes.length === 0) return setState({ kind: "error", message: "The board is empty." });
    setState({ kind: "saving" });
    try {
      const { blob } = await editor.toImage(shapes, { format: "png", background: true, padding: 32, scale: 1 });
      const form = new FormData();
      form.append("file", blob, "whiteboard.png");
      form.append("upload_preset", cloudinary.uploadPreset);
      form.append("folder", "tutorspace/boards");
      const res = await fetch(`https://api.cloudinary.com/v1_1/${cloudinary.cloudName}/image/upload`, {
        method: "POST",
        body: form,
      });
      const uploaded = (await res.json().catch(() => null)) as { secure_url?: unknown } | null;
      if (!res.ok || typeof uploaded?.secure_url !== "string") {
        return setState({ kind: "error", message: "The picture couldn't be uploaded. Try again." });
      }
      const result = await saveBoardAction(classId, uploaded.secure_url);
      setState(result.ok ? { kind: "saved" } : { kind: "error", message: result.message });
    } catch {
      setState({ kind: "error", message: "The board couldn't be saved. Try again." });
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {state.kind === "saved" && (
        <span role="status" className="font-semibold text-success">
          Saved to the{" "}
          <Link href={notesHref} className="underline underline-offset-4">
            course notes
          </Link>
          .
        </span>
      )}
      {state.kind === "error" && (
        <span role="alert" className="font-semibold text-danger">
          {state.message}
        </span>
      )}
      <Button onClick={save} disabled={!editor || state.kind === "saving"}>
        {state.kind === "saving" ? "Saving…" : "Save board to notes"}
      </Button>
    </div>
  );
}
