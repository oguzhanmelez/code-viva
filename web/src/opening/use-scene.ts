import { useEffect, useRef, useState } from "react";

interface Scene {
  setRunning(running: boolean): void;
  dispose(): void;
}

/** Loads a 3D scene shortly before it is reached, and pauses it while nobody sees it. */
export function useScene<T extends Scene>(
  /** Must not change between renders. */
  load: (canvas: HTMLCanvasElement) => Promise<T>,
  onFail: () => void,
) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<T>();

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    let created: T | undefined;
    let loading = false;
    let left = false;
    let visible = false;
    const run = () => created?.setRunning(visible && !document.hidden);
    const lost = (event: Event) => {
      event.preventDefault();
      onFail();
    };
    const start = () => {
      loading = true;
      load(element)
        .then((loaded) => {
          if (left) return loaded.dispose();
          created = loaded;
          setScene(loaded);
          run();
        })
        .catch((cause) => {
          console.warn("The scene is not available:", cause);
          if (!left) onFail();
        });
    };
    const observer = new IntersectionObserver(
      ([entry]) => {
        visible = entry?.isIntersecting ?? false;
        if (visible && !loading) start();
        run();
      },
      { rootMargin: "60% 0px" },
    );
    observer.observe(element);
    document.addEventListener("visibilitychange", run);
    element.addEventListener("webglcontextlost", lost);
    return () => {
      left = true;
      observer.disconnect();
      document.removeEventListener("visibilitychange", run);
      element.removeEventListener("webglcontextlost", lost);
      created?.dispose();
      setScene(undefined);
    };
  }, [load, onFail]);

  return { canvas, scene };
}
