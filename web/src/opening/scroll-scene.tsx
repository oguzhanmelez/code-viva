import { type ReactNode, useEffect, useRef } from "react";
import type { ScrollScene as Control } from "./stage.ts";
import { useScene } from "./use-scene.ts";

/** A section that stays in view while scrolling moves the scene behind it. */
export function ScrollScene(props: {
  className: string;
  /** Must not change between renders. */
  load: (canvas: HTMLCanvasElement) => Promise<Control>;
  onFail: () => void;
  onProgress: (progress: number) => void;
  children: ReactNode;
}) {
  const { load, onFail, onProgress } = props;
  const section = useRef<HTMLElement>(null);
  const { canvas, scene } = useScene(load, onFail);

  useEffect(() => {
    const scroll = () => {
      const box = section.current?.getBoundingClientRect();
      if (!box) return;
      const progress = Math.min(1, Math.max(0, -box.top / (box.height - window.innerHeight)));
      scene?.setProgress(progress);
      onProgress(progress);
    };
    scroll();
    window.addEventListener("scroll", scroll, { passive: true });
    return () => window.removeEventListener("scroll", scroll);
  }, [scene, onProgress]);

  return (
    <section ref={section} className={`scene ${props.className}`}>
      <div className="scene-view">
        {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas takes no focus */}
        <canvas ref={canvas} aria-hidden="true" />
        {props.children}
      </div>
    </section>
  );
}
