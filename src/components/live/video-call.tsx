"use client";

import DailyIframe, { type DailyCall } from "@daily-co/daily-js";
import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";

// Daily's ready-made call screen, in the Chalkboard colours.
const THEME = {
  colors: {
    accent: "#F4D35E",
    accentText: "#0F1714",
    background: "#131D19",
    backgroundAccent: "#1A2721",
    baseText: "#F3F1E7",
    border: "#2C3D35",
    mainAreaBg: "#0F1714",
    mainAreaBgAccent: "#1A2721",
    mainAreaText: "#F3F1E7",
    supportiveText: "#B9C7BE",
  },
};

// The video call. The server has already run the access check and made this person's own
// meeting token; the token is handed to Daily directly (not put in the address), so it never
// lands in the browser's history.
export function VideoCall({ roomUrl, token }: { roomUrl: string; token: string }) {
  const holder = useRef<HTMLDivElement>(null);
  const call = useRef<DailyCall | null>(null);
  const [state, setState] = useState<"joining" | "in" | "left" | "error">("joining");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let cancelled = false;
    async function start() {
      // Only one Daily call may exist on a page; clear a leftover one (React may run this twice).
      await DailyIframe.getCallInstance()?.destroy();
      if (cancelled || !holder.current) return;
      const frame = DailyIframe.createFrame(holder.current, {
        iframeStyle: { width: "100%", height: "100%", border: "0", borderRadius: "10px" },
        showLeaveButton: true,
        theme: THEME,
      });
      call.current = frame;
      frame.on("joined-meeting", () => setState("in"));
      frame.on("left-meeting", () => setState("left"));
      frame.on("error", () => setState("error"));
      try {
        await frame.join({ url: roomUrl, token });
      } catch {
        if (!cancelled) setState("error");
      }
    }
    void start();
    return () => {
      cancelled = true;
      void call.current?.destroy();
      call.current = null;
    };
  }, [roomUrl, token, attempt]);

  return (
    <div className="relative h-full min-h-72 w-full overflow-hidden rounded-xl bg-band">
      <div ref={holder} className="h-full w-full" />
      {(state === "left" || state === "error") && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-band p-6 text-center">
          <p className="text-muted-foreground">
            {state === "left" ? "You left the video call." : "The video call stopped. Your pass may have ended."}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setState("joining");
              setAttempt((n) => n + 1);
            }}
          >
            Join the video again
          </Button>
        </div>
      )}
    </div>
  );
}
