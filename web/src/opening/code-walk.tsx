import { useEffect, useState } from "react";
import { Diff, Prose } from "../components.tsx";
import { walk } from "../content.ts";
import { say } from "../language.ts";
import { useSeen } from "../motion.ts";
import { useScene } from "./use-scene.ts";

const KINDS: Record<string, string> = {
  tell: say("Anlat", "Explain"),
  run: say("Ne olur?", "What happens?"),
  edit: say("Test açığı", "Test gap"),
  brief: say("Sorarlarsa", "If they ask"),
};
const LONGEST = 46;

const lines = walk.lines.map(({ text }) => {
  const plain = text.replace(/^\t/, "").replaceAll("\t", "  ");
  return plain.length > LONGEST ? `${plain.slice(0, LONGEST - 1)}…` : plain;
});
const load = async (canvas: HTMLCanvasElement) => {
  const { createWalk } = await import("./walk.ts");
  const row = 3;
  return createWalk(canvas, {
    lines,
    rows: walk.steps.map(({ rows }) => rows as [number, number]),
    changed: { row, column: lines[row]?.indexOf("<") ?? 0 },
  });
};

/** One real method, and the four things an exam makes of it. The visitor picks which one. */
export function CodeWalk({ scene, onFail }: { scene: boolean; onFail: () => void }) {
  const [stop, setStop] = useState(0);
  const { ref, seen } = useSeen<HTMLElement>();
  const step = walk.steps[stop];
  return (
    <section ref={ref} className={scene ? "scene walk" : "walk still"} aria-labelledby="walk">
      {scene && <Marked stop={seen ? stop : undefined} onFail={onFail} />}
      <h2 id="walk">{say("Sorular kodundan çıkar", "The questions come from your code")}</h2>
      <div className="words">
        <fieldset className="views">
          <legend className="visually-hidden">
            {say("Sözlüde neler sorulur?", "What does a viva ask?")}
          </legend>
          {walk.steps.map(({ kind }, index) => (
            <label key={kind}>
              <input
                type="radio"
                name="walk"
                checked={index === stop}
                onChange={() => setStop(index)}
              />
              {KINDS[kind]}
            </label>
          ))}
        </fieldset>
        <div aria-live="polite">
          {step && (
            <div key={step.kind} className={seen ? "step on" : "step"}>
              <p className="asks">
                <Prose text={step.question} />
              </p>
              <p className="answers-it">
                <Prose text={step.answer} />
              </p>
            </div>
          )}
        </div>
      </div>
      {!scene && (
        <Diff
          file={`${walk.project}/${walk.file}`}
          lines={walk.lines.map((line, row) => ({
            ...line,
            kind: row >= (step?.rows[0] ?? 0) && row <= (step?.rows[1] ?? 0) ? "quoted" : "same",
          }))}
        />
      )}
    </section>
  );
}

/** The method on the board; the camera goes to what is being asked and the chalk marks it. */
function Marked({ stop, onFail }: { stop: number | undefined; onFail: () => void }) {
  const { canvas, scene } = useScene(load, onFail);
  useEffect(() => {
    if (stop !== undefined) scene?.show(stop);
  }, [scene, stop]);
  // biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas takes no focus
  return <canvas ref={canvas} aria-hidden="true" />;
}
