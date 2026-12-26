import { useEffect, useRef, useState } from "react";
import { say } from "../language.ts";
import type { MapFile } from "./layout.ts";
import type { Hovered, Insets, MapScene } from "./map.ts";
import { canPlay } from "./opening.tsx";

/** The project as a chalk map: rings are folders, dots are files. Lists beside it say the same. */
export function ProjectMap(props: {
  files: MapFile[] | undefined;
  marked?: string[];
  /** The part of the picture that something else covers; a function when that depends on the page. */
  insets: Insets | (() => Insets);
  onPick?: (path: string) => void;
}) {
  const { files, marked, insets, onPick } = props;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [scene, setScene] = useState<MapScene>();
  const [hovered, setHovered] = useState<Hovered>();
  const [works, setWorks] = useState(canPlay);
  const latest = useRef({ insets, onPick });
  latest.current = { insets, onPick };

  useEffect(() => {
    const element = canvas.current;
    if (!element || !works) return;
    let left = false;
    let created: MapScene | undefined;
    let visible = true;
    const run = () => created?.setRunning(visible && !document.hidden);
    const observer = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? false;
      run();
    });
    const lost = (event: Event) => {
      event.preventDefault();
      setWorks(false);
    };
    import("./map.ts")
      .then(({ createMap }) =>
        createMap(element, {
          insets: () => {
            const { insets } = latest.current;
            return typeof insets === "function" ? insets() : insets;
          },
          onHover: setHovered,
          onPick: (path) => latest.current.onPick?.(path),
        }),
      )
      .then((map) => {
        if (left) return map.dispose();
        created = map;
        run();
        setScene(map);
      })
      .catch((cause) => {
        console.warn("The map is not available:", cause);
        if (!left) setWorks(false);
      });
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
  }, [works]);

  useEffect(() => {
    if (files && files.length > 0) scene?.show(files);
  }, [scene, files]);
  const names = marked?.join("\n") ?? "";
  useEffect(() => {
    scene?.mark(names ? names.split("\n") : []);
  }, [scene, names]);

  if (!works) return null;
  return (
    <div className="map" aria-hidden="true">
      <canvas ref={canvas} />
      {hovered && (
        <span className="map-name" style={{ left: hovered.x, top: hovered.y }}>
          {hovered.path === "." ? say("ana klasör", "main folder") : hovered.path}
        </span>
      )}
    </div>
  );
}
