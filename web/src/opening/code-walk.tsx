import { useCallback, useState } from "react";
import { Diff, Prose } from "../components.tsx";
import { walk } from "../content.ts";
import { say } from "../language.ts";
import { ScrollScene } from "./scroll-scene.tsx";
import { STOPS } from "./stops.ts";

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

/** One real method, and the four things an exam makes of it. */
export function CodeWalk({ scene, onFail }: { scene: boolean; onFail: () => void }) {
  const [stop, setStop] = useState(-1);
  const [told, setTold] = useState(false);
  const progress = useCallback((value: number) => {
    const current = STOPS.findLastIndex((at) => value >= at);
    const begin = STOPS[current] ?? 0;
    const size = (STOPS[current + 1] ?? 1) - begin;
    setStop(current);
    setTold(value > begin + size * (current === 3 ? 0.3 : 0.55));
  }, []);

  const steps = walk.steps.map(({ kind, question, answer, rows }, index) => (
    <li key={kind} className={index === stop ? (told ? "on told" : "on") : undefined}>
      <h3>{KINDS[kind]}</h3>
      <p className="asks">
        <Prose text={question} />
      </p>
      {!scene && kind !== "brief" && (
        <Diff
          file={`${walk.project}/${walk.file}`}
          lines={walk.lines.map((line, row) => ({
            ...line,
            kind: row >= (rows[0] ?? 0) && row <= (rows[1] ?? 0) ? "quoted" : "same",
          }))}
        />
      )}
      <p className="answers-it">
        <Prose text={answer} />
      </p>
    </li>
  ));
  const title = say("Sorular kodundan çıkar", "The questions come from your code");
  if (!scene) {
    return (
      <section className="walk still">
        <h2>{title}</h2>
        <ol>{steps}</ol>
      </section>
    );
  }
  return (
    <ScrollScene className="walk" load={load} onFail={onFail} onProgress={progress}>
      <h2 className={stop < 0 ? undefined : "away"}>{title}</h2>
      <ol>{steps}</ol>
    </ScrollScene>
  );
}
