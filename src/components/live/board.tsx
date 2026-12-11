"use client";

import { useSyncDemo } from "@tldraw/sync";
import { Tldraw, type Editor } from "tldraw";
import "tldraw/tldraw.css";

// The shared whiteboard. Loaded only in the browser (tldraw needs browser features).
//
// `roomId` comes from the server, and only after the access check: it is a keyed hash, not
// the class id, because tldraw's sync service lets in whoever knows a room id.
//
// `licenseKey`: tldraw needs a licence on any domain other than localhost, otherwise it hides
// the board after 5 seconds. It is passed explicitly so Next.js puts the (public, domain-bound)
// key into the page.
export default function Board({
  roomId,
  userName,
  onMount,
}: {
  roomId: string;
  userName: string;
  onMount?: (editor: Editor) => void;
}) {
  const store = useSyncDemo({ roomId });
  return (
    <Tldraw
      store={store}
      colorScheme="dark"
      licenseKey={process.env.NEXT_PUBLIC_TLDRAW_LICENSE_KEY}
      onMount={(editor) => {
        // The name others see next to this person's cursor.
        editor.user.updateUserPreferences({ name: userName });
        onMount?.(editor);
      }}
    />
  );
}
