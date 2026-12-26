import { type PointerEvent, useEffect, useMemo, useRef, useState } from "react";
import type { Answered } from "../../src/exam/analysis.ts";
import { arrange, insight, type Line, VIEWS, type View } from "./arrange.ts";
import { type Chalk, chalkStroke, dust, pixelRatio } from "./chalk.ts";
import { MarkKey } from "./charts.tsx";
import { Prose } from "./components.tsx";
import { ANSWER_LABELS, CONFIDENCE_LABELS, formatDate, TOPIC_LABELS } from "./labels.ts";
import { say } from "./language.ts";
import { calm, useSeen } from "./motion.ts";

const FLIGHT_MS = 900;
const SPREAD_MS = 500;
const SPRITE = 48;

interface Mark {
  x: number;
  y: number;
  size: number;
  from: { x: number; y: number; alpha: number; size: number };
  to: { x: number; y: number; alpha: number; size: number };
  start: number;
  /** How far the flight bends to the side. */
  bend: number;
  turn: number;
  alpha: number;
  landed: boolean;
}

/** Ticks and crosses drawn a few times each, so that no two neighbours look stamped. */
function sprites() {
  const ratio = pixelRatio();
  const make = (chalk: Chalk, draw: (context: CanvasRenderingContext2D) => void, width: number) =>
    Array.from({ length: 4 }, () => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = SPRITE * ratio;
      const context = canvas.getContext("2d");
      if (!context) return canvas;
      context.scale(ratio, ratio);
      context.translate(
        SPRITE / 2 + (Math.random() - 0.5) * 3,
        SPRITE / 2 + (Math.random() - 0.5) * 3,
      );
      context.rotate((Math.random() - 0.5) * 0.3);
      for (const [cut, w] of [
        [0.4, width],
        [0.2, width * 0.55],
      ] as const) {
        chalkStroke(context, chalk, cut);
        context.lineWidth = w;
        context.beginPath();
        draw(context);
        context.stroke();
      }
      return canvas;
    });
  const tick = (c: CanvasRenderingContext2D) => {
    c.moveTo(-10, 0);
    c.lineTo(-3, 9);
    c.lineTo(12, -11);
  };
  const cross = (c: CanvasRenderingContext2D) => {
    c.moveTo(-9, -9);
    c.lineTo(9, 9);
    c.moveTo(9, -10);
    c.lineTo(-9, 10);
  };
  return {
    tick: make("white", tick, 4),
    cross: make("pink", cross, 3.6),
    sure: make("pink", cross, 7),
  };
}

const smooth = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);
const kindOf = ({ correct, confidence }: Answered) =>
  correct ? "tick" : confidence === 3 ? "sure" : "cross";

function drawLine(context: CanvasRenderingContext2D, line: Line, share: number) {
  const { points, color, dashed } = line;
  const lengths = points.slice(1).map((p, i) => {
    const before = points[i] ?? p;
    return Math.hypot(p.x - before.x, p.y - before.y);
  });
  let left = lengths.reduce((a, b) => a + b, 0) * share;
  const [first] = points;
  if (!first) return;
  context.beginPath();
  context.moveTo(first.x, first.y);
  lengths.forEach((length, i) => {
    const [a, b] = [points[i], points[i + 1]];
    if (!a || !b || left <= 0) return;
    const t = Math.min(1, left / length);
    context.lineTo(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t);
    left -= length;
  });
  context.globalAlpha = dashed ? 0.3 : 1;
  context.setLineDash(dashed ? [2, 9] : []);
  for (const [cut, w] of dashed
    ? ([[0.3, 2]] as const)
    : ([
        [0.42, 7],
        [0.22, 3.5],
      ] as const)) {
    chalkStroke(context, color, cut);
    context.lineWidth = w;
    context.stroke();
  }
  context.setLineDash([]);
  context.globalAlpha = 1;
}

/** Every answer is one chalk mark. Changing the question makes the same marks move. */
export function AnswerBoard(props: { answers: Answered[]; onOpen?: (examId: string) => void }) {
  const { answers, onOpen } = props;
  const [view, setView] = useState<View>("time");
  const [size, setSize] = useState({ w: 0, h: 0 });
  const [active, setActive] = useState<number>();
  const canvas = useRef<HTMLCanvasElement>(null);
  const marks = useRef<Mark[]>([]);
  const { ref: stage, seen } = useSeen<HTMLDivElement>();
  const art = useMemo(sprites, []);
  const layout = useMemo(
    () => (size.w > 0 ? arrange(view, answers, size.w, size.h) : undefined),
    [view, answers, size],
  );

  useEffect(() => {
    const element = stage.current;
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => {
      const box = entry?.contentRect;
      if (box) setSize({ w: Math.round(box.width), h: Math.round(box.height) });
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [stage]);

  useEffect(() => {
    const element = canvas.current;
    const context = element?.getContext("2d");
    if (!element || !context || !layout || !seen) return;
    const ratio = pixelRatio();
    element.width = size.w * ratio;
    element.height = size.h * ratio;
    const now = performance.now();
    const still = calm();
    const room = Math.min(1.7, Math.max(0.45, layout.step / 30));
    marks.current = answers.map((_, i) => {
      const spot = layout.spots[i];
      const old = marks.current[i];
      // The first time they come up from the rail, where the chalk lies.
      const from = old
        ? { x: old.x, y: old.y, alpha: old.alpha, size: old.size }
        : { x: size.w * Math.random(), y: size.h + 60 + Math.random() * 200, alpha: 0, size: 1 };
      const to = spot
        ? { ...spot, alpha: 1, size: room }
        : { x: from.x, y: size.h + 60, alpha: 0, size: 1 };
      return {
        x: from.x,
        y: from.y,
        alpha: from.alpha,
        size: from.size,
        from,
        to,
        start: still ? 0 : now + (SPREAD_MS * i) / answers.length + Math.random() * 120,
        bend: (Math.random() - 0.5) * 0.7,
        turn: (Math.random() - 0.5) * 5,
        landed: still,
      };
    });
    let request = 0;
    const paint = (time: number) => {
      context.setTransform(ratio, 0, 0, ratio, 0, 0);
      context.clearRect(0, 0, size.w, size.h);
      const box = element.getBoundingClientRect();
      const drawn = still ? 1 : Math.min(1, Math.max(0, (time - now - 700) / 900));
      for (const line of layout.lines) drawLine(context, line, smooth(drawn));
      let moving = drawn < 1;
      marks.current.forEach((mark, i) => {
        const t = Math.min(1, Math.max(0, (time - mark.start) / FLIGHT_MS));
        const at = smooth(t);
        const { from, to } = mark;
        const side = Math.sin(Math.PI * at) * mark.bend;
        mark.x = from.x + (to.x - from.x) * at - (to.y - from.y) * side;
        mark.y = from.y + (to.y - from.y) * at + (to.x - from.x) * side;
        mark.size = from.size + (to.size - from.size) * at;
        mark.alpha = from.alpha + (to.alpha - from.alpha) * at;
        if (t < 1) moving = true;
        else if (!mark.landed) {
          mark.landed = true;
          if (to.alpha > 0 && box.bottom > 0 && box.top < window.innerHeight) {
            const color = answers[i]?.correct ? "white" : "pink";
            dust(box.left + mark.x, box.top + mark.y + 6, color, 2);
          }
        }
        if (mark.alpha < 0.01) return;
        const answer = answers[i] as Answered;
        const image = art[kindOf(answer)][i % 4];
        if (!image) return;
        context.save();
        context.globalAlpha = mark.alpha;
        context.translate(mark.x, mark.y);
        context.rotate(Math.sin(Math.PI * at) * mark.turn);
        const scale = mark.size * (1 + Math.sin(Math.PI * at) * 0.5);
        context.scale(scale, scale);
        context.drawImage(image, -SPRITE / 2, -SPRITE / 2, SPRITE, SPRITE);
        context.restore();
      });
      if (moving) request = requestAnimationFrame(paint);
    };
    request = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(request);
  }, [answers, layout, size, seen, art]);

  const visible = layout?.spots.flatMap((spot, i) => (spot ? [i] : [])) ?? [];
  const find = (event: PointerEvent<HTMLElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const [x, y] = [event.clientX - box.left, event.clientY - box.top];
    let best: number | undefined;
    let near = 20;
    for (const i of visible) {
      const spot = layout?.spots[i];
      const far = spot ? Math.hypot(spot.x - x, spot.y - y) : near;
      if (far < near) [best, near] = [i, far];
    }
    setActive(best);
  };
  const shown = active === undefined ? undefined : answers[active];
  const spot = active === undefined ? undefined : layout?.spots[active];

  return (
    <section className="answer-board" aria-labelledby="insight">
      <fieldset className="views">
        <legend className="visually-hidden">
          {say("Cevaplarını neye göre dizelim?", "How should we arrange your answers?")}
        </legend>
        {(Object.keys(VIEWS) as View[]).map((name) => (
          <label key={name}>
            <input
              type="radio"
              name="view"
              checked={view === name}
              onChange={() => {
                setActive(undefined);
                setView(name);
              }}
            />
            {VIEWS[name]}
          </label>
        ))}
      </fieldset>
      <h2 id="insight" key={view} aria-live="polite">
        {insight(view, answers)}
      </h2>
      {/* biome-ignore lint/a11y/useSemanticElements: a chart is not a fieldset */}
      <div
        ref={stage}
        className={onOpen ? "marks opens" : "marks"}
        role="group"
        aria-label={say(
          `Cevapların. Ok tuşlarıyla gez${onOpen ? ", Enter ile sözlüyü aç" : ""}.`,
          `Your answers. Move with the arrow keys${onOpen ? ", open the viva with Enter" : ""}.`,
        )}
        // biome-ignore lint/a11y/noNoninteractiveTabindex: arrow keys walk through the answers
        tabIndex={0}
        onPointerMove={find}
        onPointerLeave={() => setActive(undefined)}
        onBlur={() => setActive(undefined)}
        onClick={() => shown && onOpen?.(shown.examId)}
        onKeyDown={(event) => {
          if (event.key === "Enter" && shown) onOpen?.(shown.examId);
          const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
          if (!step) return;
          event.preventDefault();
          const at = active === undefined ? (step > 0 ? -1 : 0) : visible.indexOf(active);
          setActive(visible.at((at + step) % visible.length));
        }}
      >
        {/* biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas takes no focus */}
        <canvas ref={canvas} aria-hidden="true" />
        {layout?.labels.map(({ text, note, x, y, align = "start", strong }) => (
          <span
            key={`${view}:${text}:${x}:${y}`}
            className={`${align}${strong ? " strong" : ""}`}
            style={{ left: x, top: y }}
            aria-hidden="true"
          >
            {text}
            {note && <small>{note}</small>}
          </span>
        ))}
        {spot && <i className="ring" style={{ left: spot.x, top: spot.y }} />}
        {shown && spot && (
          <div
            className={spot.y < 190 ? "tooltip below" : "tooltip"}
            role="status"
            style={{ left: Math.min(Math.max(spot.x, 150), size.w - 150), top: spot.y }}
          >
            <strong>
              <Prose text={shown.question} />
            </strong>
            <span>
              {shown.correct ? say("Bildin", "Right") : say("Yanıldın", "Wrong")},{" "}
              {say(
                `“${CONFIDENCE_LABELS[shown.confidence]}” demiştin.`,
                `you said “${CONFIDENCE_LABELS[shown.confidence]}”.`,
              )}
            </span>
            {shown.outcome && (
              <span>
                {say("Sonuç:", "Result:")} {ANSWER_LABELS[shown.outcome].result}
              </span>
            )}
            <span>
              {shown.file}, {formatDate(shown.date)}
            </span>
          </div>
        )}
      </div>
      <div className="marks-foot">
        <MarkKey />
        {view === "time" && (
          <p>
            {say(
              "Sarı çizgi son üç sözlünün ortalaması.",
              "The yellow line is the average of the last three vivas.",
            )}
          </p>
        )}
        {view === "confidence" && (
          <p>
            {say(
              "Sarı çizgi, o kadar eminken doğruların çıkması beklenen yer: tahminde %33, “Sanırım”da %65, “Eminim”de %95.",
              "The yellow line is where the right answers should reach at that level of certainty: 33% for “Guess”, 65% for “I think so”, 95% for “Certain”.",
            )}
          </p>
        )}
        {view === "result" && (
          <p>
            {say(
              "Köşeden köşeye inen kutular bildiklerin.",
              "The boxes from corner to corner are the ones you got right.",
            )}
          </p>
        )}
        <details>
          <summary>{say("Tablo olarak göster", "Show as a table")}</summary>
          <div className="table-scroll">
            <table>
              <thead>
                <tr>
                  {[
                    say("Tarih", "Date"),
                    say("Soru", "Question"),
                    say("Dosya", "File"),
                    say("Konu", "Topic"),
                    say("Eminlik", "Certainty"),
                    say("Sonuç", "Result"),
                  ].map((head) => (
                    <th key={head} scope="col">
                      {head}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {answers.map((answer, i) => (
                  <tr key={i}>
                    <td>{formatDate(answer.date)}</td>
                    <td>
                      <Prose text={answer.question} />
                    </td>
                    <td>{answer.file}</td>
                    <td>{TOPIC_LABELS[answer.topic]}</td>
                    <td>{CONFIDENCE_LABELS[answer.confidence]}</td>
                    <td>{answer.correct ? say("Doğru", "Right") : say("Yanlış", "Wrong")}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      </div>
    </section>
  );
}
