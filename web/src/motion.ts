import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { flushSync } from "react-dom";

export const calm = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Swaps the screen while a sponge crosses the board; plain swap where unsupported. */
export function transition(update: () => void) {
  if (!document.startViewTransition || document.hidden || calm()) {
    update();
    return;
  }
  const view = document.startViewTransition(() => flushSync(update));
  // Rejects when the browser skips the animation; the screen is updated either way.
  view.ready.catch(() => {});
}

/** True from the first moment the element is well inside the window. */
export function useSeen<T extends Element>() {
  const ref = useRef<T>(null);
  const [seen, setSeen] = useState(false);
  useEffect(() => {
    if (!ref.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry?.isIntersecting) return;
        setSeen(true);
        observer.disconnect();
      },
      { rootMargin: "0px 0px -30%" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, []);
  return { ref, seen };
}

export function useMedia(query: string): boolean {
  const subscribe = useCallback(
    (change: () => void) => {
      const media = matchMedia(query);
      media.addEventListener("change", change);
      return () => media.removeEventListener("change", change);
    },
    [query],
  );
  return useSyncExternalStore(subscribe, () => matchMedia(query).matches);
}
