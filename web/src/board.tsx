import { type PointerEvent, type ReactNode, useEffect, useRef, useState } from "react";
import { type Chalk, chalkStroke, dust, pixelRatio, writeTitle } from "./chalk.ts";
import { say } from "./language.ts";

type Tool = Chalk | "sponge";
const TOOLS: { tool: Tool; name: string }[] = [
  { tool: "white", name: say("Beyaz tebeşir", "White chalk") },
  { tool: "yellow", name: say("Sarı tebeşir", "Yellow chalk") },
  { tool: "pink", name: say("Pembe tebeşir", "Pink chalk") },
  { tool: "sponge", name: say("Sünger", "Sponge") },
];
/** Until a tool is picked from the tray, only the empty parts of the board can be drawn on. */
const CONTENT = "pre, p, figcaption, dl, ol, ul";
const CONTROLS = "a, button, label, input, textarea, summary, .sheet, .tray";

/** A board that can be written on, with chalks and a sponge on its rail. */
export function Board(props: { className?: string; label?: string; children: ReactNode }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const last = useRef<{ x: number; y: number }>(undefined);
  const [tool, setTool] = useState<Tool>();
  const [used, setUsed] = useState(false);

  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const fit = () => {
      const ratio = pixelRatio();
      const width = Math.round(element.clientWidth * ratio);
      const height = Math.round(element.clientHeight * ratio);
      if (element.width === width && element.height === height) return;
      const copy = document.createElement("canvas");
      copy.width = element.width;
      copy.height = element.height;
      copy.getContext("2d")?.drawImage(element, 0, 0);
      element.width = width;
      element.height = height;
      element.getContext("2d")?.drawImage(copy, 0, 0);
    };
    const observer = new ResizeObserver(fit);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const line = (clientX: number, clientY: number) => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context) return;
    const box = element.getBoundingClientRect();
    const to = { x: clientX - box.left, y: clientY - box.top };
    const from = last.current ?? to;
    last.current = to;
    const ratio = pixelRatio();
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
    const stroke = (width: number, shift: number) => {
      context.lineWidth = width;
      context.beginPath();
      context.moveTo(from.x + shift, from.y + shift);
      context.lineTo(to.x + shift, to.y + shift);
      context.stroke();
    };
    if (tool === "sponge") {
      context.globalCompositeOperation = "destination-out";
      context.lineCap = "round";
      context.strokeStyle = "rgb(0 0 0 / 0.45)";
      stroke(64, 0);
      context.globalCompositeOperation = "source-over";
      return;
    }
    const chalk = tool ?? "white";
    chalkStroke(context, chalk, 0.42);
    stroke(7, 0);
    chalkStroke(context, chalk, 0.24);
    stroke(3.5, 0.8);
    if (Math.random() < 0.6) dust(clientX, clientY, chalk, 2);
  };

  const start = (event: PointerEvent<HTMLElement>) => {
    const target = event.target as Element;
    if (event.button !== 0 || target.closest(CONTROLS)) return;
    if (!tool && (event.pointerType === "touch" || target.closest(CONTENT))) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    event.currentTarget.classList.add("drawing");
    last.current = undefined;
    line(event.clientX, event.clientY);
    setUsed(true);
  };
  const stop = (event: PointerEvent<HTMLElement>) => {
    last.current = undefined;
    event.currentTarget.classList.remove("drawing");
  };

  return (
    <section
      className={`board room${tool ? ` holding ${tool}` : ""}`}
      aria-label={props.label}
      onPointerDown={start}
      onPointerMove={(event) => {
        if (!last.current) return;
        const moves = event.nativeEvent.getCoalescedEvents?.() ?? [];
        for (const move of moves.length ? moves : [event]) line(move.clientX, move.clientY);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
    >
      <div className={`surface ${props.className ?? ""}`}>{props.children}</div>
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas takes no focus */}
      <canvas ref={canvas} className="drawings" aria-hidden="true" />
      <div className="tray">
        <div className="rail">
          {TOOLS.map(({ tool: item, name }) => (
            <button
              key={item}
              type="button"
              className={item}
              aria-label={name}
              title={name}
              aria-pressed={tool === item}
              onClick={() => setTool(tool === item ? undefined : item)}
            />
          ))}
          {used ? (
            <button
              type="button"
              className="link"
              onClick={() => {
                const element = canvas.current;
                if (element) element.getContext("2d")?.reset();
                setUsed(false);
              }}
            >
              {say("Tahtayı temizle", "Wipe the board")}
            </button>
          ) : (
            <span className="hint">
              {say("Tebeşiri al, tahtaya çiz", "Take a chalk and draw on the board")}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}

/** A heading in chalk, written in front of the reader unless `still`. */
export function ChalkTitle(props: { as?: "h1" | "h2"; still?: boolean; children: string }) {
  const { as: Tag = "h1", still = false, children } = props;
  const heading = useRef<HTMLHeadingElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  // New text is written again.
  useEffect(() => {
    if (heading.current && canvas.current)
      return writeTitle(heading.current, canvas.current, !still);
  }, [children, still]);
  return (
    <Tag ref={heading} className="chalked">
      {children}
      {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas takes no focus */}
      <canvas ref={canvas} aria-hidden="true" />
    </Tag>
  );
}
