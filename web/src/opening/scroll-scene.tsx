import { type ReactNode, useEffect, useRef } from "react";
import type { ScrollScene as Control } from "./stage.ts";

/** A section that stays in view while scrolling moves the scene behind it. */
export function ScrollScene(props: {
  className: string;
  label?: string;
  /** Must not change between renders. */
  load: (canvas: HTMLCanvasElement) => Promise<Control>;
  onFail: () => void;
  onProgress: (progress: number) => void;
  children: ReactNode;
}) {
  const { load, onFail, onProgress } = props;
  const section = useRef<HTMLElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const track = section.current;
    const element = canvas.current;
    if (!track || !element) return;
    let scene: Control | undefined;
    let loading = false;
    let left = false;
    let visible = false;
    const run = () => scene?.setRunning(visible && !document.hidden);
    const scroll = () => {
      const box = track.getBoundingClientRect();
      const progress = Math.min(1, Math.max(0, -box.top / (box.height - window.innerHeight)));
      scene?.setProgress(progress);
      onProgress(progress);
    };
    const lost = (event: Event) => {
      event.preventDefault();
      onFail();
    };
    const start = () => {
      loading = true;
      load(element)
        .then((created) => {
          if (left) return created.dispose();
          scene = created;
          scroll();
          run();
        })
        .catch((cause) => {
          console.warn("The scene is not available:", cause);
          if (!left) onFail();
        });
    };
    // Prepared shortly before it is reached.
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        if (visible && !loading) start();
        run();
      },
      { rootMargin: "60% 0px" },
    );
    observer.observe(track);
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    document.addEventListener("visibilitychange", run);
    element.addEventListener("webglcontextlost", lost);
    return () => {
      left = true;
      observer.disconnect();
      window.removeEventListener("scroll", scroll);
      document.removeEventListener("visibilitychange", run);
      element.removeEventListener("webglcontextlost", lost);
      scene?.dispose();
    };
  }, [load, onFail, onProgress]);

  return (
    <section ref={section} className={`scene ${props.className}`} aria-label={props.label}>
      <div className="scene-view">
        {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas takes no focus */}
        <canvas ref={canvas} aria-hidden="true" />
        {props.children}
      </div>
    </section>
  );
}
