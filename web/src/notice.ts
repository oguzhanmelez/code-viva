import { useEffect, useRef, useState } from "react";
import type { ExamView, Preparation } from "../../src/exam/types.ts";
import { say } from "./language.ts";

type Permission = NotificationPermission | "unsupported";
const permission = (): Permission =>
  "Notification" in window ? Notification.permission : "unsupported";

/** The browser asks only after a click, so nobody is asked who does not want it. */
export function useNoticePermission() {
  const [state, setState] = useState(permission);
  const ask = async () => {
    await Notification.requestPermission();
    setState(permission());
  };
  return { state, ask };
}

function notify(title: string, body: string): Notification | undefined {
  if (permission() !== "granted") return undefined;
  try {
    const notice = new Notification(title, { body, tag: "viva-ready" });
    notice.onclick = () => {
      window.focus();
      notice.close();
    };
    return notice;
  } catch {
    // Most phones have the class but refuse to use it. The title of the tab still changes.
    return undefined;
  }
}

/** Tells a developer who went to another tab that the preparation ended. */
export function useReadyNotice(data: ExamView | Preparation | undefined): void {
  const stage = data && ("stage" in data ? data.stage : "ready");
  const project = data && ("stage" in data ? data.project : data.title);
  const before = useRef(stage);
  useEffect(() => {
    const waited = before.current && !["ready", "failed", "consent"].includes(before.current);
    before.current = stage;
    if (!waited || (stage !== "ready" && stage !== "failed")) return;
    if (document.visibilityState === "visible") return;
    const title =
      stage === "ready"
        ? say("Soruların hazır", "Your questions are ready")
        : say("Sözlü başlamadı", "The viva did not start");
    const usual = document.title;
    document.title = `● ${title}`;
    const notice = notify(title, project ?? "");
    const seen = () => {
      if (document.visibilityState !== "visible") return;
      document.title = usual;
      notice?.close();
      document.removeEventListener("visibilitychange", seen);
    };
    document.addEventListener("visibilitychange", seen);
  }, [stage, project]);
}
